import {randomUUID} from 'node:crypto';
import {and,asc,desc,eq,isNull,lte,sql} from 'drizzle-orm';
import {characters,citizenshipApplications,citizenships,journeys,settlements,states,stateTerritories,worlds,type Database,type Transaction} from '@aether/db';
import {WORLD_ID} from '@aether/shared';
import {APPLICATION_GAME_SECONDS,type CitizenshipDto} from '@aether/shared/participation';
import {DomainError} from './core';
import {economicCommand,lockCharacters,type Character} from './economy';
import {office,politicsEvent} from './political-context';
type Application=typeof citizenshipApplications.$inferSelect;
export async function insideState(tx:Transaction,actor:Character,stateId:string){
  return (await tx.select({id:settlements.id}).from(settlements).innerJoin(stateTerritories,and(eq(stateTerritories.provinceId,settlements.provinceId),eq(stateTerritories.stateId,stateId),eq(stateTerritories.relation,'sovereignty'),isNull(stateTerritories.validUntil))).where(eq(settlements.id,actor.settlementId))).length>0;
}
export async function stayed(tx:Transaction,actor:Character,settlementId:string,since:Date){
  return actor.status==='active'&&actor.settlementId===settlementId&&!(await tx.select({id:journeys.id}).from(journeys).where(and(eq(journeys.characterId,actor.id),sql`(${journeys.status}='travelling' OR ${journeys.startedAt}>=${since.toISOString()})`))).length;
}
export async function applyCitizenship(db:Database,playerId:string,stateId:string,key:string,now=new Date()){
  return economicCommand(db,playerId,key,'citizenship.apply',{stateId},async(tx,actor)=>{
    await lockCharacters(tx,[actor.id],{actor});await office(tx,stateId,true);
    if((await tx.select().from(citizenships).where(eq(citizenships.characterId,actor.id))).length)throw new DomainError('ALREADY_CITIZEN','Bu aşamada tek vatandaşlık destekleniyor; zaten bir vatandaşlığın var.',409);
    if(!(await insideState(tx,actor,stateId)))throw new DomainError('LOCAL_APPLICATION_REQUIRED','Başvuru için bu devletin egemenliğindeki bir yerleşimde bulunmalısın.',403);
    if((await tx.select().from(citizenshipApplications).where(and(eq(citizenshipApplications.characterId,actor.id),eq(citizenshipApplications.status,'pending')))).length)throw new DomainError('APPLICATION_ACTIVE','Devam eden bir vatandaşlık başvurun var.',409);
    const [world]=await tx.select().from(worlds).where(eq(worlds.id,WORLD_ID)),id=randomUUID(),dueAt=new Date(now.getTime()+APPLICATION_GAME_SECONDS*1000/world.speed);
    await tx.execute(sql`INSERT INTO citizenship_applications(id,character_id,state_id,settlement_id,started_at,due_at,next_attempt_at) VALUES(${id},${actor.id},${stateId},${actor.settlementId},${now.toISOString()},${dueAt.toISOString()},${dueAt.toISOString()})`);
    await politicsEvent(tx,stateId,actor.id,'citizenship.applied',`${actor.name}, vatandaşlık başvurusu yaptı.`,`citizenship-applied:${id}`,now);return {characterId:actor.id,applicationId:id};
  });
}
async function finishApplication(tx:Transaction,a:Application,actor:Character,now:Date,cancel=false,failed=false){
  const valid=!cancel&&!failed&&await stayed(tx,actor,a.settlementId,a.startedAt)&&await insideState(tx,actor,a.stateId)&&!(await tx.select().from(citizenships).where(eq(citizenships.characterId,actor.id))).length;
  const status=cancel?'cancelled':failed?'failed':valid?'accepted':'ineligible',result=cancel?'Başvuru kapatıldı.':failed?'Başvuru beş denemede tamamlanamadı.':valid?'Yerinde bulunma ve tek vatandaşlık şartları sağlandı; vatandaşlık verildi.':'Yerinde bulunma, aktif karakter veya tek vatandaşlık koşulu sağlanmadı.';
  await tx.update(citizenshipApplications).set({status,result,finishedAt:now,finishedInXid:sql`txid_current()`,attempts:cancel?a.attempts:a.attempts+1}).where(eq(citizenshipApplications.id,a.id));
  if(valid)await tx.execute(sql`INSERT INTO citizenships(character_id,state_id,granted_at) VALUES(${actor.id},${a.stateId},${now.toISOString()})`);
  await politicsEvent(tx,a.stateId,actor.id,`citizenship.${status}`,`${actor.name}: ${result}`,`citizenship-finished:${a.id}`,now);return status;
}
export async function cancelCitizenship(db:Database,playerId:string,id:string,key:string,now=new Date()){
  return economicCommand(db,playerId,key,'citizenship.cancel',{id},async(tx,actor)=>{
    await lockCharacters(tx,[actor.id],{actor,allowTravelling:true});const [a]=await tx.select().from(citizenshipApplications).where(eq(citizenshipApplications.id,id));if(!a)throw new DomainError('APPLICATION_NOT_FOUND','Başvuru bulunamadı.',404);if(a.characterId!==actor.id)throw new DomainError('FORBIDDEN','Bu başvuru sana ait değil.',403);await office(tx,a.stateId,true);const [current]=await tx.select().from(citizenshipApplications).where(eq(citizenshipApplications.id,id)).for('update');if(current.status!=='pending')throw new DomainError('APPLICATION_CLOSED','Başvuru zaten kapandı.',409);await finishApplication(tx,current,actor,now,true);return {characterId:actor.id,applicationId:id};
  });
}
export async function cancelCharacterApplications(tx:Transaction,actor:Character,now:Date){
  const pending=await tx.select().from(citizenshipApplications).where(and(eq(citizenshipApplications.characterId,actor.id),eq(citizenshipApplications.status,'pending')));for(const a of pending){await office(tx,a.stateId,true);await finishApplication(tx,a,actor,now,true);}
}
export async function completeDueApplication(db:Database,id:string,now=new Date()):Promise<'accepted'|'cancelled'|'ineligible'|'failed'|'retried'|'skipped'>{
  let attempted:number|null=null;
  async function lock(tx:Transaction,skip:boolean){const [a]=await tx.select().from(citizenshipApplications).where(eq(citizenshipApplications.id,id));if(!a||a.status!=='pending'||a.nextAttemptAt>now)return null;const [actor]=await tx.select().from(characters).where(eq(characters.id,a.characterId)).for('update',skip?{skipLocked:true}:undefined);if(!actor)return null;await office(tx,a.stateId,true);const [current]=await tx.select().from(citizenshipApplications).where(eq(citizenshipApplications.id,id)).for('update');return current.status==='pending'&&current.nextAttemptAt<=now?{a:current,actor}:null;}
  try{return await db.transaction(async tx=>{const row=await lock(tx,true);if(!row)return 'skipped';attempted=row.a.attempts;return finishApplication(tx,row.a,row.actor,now);});}catch(error){if(attempted===null)throw error;const expected=attempted;return db.transaction(async tx=>{const row=await lock(tx,false);if(!row||row.a.attempts!==expected)return 'skipped';if(row.a.attempts>=4)return finishApplication(tx,row.a,row.actor,now,false,true);await tx.update(citizenshipApplications).set({attempts:row.a.attempts+1,nextAttemptAt:new Date(now.getTime()+(row.a.attempts+1)*10000)}).where(eq(citizenshipApplications.id,id));return 'retried';});}
}
export async function processDueApplications(db:Database,now=new Date(),limit=25){
  if(!Number.isInteger(limit)||limit<1||limit>100)throw new Error('Application batch limit must be 1–100');const due=await db.select({id:citizenshipApplications.id}).from(citizenshipApplications).where(and(eq(citizenshipApplications.status,'pending'),lte(citizenshipApplications.nextAttemptAt,now))).orderBy(asc(citizenshipApplications.nextAttemptAt),asc(citizenshipApplications.id)).limit(limit+1),report={scanned:Math.min(limit,due.length),accepted:0,cancelled:0,ineligible:0,failed:0,retried:0,skipped:0,hasMore:due.length>limit};for(const a of due.slice(0,limit))report[await completeDueApplication(db,a.id,now)]++;return report;
}
export async function getCitizenship(db:Database,playerId:string,stateId:string):Promise<CitizenshipDto>{
  return db.transaction(async tx=>{
    await office(tx,stateId);const [actor]=await tx.select().from(characters).where(and(eq(characters.playerId,playerId),eq(characters.status,'active'),eq(characters.worldId,WORLD_ID))),[world]=await tx.select().from(worlds).where(eq(worlds.id,WORLD_ID));
    const [c]=actor?await tx.select().from(citizenships).where(eq(citizenships.characterId,actor.id)):[],rows=actor?await tx.select({a:citizenshipApplications,stateName:states.name}).from(citizenshipApplications).innerJoin(states,eq(states.id,citizenshipApplications.stateId)).where(eq(citizenshipApplications.characterId,actor.id)).orderBy(desc(citizenshipApplications.startedAt),desc(citizenshipApplications.id)).limit(20):[];
    const moving=actor&&(await tx.select().from(journeys).where(and(eq(journeys.characterId,actor.id),eq(journeys.status,'travelling')))).length>0,local=actor&&await insideState(tx,actor,stateId),reason=!actor?'Aktif bir karakter gerekiyor.':c?'Zaten bir vatandaşlığın var.':rows.some(r=>r.a.status==='pending')?'Devam eden başvurun sonuçlanmalı.':moving?'Yolculuğun tamamlanmalı.':!local?'Önce bu devletin egemenliğindeki bir yerleşime git.':null;
    return {stateId,serverNow:new Date().toISOString(),speed:world.speed,citizenshipId:c?.stateId??null,canApply:!reason,unavailableReason:reason,applications:rows.map(({a,stateName})=>({id:a.id,status:a.status,stateId:a.stateId,stateName,startedAt:a.startedAt.toISOString(),dueAt:a.dueAt.toISOString(),finishedAt:a.finishedAt?.toISOString()??null,result:a.result,attempts:a.attempts}))};
  },{isolationLevel:'repeatable read',accessMode:'read only'});
}
