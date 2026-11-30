import {randomUUID} from 'node:crypto';
import {and,asc,desc,eq,gt,inArray,lte,ne,sql} from 'drizzle-orm';
import {constructionProjects,characters,inventories,items,journeys,productionJobs,settlements,stockReservations,travelCargo,travelRoutes,worlds,type Database,type Transaction} from '@aether/db';
import {WORLD_ID} from '@aether/shared';
import {MAX_VALUE} from '@aether/shared/economy';
import {travelDuration,travelStartInput,type JourneyDto,type TravelDto,type TravelStartInput} from '@aether/shared/travel';
import {DomainError} from './core';
import {closeCharacterOrders,economicCommand,inventory,lockCharacters,moveStock,privateEvent,provisionEconomy,type Character} from './economy';

export async function getTravel(db:Database,playerId:string):Promise<TravelDto>{
  return db.transaction(async tx=>{
    const [actor]=await tx.select().from(characters).where(and(eq(characters.playerId,playerId),eq(characters.worldId,WORLD_ID),eq(characters.status,'active')));
    if(!actor)throw new DomainError('ACTIVE_CHARACTER_REQUIRED','Seyahat için aktif bir karakter gerekiyor.',403);
    const [world]=await tx.select().from(worlds).where(eq(worlds.id,actor.worldId)),towns=await tx.select().from(settlements);
    const routes=await tx.select().from(travelRoutes).where(eq(travelRoutes.worldId,actor.worldId)).orderBy(desc(travelRoutes.version),asc(travelRoutes.id));
    const [active]=await tx.select().from(journeys).where(and(eq(journeys.characterId,actor.id),eq(journeys.status,'travelling')));
    const history=await tx.select().from(journeys).where(and(eq(journeys.characterId,actor.id),ne(journeys.status,'travelling'))).orderBy(desc(journeys.startedAt),desc(journeys.id)).limit(20);
    const jobs=active?[active,...history]:history,ids=jobs.map(j=>j.id);
    const cargo=ids.length?await tx.select({cargo:travelCargo,itemId:inventories.itemId,itemName:items.name}).from(travelCargo).innerJoin(inventories,eq(inventories.id,travelCargo.sourceId)).innerJoin(items,eq(items.id,inventories.itemId)).where(inArray(travelCargo.journeyId,ids)):[];
    const stocks=await tx.select({stock:inventories,itemName:items.name}).from(inventories).innerJoin(items,eq(items.id,inventories.itemId)).where(eq(inventories.characterId,actor.id)).orderBy(asc(inventories.settlementId),asc(inventories.itemId));
    const [production]=await tx.select({id:productionJobs.id}).from(productionJobs).where(and(eq(productionJobs.characterId,actor.id),eq(productionJobs.status,'running')));
    const building=(await tx.select().from(constructionProjects).where(and(eq(constructionProjects.workerId,actor.id),eq(constructionProjects.status,'running')))).length>0;
    const name=(id:string)=>towns.find(t=>t.id===id)?.name??'Yerleşim';
    const dto=(j:typeof journeys.$inferSelect):JourneyDto=>{const route=routes.find(r=>r.id===j.routeId)!;return {id:j.id,fromId:j.fromId,toId:j.toId,fromName:name(j.fromId),toName:name(j.toId),status:j.status,startedAt:j.startedAt.toISOString(),dueAt:j.dueAt.toISOString(),finishedAt:j.finishedAt?.toISOString()??null,attempts:j.attempts,path:j.fromId===route.fromId?route.path:[...route.path].reverse(),cargo:cargo.filter(c=>c.cargo.journeyId===j.id).map(c=>({itemId:c.itemId,itemName:c.itemName,quantity:c.cargo.quantity.toString()}))};};
    const seen=new Set<string>();
    const available=routes.filter(r=>{if(r.fromId!==actor.settlementId&&r.toId!==actor.settlementId)return false;const other=r.fromId===actor.settlementId?r.toId:r.fromId;if(seen.has(other))return false;seen.add(other);return true;});
    return {characterId:actor.id,locationId:actor.settlementId,homeId:actor.homeSettlementId,serverNow:new Date().toISOString(),speed:world.speed,canDepart:!active&&!production&&!building,unavailableReason:building?'Önce inşaat işini tamamla veya iptal et.':active?'Zaten yolculuktasın.':production?'Önce devam eden üretimini tamamla veya iptal et.':null,
      routes:available.map(r=>{const destinationId=r.fromId===actor.settlementId?r.toId:r.fromId;return {id:r.id,destinationId,destinationName:name(destinationId),provinceId:towns.find(t=>t.id===destinationId)!.provinceId,kind:r.kind,durationGameSeconds:r.durationGameSeconds,path:r.fromId===actor.settlementId?r.path:[...r.path].reverse()};}),active:active?dto(active):null,history:history.map(dto),
      stores:stocks.filter(({stock:s})=>s.quantity>0n).map(({stock:s,itemName})=>({settlementId:s.settlementId,settlementName:name(s.settlementId),itemId:s.itemId,itemName,quantity:s.quantity.toString(),available:(s.quantity-s.reserved).toString()}))};
  },{isolationLevel:'repeatable read',accessMode:'read only'});
}
export async function startTravel(db:Database,playerId:string,raw:TravelStartInput,key:string,now=new Date()){
  const input=travelStartInput.parse(raw);
  return economicCommand(db,playerId,key,'travel.start',input,async(tx,actor)=>{
    await lockCharacters(tx,[actor.id],{actor});
    const [route]=await tx.select().from(travelRoutes).where(eq(travelRoutes.id,input.routeId));
    if(!route||route.worldId!==actor.worldId||(route.fromId!==actor.settlementId&&route.toId!==actor.settlementId))throw new DomainError('ROUTE_UNAVAILABLE','Bulunduğun yerden bu rota kullanılamaz.',409);
    const [superseded]=await tx.select({id:travelRoutes.id}).from(travelRoutes).where(and(eq(travelRoutes.fromId,route.fromId),eq(travelRoutes.toId,route.toId),gt(travelRoutes.version,route.version))).limit(1);
    if(superseded)throw new DomainError('ROUTE_UNAVAILABLE','Bu rota güncellendi; yolculuk listesini yenile.',409);
    const [working]=await tx.select({id:productionJobs.id}).from(productionJobs).where(and(eq(productionJobs.characterId,actor.id),eq(productionJobs.status,'running')));
    if(working)throw new DomainError('PRODUCTION_ACTIVE','Üretimin bitmeden yola çıkamazsın.',409);
    if((await tx.select().from(constructionProjects).where(and(eq(constructionProjects.workerId,actor.id),eq(constructionProjects.status,'running')))).length)throw new DomainError('WORKER_BUSY','İnşaat işin bitmeden yola çıkamazsın.',409);
    await closeCharacterOrders(tx,actor);
    const toId=route.fromId===actor.settlementId?route.toId:route.fromId;
    await provisionEconomy(tx,{...actor,settlementId:toId});
    const [world]=await tx.select().from(worlds).where(eq(worlds.id,actor.worldId));
    const units=input.cargo.reduce((sum,c)=>sum+BigInt(c.quantity),0n),durationGameSeconds=travelDuration(route.durationGameSeconds,units),dueAt=new Date(now.getTime()+durationGameSeconds*1000/world.speed),id=randomUUID();
    await tx.execute(sql`INSERT INTO journeys(id,character_id,route_id,from_id,to_id,duration_game_seconds,started_at,due_at,next_attempt_at) VALUES(${id},${actor.id},${route.id},${actor.settlementId},${toId},${durationGameSeconds},${now.toISOString()},${dueAt.toISOString()},${dueAt.toISOString()})`);
    for(const material of input.cargo){
      const source=await inventory(tx,actor,material.itemId),destination=await inventory(tx,{...actor,settlementId:toId},material.itemId),quantity=BigInt(material.quantity);
      if(source.quantity-source.reserved<quantity)throw new DomainError('INSUFFICIENT_STOCK','Yük için kullanılabilir ürün yetersiz.',409);
      if(destination.quantity+destination.incoming+quantity>MAX_VALUE)throw new DomainError('AMOUNT_LIMIT','Varış deposunda bu yük için alan yok.',409);
      const [reservation]=await tx.insert(stockReservations).values({inventoryId:source.id,quantity}).returning(),hold=randomUUID(),cargoId=randomUUID();
      await moveStock(tx,hold,actor.id,'hold',[{inventoryId:source.id,delta:0n,reservedDelta:quantity}]);
      await tx.execute(sql`INSERT INTO travel_cargo(id,journey_id,source_id,destination_id,reservation_id,quantity,hold_operation_id) VALUES(${cargoId},${id},${source.id},${destination.id},${reservation.id},${quantity},${hold})`);
    }
    await privateEvent(tx,actor,'travel.started','Yolculuk başladı; seçilen yük ayrıldı ve açık satışların kapatıldı.',id,now);
    return {characterId:actor.id,journeyId:id};
  });
}
async function finish(tx:Transaction,actor:Character,job:typeof journeys.$inferSelect,status:'arrived'|'cancelled'|'failed',now:Date,code:string|null=null){
  const cargo=await tx.select().from(travelCargo).where(eq(travelCargo.journeyId,job.id));
  for(const c of cargo){
    const op=randomUUID(),arrived=status==='arrived';
    await tx.update(stockReservations).set({status:arrived?'consumed':'released'}).where(eq(stockReservations.id,c.reservationId));
    await moveStock(tx,op,actor.id,arrived?'transport':'release',arrived?[{inventoryId:c.sourceId,delta:-c.quantity,reservedDelta:-c.quantity},{inventoryId:c.destinationId,delta:c.quantity}]:[{inventoryId:c.sourceId,delta:0n,reservedDelta:-c.quantity}],null,arrived?c.id:null);
    await tx.update(travelCargo).set({finalOperationId:op}).where(eq(travelCargo.id,c.id));
  }
  await tx.update(journeys).set({status,finishedAt:now,finishedInXid:sql`txid_current()`,attempts:status==='arrived'||status==='failed'?job.attempts+1:job.attempts,lastErrorCode:code}).where(eq(journeys.id,job.id));
  if(status==='arrived'){await tx.update(characters).set({settlementId:job.toId}).where(eq(characters.id,actor.id));actor.settlementId=job.toId;}
  await privateEvent(tx,actor,`travel.${status}`,status==='arrived'?'Varış tamamlandı; yükün yeni yerleşimde kullanılabilir.':status==='failed'?'Yolculuk sonuçlanamadı; yükün çıkış deposunda serbest bırakıldı.':'Yolculuk iptal edildi; yükün çıkış deposunda serbest bırakıldı.',job.id,now);
}
export async function cancelTravel(db:Database,playerId:string,journeyId:string,key:string,now=new Date()){
  return economicCommand(db,playerId,key,'travel.cancel',{journeyId},async(tx,actor)=>{
    await lockCharacters(tx,[actor.id],{actor,allowTravelling:true});
    const [job]=await tx.select().from(journeys).where(eq(journeys.id,journeyId)).for('update');
    if(!job)throw new DomainError('JOURNEY_NOT_FOUND','Yolculuk bulunamadı.',404);
    if(job.characterId!==actor.id)throw new DomainError('FORBIDDEN','Yalnız kendi yolculuğunu iptal edebilirsin.',403);
    if(job.status!=='travelling')throw new DomainError('JOURNEY_CLOSED','Yolculuk zaten sonuçlanmış.',409);
    await finish(tx,actor,job,'cancelled',now);return {characterId:actor.id,journeyId};
  });
}
export async function cancelCharacterTravel(tx:Transaction,actor:Character,now=new Date()){
  const [job]=await tx.select().from(journeys).where(and(eq(journeys.characterId,actor.id),eq(journeys.status,'travelling'))).for('update');if(job)await finish(tx,actor,job,'cancelled',now);
}
const errorCode=(error:unknown):string=>{if(error instanceof DomainError)return error.code;if(error&&typeof error==='object'){if('code'in error&&typeof error.code==='string'&&/^[A-Z0-9_]{1,60}$/.test(error.code))return error.code;if('cause'in error)return errorCode(error.cause);}return 'TRAVEL_ERROR';};
export async function completeDueTravel(db:Database,id:string,now=new Date()):Promise<'arrived'|'retried'|'failed'|'skipped'>{
  let attempted:number|null=null;
  try{return await db.transaction(async tx=>{
    const [snapshot]=await tx.select().from(journeys).where(eq(journeys.id,id));if(!snapshot||snapshot.status!=='travelling'||snapshot.nextAttemptAt>now)return 'skipped';
    const [actor]=await tx.select().from(characters).where(eq(characters.id,snapshot.characterId)).for('update',{skipLocked:true});if(!actor)return 'skipped';
    const [job]=await tx.select().from(journeys).where(eq(journeys.id,id)).for('update');if(job.status!=='travelling'||job.dueAt>now||job.nextAttemptAt>now)return 'skipped';
    attempted=job.attempts;await finish(tx,actor,job,actor.status==='active'?'arrived':'cancelled',now);return actor.status==='active'?'arrived':'skipped';
  });}catch(error){
    if(attempted===null)throw error;const expected=attempted,code=errorCode(error);
    return db.transaction(async tx=>{
      const [snapshot]=await tx.select().from(journeys).where(eq(journeys.id,id));if(!snapshot||snapshot.status!=='travelling')return 'skipped';
      const [actor]=await tx.select().from(characters).where(eq(characters.id,snapshot.characterId)).for('update');
      const [job]=await tx.select().from(journeys).where(eq(journeys.id,id)).for('update');if(job.status!=='travelling'||job.attempts!==expected)return 'skipped';
      if(job.attempts>=4){await finish(tx,actor,job,'failed',now,code);return 'failed';}
      await tx.update(journeys).set({attempts:job.attempts+1,lastErrorCode:code,nextAttemptAt:new Date(now.getTime()+(job.attempts+1)*60000)}).where(eq(journeys.id,id));return 'retried';
    });
  }
}
export async function processDueTravel(db:Database,now=new Date(),limit=25){
  if(!Number.isInteger(limit)||limit<1||limit>100)throw new Error('Travel batch limit must be 1–100');
  const due=await db.select({id:journeys.id}).from(journeys).innerJoin(characters,eq(characters.id,journeys.characterId)).where(and(eq(characters.worldId,WORLD_ID),eq(journeys.status,'travelling'),lte(journeys.nextAttemptAt,now))).orderBy(asc(journeys.nextAttemptAt),asc(journeys.id)).limit(limit+1);
  const report={scanned:Math.min(limit,due.length),arrived:0,retried:0,failed:0,skipped:0,hasMore:due.length>limit};for(const j of due.slice(0,limit))report[await completeDueTravel(db,j.id,now)]++;return report;
}
