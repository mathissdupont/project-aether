import {createHash,randomUUID} from 'node:crypto';
import {and,asc,desc,eq,lte,sql} from 'drizzle-orm';
import {characters,characterSkills,inventories,items,ledgerAccounts,marketOrders,npcDecisions,npcProfiles,productionJobs,productionRecipes,productionSites,resourceDeposits,settlements,worlds,type Database,type Transaction} from '@aether/db';
import {TICK_MS,WORLD_ID,worldClock} from '@aether/shared';
import {MAX_VALUE,type EconomicResult} from '@aether/shared/economy';
import {buySellOrderAction,createSellOrderAction,type Character} from './economy';
import {sourceAvailability,startProductionAction} from './production';
import {DomainError,recordEvent} from './core';
import {decideNpc,npcBehavior,NPC_ALGORITHM,seededScore,type NpcObservation,type NpcPlan} from './npc-policy';

type Profile=typeof npcProfiles.$inferSelect;
const digest=(value:unknown)=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const npcDecisionSeed=(worldSeed:string,tickIndex:number,npcId:string,sequence:number)=>digest([worldSeed,NPC_ALGORITHM,tickIndex,npcId,sequence]);

/** Deliberately actor-scoped: no other wallet, stock, profile or private event is queried. */
export async function observeNpc(tx:Transaction,actor:Character,profile:Profile):Promise<NpcObservation>{
  const own=await tx.select({stock:inventories,code:items.code}).from(inventories).innerJoin(items,eq(items.id,inventories.itemId)).where(and(eq(inventories.characterId,actor.id),eq(inventories.settlementId,actor.settlementId))).orderBy(asc(items.id));
  const [wallet]=await tx.select({balance:ledgerAccounts.balance}).from(ledgerAccounts).where(eq(ledgerAccounts.characterId,actor.id));
  if(!wallet)throw new DomainError('ECONOMY_NOT_READY','NPC ekonomi kaydı eksik.',409);
  const local=await tx.select({id:marketOrders.id,sellerId:marketOrders.sellerId,itemId:marketOrders.itemId,quantity:marketOrders.quantity,unitPrice:marketOrders.unitPrice}).from(marketOrders).where(and(eq(marketOrders.settlementId,actor.settlementId),eq(marketOrders.status,'open'))).orderBy(asc(marketOrders.createdAt),asc(marketOrders.id)).limit(100);
  const ownOffers=await tx.select({itemId:marketOrders.itemId}).from(marketOrders).where(and(eq(marketOrders.sellerId,actor.id),eq(marketOrders.status,'open'))).limit(3);
  const [site]=await tx.select().from(productionSites).where(and(eq(productionSites.settlementId,actor.settlementId),eq(productionSites.worldId,actor.worldId)));
  if(!site)throw new DomainError('SITE_NOT_FOUND','NPC yerleşiminde üretim alanı yok.',404);
  const [working]=await tx.select({id:productionJobs.id}).from(productionJobs).where(and(eq(productionJobs.characterId,actor.id),eq(productionJobs.status,'running'))).limit(1);
  const occupied=await tx.select({id:productionJobs.id}).from(productionJobs).where(and(eq(productionJobs.siteId,site.id),eq(productionJobs.status,'running')));
  const skills=await tx.select().from(characterSkills).where(eq(characterSkills.characterId,actor.id));
  const [town]=await tx.select().from(settlements).where(eq(settlements.id,actor.settlementId));
  const deposits=await tx.select().from(resourceDeposits).where(eq(resourceDeposits.provinceId,town.provinceId));
  const catalog=await tx.select().from(items);
  const definitions=await tx.select().from(productionRecipes).orderBy(asc(productionRecipes.id),desc(productionRecipes.version)).limit(100);
  const seen=new Set<string>(),recipes:NpcObservation['recipes']=[];
  for(const row of definitions){
    if(seen.has(row.id))continue;seen.add(row.id);const d=row.definition;
    let ready=!working&&occupied.length<site.capacity&&site.technology===d.technology&&skills.some(s=>s.name===d.skill&&s.level>=d.minimumSkill);
    if(d.inputs.some(m=>{const s=own.find(s=>s.stock.itemId===m.itemId)?.stock;return !s||s.quantity-s.reserved<BigInt(m.quantity);}))ready=false;
    if(d.outputs.some(m=>{const s=own.find(s=>s.stock.itemId===m.itemId)?.stock;return !s||s.quantity+s.incoming+BigInt(m.quantity)>MAX_VALUE;}))ready=false;
    if(d.source){
      const name=catalog.find(i=>i.id===d.source!.itemId)?.name;let enough=false;
      for(const deposit of deposits.filter(d=>d.resource===name))if(await sourceAvailability(tx,deposit.id)>=BigInt(d.source.quantity)){enough=true;break;}
      if(!enough)ready=false;
    }
    recipes.push({id:d.id,inputs:d.inputs,outputs:d.outputs,ready});
  }
  const recent=await tx.select({action:npcDecisions.action,input:npcDecisions.input}).from(npcDecisions).where(eq(npcDecisions.npcId,actor.id)).orderBy(desc(npcDecisions.sequence)).limit(4);
  return {actorId:actor.id,role:profile.role,personality:profile.personality,balance:wallet.balance.toString(),siteId:site.id,
    stocks:own.map(({stock:s,code})=>({itemId:s.itemId,code,quantity:s.quantity.toString(),available:(s.quantity-s.reserved).toString(),incoming:s.incoming.toString()})),
    ownOffers,localOffers:local.map(o=>({...o,quantity:o.quantity.toString(),unitPrice:o.unitPrice.toString()})),recipes,
    recent:recent.map(r=>({action:r.action,itemId:r.input&&typeof r.input==='object'&&'itemId'in r.input&&typeof r.input.itemId==='string'?r.input.itemId:null}))};
}
function safeError(error:unknown):string{
  if(error instanceof DomainError)return error.code;
  if(error&&typeof error==='object'){if('code'in error&&typeof error.code==='string'&&/^[A-Z0-9_]{1,60}$/.test(error.code))return error.code;if('cause'in error)return safeError(error.cause);}
  return 'NPC_ACTION_ERROR';
}
async function executePlan(tx:Transaction,actor:Character,plan:NpcPlan,decisionId:string,now:Date){
  if(plan.action==='produce')return startProductionAction(tx,actor,plan.input,now);
  if(plan.action==='sell')return createSellOrderAction(tx,actor,plan.input,now);
  if(plan.action==='buy')return buySellOrderAction(tx,actor,plan.input.orderId,`npc-trade:${decisionId}`,now);
  return null;
}
async function saveDecision(tx:Transaction,actor:Character,profile:Profile,world:typeof worlds.$inferSelect,now:Date,plan:NpcPlan,seed:string,observationHash:string,id:string,outcome:typeof npcDecisions.$inferInsert.outcome,reason:string,result:EconomicResult|null){
  const sequence=profile.decisionSequence+1,tickIndex=Math.max(0,Math.floor((now.getTime()-world.realEpoch.getTime())/TICK_MS));
  await tx.execute(sql`INSERT INTO npc_decisions(id,npc_id,sequence,tick_index,algorithm_version,random_seed,observation_hash,action,outcome,reason,input,result,decided_at)
    VALUES(${id},${actor.id},${sequence},${tickIndex},${NPC_ALGORITHM},${seed},${observationHash},${plan.action},${outcome},${reason},${JSON.stringify(plan.input)}::jsonb,${result?JSON.stringify(result):null}::jsonb,${now.toISOString()})`);
  const interval=outcome==='failed'?15*60000:npcBehavior(profile.role)==='observer'?30*60000:5*60000+Math.floor(seededScore(seed,'cadence')*180000);
  await tx.update(npcProfiles).set({decisionSequence:sequence,nextDecisionAt:new Date(now.getTime()+interval)}).where(eq(npcProfiles.characterId,actor.id));
  const [town]=await tx.select().from(settlements).where(eq(settlements.id,actor.settlementId));
  const gameSeconds=worldClock(world.realEpoch,now,world.speed).gameSeconds;
  await recordEvent(tx,{worldId:world.id,actorId:actor.id,provinceId:town.provinceId,type:'npc.decision',visibility:'private',title:'NPC kararı kaydedildi.',gameSeconds,occurredAt:now,idempotencyKey:`npc-decision:${id}`,payload:{decisionId:id,algorithmVersion:NPC_ALGORITHM,randomSeed:seed,observationHash,action:plan.action,outcome,reason,result}});
  if(outcome==='applied'){
    const title=plan.action==='produce'?`${actor.name} (NPC), ortak çalışma alanında üretime başladı.`:plan.action==='sell'?`${actor.name} (NPC), yerel pazara satış emri koydu.`:`${actor.name} (NPC), yerel pazardan ürün satın aldı.`;
    await recordEvent(tx,{worldId:world.id,actorId:actor.id,provinceId:town.provinceId,type:`npc.${plan.action}`,visibility:'public',title,gameSeconds,occurredAt:now,idempotencyKey:`npc-public:${id}`,payload:{decisionId:id}});
  }
}
export async function processNpcDecision(db:Database,npcId:string,now=new Date()):Promise<'applied'|'blocked'|'failed'|'idle'|'skipped'>{
  let attemptedSequence:number|null=null;
  try{return await db.transaction(async tx=>{
    const [profile]=await tx.select().from(npcProfiles).where(eq(npcProfiles.characterId,npcId)).for('update',{skipLocked:true});
    if(!profile||profile.nextDecisionAt>now)return 'skipped';
    const [actor]=await tx.select().from(characters).where(and(eq(characters.id,npcId),eq(characters.worldId,WORLD_ID),eq(characters.isNpc,true),eq(characters.status,'active')));
    if(!actor||actor.playerId)return 'skipped';
    attemptedSequence=profile.decisionSequence;
    const [world]=await tx.select().from(worlds).where(eq(worlds.id,actor.worldId));
    const tickIndex=Math.max(0,Math.floor((now.getTime()-world.realEpoch.getTime())/TICK_MS)),id=randomUUID();
    const seed=npcDecisionSeed(world.seed,tickIndex,actor.id,profile.decisionSequence+1),observation=await observeNpc(tx,actor,profile),plan=decideNpc(observation,seed);
    let result:EconomicResult|null=null,outcome:'applied'|'blocked'|'failed'|'idle'='idle',reason=plan.reason;
    if(plan.action!=='wait')try{result=await tx.transaction(savepoint=>executePlan(savepoint,actor,plan,id,now));outcome='applied';}
    catch(error){outcome=error instanceof DomainError?'blocked':'failed';reason=safeError(error);}
    await saveDecision(tx,actor,profile,world,now,plan,seed,digest(observation),id,outcome,reason,result);
    return outcome;
  });}catch(error){
    if(attemptedSequence===null)throw error;
    const expected=attemptedSequence,code=safeError(error);
    // A failed outer commit rolled every economic change back. Record only a delayed failure.
    return db.transaction(async tx=>{
      const [profile]=await tx.select().from(npcProfiles).where(eq(npcProfiles.characterId,npcId)).for('update');
      if(!profile||profile.decisionSequence!==expected||profile.nextDecisionAt>now)return 'skipped';
      const [actor]=await tx.select().from(characters).where(eq(characters.id,npcId)),[world]=await tx.select().from(worlds).where(eq(worlds.id,WORLD_ID));
      const tickIndex=Math.max(0,Math.floor((now.getTime()-world.realEpoch.getTime())/TICK_MS)),seed=npcDecisionSeed(world.seed,tickIndex,npcId,expected+1);
      await saveDecision(tx,actor,profile,world,now,{action:'wait',input:{},reason:code},seed,digest({failure:code}),randomUUID(),'failed',code,null);
      return 'failed';
    });
  }
}
export async function processDueNpcs(db:Database,now=new Date(),limit=10){
  if(!Number.isInteger(limit)||limit<1||limit>50)throw new Error('NPC batch limit must be 1–50');
  const due=await db.select({id:npcProfiles.characterId}).from(npcProfiles).innerJoin(characters,eq(characters.id,npcProfiles.characterId)).where(and(eq(characters.worldId,WORLD_ID),eq(characters.isNpc,true),eq(characters.status,'active'),lte(npcProfiles.nextDecisionAt,now))).orderBy(asc(npcProfiles.nextDecisionAt),asc(npcProfiles.characterId)).limit(limit+1);
  const report={scanned:Math.min(limit,due.length),applied:0,blocked:0,failed:0,idle:0,skipped:0,hasMore:due.length>limit};
  for(const row of due.slice(0,limit)){const outcome=await processNpcDecision(db,row.id,now);report[outcome]++;}
  return report;
}
