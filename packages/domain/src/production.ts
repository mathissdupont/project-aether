import {company,companyStock} from './enterprise-context';
import { randomUUID } from 'node:crypto';
import { and, asc, desc, eq, lte, sql } from 'drizzle-orm';
import { constructionProjects,organizations,characters, characterSkills, items, productionInputs, productionJobs, productionOutputs, productionRecipes, productionSites, productionSources, resourceDeposits, settlements, stockReservations, worlds, type Database, type Transaction } from '@aether/db';
import { WORLD_ID } from '@aether/shared';
import { MAX_VALUE } from '@aether/shared/economy';
import { productionDueAt, productionStartInput, scaleMaterials, type ProductionStartInput } from '@aether/shared/production';
import { DomainError,recordEvent } from './core';
import { economicCommand, inventory, lockCharacters, moveStock, privateEvent, type Character } from './economy';
type Job=typeof productionJobs.$inferSelect;
type StockMovement={inventoryId:string;delta:bigint;reservedDelta?:bigint;incomingDelta?:bigint};
const lockSite=(tx:Transaction,id:string)=>tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${id},68120403))`);
export async function sourceAvailability(tx:Transaction,resourceId:string){
  const [source]=await tx.select().from(resourceDeposits).where(eq(resourceDeposits.id,resourceId));
  const result=await tx.execute<{used:string}>(sql`SELECT COALESCE(sum(quantity),0)::text AS used FROM production_sources WHERE resource_id=${resourceId} AND status IN ('held','consumed')`);
  return BigInt(source.capacity)-BigInt(result.rows[0].used);
}
export async function startProduction(db:Database,playerId:string,raw:ProductionStartInput,key:string,now=new Date()){
  const input=productionStartInput.parse(raw);
  return economicCommand(db,playerId,key,'production.start',input,(tx,actor)=>startProductionAction(tx,actor,input,now));
}
export async function startProductionAction(tx:Transaction,actor:Character,raw:ProductionStartInput,now=new Date(),organizationId:string|null=null){
  const input=productionStartInput.parse(raw);
  await lockCharacters(tx,[actor.id],{actor});
  if((await tx.select().from(constructionProjects).where(and(eq(constructionProjects.workerId,actor.id),eq(constructionProjects.status,'running')))).length)throw new DomainError('WORKER_BUSY','İnşaat işini tamamla veya iptal et.',409);
  if(organizationId)await company(tx,organizationId,actor);
  await lockSite(tx,input.siteId);
  const [site]=await tx.select().from(productionSites).where(eq(productionSites.id,input.siteId));
  if(!site||site.worldId!==actor.worldId||site.settlementId!==actor.settlementId)throw new DomainError('SITE_NOT_FOUND','Bu yerleşimdeki üretim alanını seç.',404);
  const [active]=await tx.select().from(productionJobs).where(and(eq(productionJobs.characterId,actor.id),eq(productionJobs.status,'running')));
  if(active)throw new DomainError('PRODUCTION_ACTIVE','Zaten devam eden bir üretim işin var.',409);
  const occupied=await tx.select({id:productionJobs.id}).from(productionJobs).where(and(eq(productionJobs.siteId,site.id),eq(productionJobs.status,'running')));
  if(occupied.length>=site.capacity)throw new DomainError('SITE_BUSY','Ortak çalışma alanı şu anda dolu.',409);
  const [recipe]=await tx.select().from(productionRecipes).where(eq(productionRecipes.id,input.recipeId)).orderBy(desc(productionRecipes.version)).limit(1);
  if(!recipe)throw new DomainError('RECIPE_NOT_FOUND','Üretim tarifi bulunamadı.',404);
  const definition=recipe.definition;
  if(site.technology!==definition.technology)throw new DomainError('TECHNOLOGY_REQUIRED','Bu alan tarifin gerektirdiği altyapıyı desteklemiyor.',409);
  const [skill]=await tx.select().from(characterSkills).where(and(eq(characterSkills.characterId,actor.id),eq(characterSkills.name,definition.skill)));
  if(!skill||skill.level<definition.minimumSkill)throw new DomainError('SKILL_REQUIRED','Tarif için gereken temel beceri eksik.',403);
  const batches=BigInt(input.batches),inputs=scaleMaterials(definition.inputs,batches),outputs=scaleMaterials(definition.outputs,batches);
  const inputStocks=[];
  for(const material of inputs){
    const stock=await (organizationId?companyStock(tx,organizationId,material.itemId):inventory(tx,actor,material.itemId));
    if(stock.quantity-stock.reserved<BigInt(material.quantity))throw new DomainError('INSUFFICIENT_STOCK','Üretim için kullanılabilir girdi yetersiz.',409);
    inputStocks.push({stock,quantity:BigInt(material.quantity)});
  }
  const outputStocks=[];
  for(const material of outputs){
    const stock=await (organizationId?companyStock(tx,organizationId,material.itemId):inventory(tx,actor,material.itemId)),quantity=BigInt(material.quantity);
    if(stock.quantity+stock.incoming+quantity>MAX_VALUE)throw new DomainError('OUTPUT_CAPACITY','Çıktı için stok alanı sınırı aşılıyor.',409);
    outputStocks.push({stock,quantity});
  }
  let selectedSource:{id:string;quantity:bigint}|null=null;
  if(definition.source){
    const [settlement]=await tx.select().from(settlements).where(eq(settlements.id,actor.settlementId));
    const [item]=await tx.select().from(items).where(eq(items.id,definition.source.itemId));
    const sources=await tx.select().from(resourceDeposits).where(and(eq(resourceDeposits.provinceId,settlement.provinceId),eq(resourceDeposits.resource,item.name))).orderBy(asc(resourceDeposits.id));
    const quantity=BigInt(definition.source.quantity)*batches;
    for(const source of sources){
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${source.id},68120404))`);
      if(await sourceAvailability(tx,source.id)>=quantity){selectedSource={id:source.id,quantity};break;}
    }
    if(!selectedSource)throw new DomainError('RESOURCE_DEPLETED','Bu bölgede yeterli kullanılabilir kaynak yok.',409);
  }
  const [world]=await tx.select().from(worlds).where(eq(worlds.id,actor.worldId));
  const dueAt=productionDueAt(now,definition.durationGameSeconds,batches,world.speed);
  const inserted=await tx.execute<{id:string}>(sql`INSERT INTO production_jobs (organization_id,character_id,site_id,recipe_id,recipe_version,definition,batches,started_at,due_at,next_attempt_at) VALUES (${organizationId},${actor.id},${site.id},${recipe.id},${recipe.version},${JSON.stringify(definition)}::jsonb,${Number(batches)},${now.toISOString()},${dueAt.toISOString()},${dueAt.toISOString()}) RETURNING id`);
  const jobId=inserted.rows[0].id;
  const movements:StockMovement[]=[];
  for(const {stock,quantity} of inputStocks){
    const [reservation]=await tx.insert(stockReservations).values({inventoryId:stock.id,quantity}).returning();
    await tx.insert(productionInputs).values({jobId,reservationId:reservation.id});
    movements.push({inventoryId:stock.id,delta:0n,reservedDelta:quantity});
  }
  for(const {stock,quantity} of outputStocks){
    await tx.insert(productionOutputs).values({jobId,inventoryId:stock.id,quantity});
    movements.push({inventoryId:stock.id,delta:0n,incomingDelta:quantity});
  }
  if(selectedSource)await tx.insert(productionSources).values({jobId,resourceId:selectedSource.id,quantity:selectedSource.quantity});
  await moveStock(tx,jobId,actor.id,'production-hold',movements,jobId);
  await privateEvent(tx,actor,'production.started',`${definition.name} işi başlatıldı.`,jobId,now);
  return {characterId:actor.id,jobId};
}
async function jobReservations(tx:Transaction,jobId:string){
  const inputs=await tx.select({reservation:stockReservations}).from(productionInputs).innerJoin(stockReservations,eq(stockReservations.id,productionInputs.reservationId)).where(eq(productionInputs.jobId,jobId));
  const outputs=await tx.select().from(productionOutputs).where(eq(productionOutputs.jobId,jobId));
  const sources=await tx.select().from(productionSources).where(eq(productionSources.jobId,jobId));
  if(inputs.some(i=>i.reservation.status!=='held')||outputs.some(o=>o.status!=='held')||sources.some(s=>s.status!=='held'))throw new DomainError('PRODUCTION_RESERVATION','Üretim rezervasyonları tutarsız.',409);
  return {inputs,outputs,sources};
}
export async function finishJob(tx:Transaction,actor:Character,job:Job,status:'completed'|'cancelled'|'failed',now:Date,lastErrorCode:string|null=null){
  const reservations=await jobReservations(tx,job.id),completed=status==='completed',state=completed?'consumed' as const:'released' as const,operationId=randomUUID();
  const movements:StockMovement[]=[];
  for(const {reservation:r} of reservations.inputs){
    await tx.update(stockReservations).set({status:state}).where(eq(stockReservations.id,r.id));
    movements.push({inventoryId:r.inventoryId,delta:completed?-r.quantity:0n,reservedDelta:-r.quantity});
  }
  for(const r of reservations.outputs){
    await tx.update(productionOutputs).set({status:state}).where(eq(productionOutputs.id,r.id));
    movements.push({inventoryId:r.inventoryId,delta:completed?r.quantity:0n,incomingDelta:-r.quantity});
  }
  for(const r of reservations.sources)await tx.update(productionSources).set({status:state}).where(eq(productionSources.id,r.id));
  await moveStock(tx,operationId,actor.id,completed?'production-complete':'production-cancel',movements,job.id);
  await tx.update(productionJobs).set({status,finishedAt:now,resultOperationId:operationId,attempts:completed||status==='failed'?job.attempts+1:job.attempts,lastErrorCode}).where(eq(productionJobs.id,job.id));
  const event=await privateEvent(tx,actor,`production.${status}`,completed?`${job.definition.name} tamamlandı; çıktılar stoklara eklendi.`:status==='failed'?`${job.definition.name} başarısız oldu; rezervasyonlar çözüldü.`:`${job.definition.name} iptal edildi; rezervasyonlar çözüldü.`,job.id,now);
  if(actor.isNpc&&completed){
    const [town]=await tx.select().from(settlements).where(eq(settlements.id,actor.settlementId));
    await recordEvent(tx,{worldId:actor.worldId,actorId:actor.id,provinceId:town.provinceId,type:'npc.production.completed',title:`${actor.name} (NPC), üretim işini tamamladı.`,gameSeconds:event.gameSeconds,occurredAt:now,idempotencyKey:`npc-production:${job.id}`,payload:{jobId:job.id}});
  }
}
export async function cancelProduction(db:Database,playerId:string,jobId:string,key:string,now=new Date()){
  return economicCommand(db,playerId,key,'production.cancel',{jobId},async(tx,actor)=>{
    await lockCharacters(tx,[actor.id],{actor});
    const [snapshot]=await tx.select().from(productionJobs).where(eq(productionJobs.id,jobId));
    if(!snapshot)throw new DomainError('PRODUCTION_NOT_FOUND','Üretim işi bulunamadı.',404);
    if(snapshot.organizationId)throw new DomainError('COMPANY_JOB','Şirket üretimini şirket ekranından yönet.',403);
    if(snapshot.characterId!==actor.id)throw new DomainError('FORBIDDEN','Yalnızca kendi üretim işini iptal edebilirsin.',403);
    if(snapshot.organizationId)await tx.select().from(organizations).where(eq(organizations.id,snapshot.organizationId)).for('update');
    await lockSite(tx,snapshot.siteId);
    const [job]=await tx.select().from(productionJobs).where(eq(productionJobs.id,jobId)).for('update');
    if(job.status!=='running')throw new DomainError('PRODUCTION_CLOSED','Üretim işi zaten kapanmış.',409);
    await finishJob(tx,actor,job,'cancelled',now);
    return {characterId:actor.id,jobId};
  });
}
export async function cancelCharacterProduction(tx:Transaction,actor:Character,now=new Date()){
  const jobs=await tx.select().from(productionJobs).where(and(eq(productionJobs.characterId,actor.id),eq(productionJobs.status,'running'))).orderBy(asc(productionJobs.id));
  for(const snapshot of jobs){await lockSite(tx,snapshot.siteId);const [job]=await tx.select().from(productionJobs).where(eq(productionJobs.id,snapshot.id)).for('update');if(job.status==='running')await finishJob(tx,actor,job,'cancelled',now);}
}
function failureCode(error:unknown):string{
  if(error instanceof DomainError)return error.code;
  if(error&&typeof error==='object'){if('code'in error&&typeof error.code==='string'&&/^[A-Z0-9_]{1,60}$/.test(error.code))return error.code;if('cause'in error)return failureCode(error.cause);}
  return 'PRODUCTION_ERROR';
}
export async function completeDueProduction(db:Database,jobId:string,now=new Date()):Promise<'completed'|'retried'|'failed'|'skipped'>{
  let attempted:number|null=null;
  try{return await db.transaction(async tx=>{
    const [snapshot]=await tx.select().from(productionJobs).where(eq(productionJobs.id,jobId));
    if(!snapshot||snapshot.status!=='running'||snapshot.nextAttemptAt>now)return 'skipped';
    // Character first, then site/job: same lock order as user commands and retirement.
    const [actor]=await tx.select().from(characters).where(eq(characters.id,snapshot.characterId)).for('update',{skipLocked:true});
    if(!actor)return 'skipped';
    if(actor.worldId!==WORLD_ID)return 'skipped';
    if(snapshot.organizationId)await tx.select().from(organizations).where(eq(organizations.id,snapshot.organizationId)).for('update');
    await lockSite(tx,snapshot.siteId);
    const [job]=await tx.select().from(productionJobs).where(eq(productionJobs.id,jobId)).for('update');
    if(job.status!=='running'||job.dueAt>now||job.nextAttemptAt>now)return 'skipped';
    attempted=job.attempts;
    if(actor.status!=='active'){await finishJob(tx,actor,job,'cancelled',now);return 'skipped';}
    await finishJob(tx,actor,job,'completed',now);return 'completed';
  });}catch(error){
    if(attempted===null)throw error;
    const expected=attempted,code=failureCode(error);
    return db.transaction(async tx=>{
      const [snapshot]=await tx.select().from(productionJobs).where(eq(productionJobs.id,jobId));
      if(!snapshot||snapshot.status!=='running')return 'skipped';
      const [actor]=await tx.select().from(characters).where(eq(characters.id,snapshot.characterId)).for('update');
      if(snapshot.organizationId)await tx.select().from(organizations).where(eq(organizations.id,snapshot.organizationId)).for('update');
      await lockSite(tx,snapshot.siteId);
      const [job]=await tx.select().from(productionJobs).where(eq(productionJobs.id,jobId)).for('update');
      if(job.status!=='running'||job.attempts!==expected)return 'skipped';
      if(job.attempts>=4){await finishJob(tx,actor,job,'failed',now,code);return 'failed';}
      await tx.update(productionJobs).set({attempts:job.attempts+1,lastErrorCode:code,nextAttemptAt:new Date(now.getTime()+Math.min((job.attempts+1)*60000,900000))}).where(eq(productionJobs.id,jobId));
      return 'retried';
    });
  }
}
export async function processDueProduction(db:Database,now=new Date(),limit=25){
  if(!Number.isInteger(limit)||limit<1||limit>100)throw new Error('Production batch limit must be 1–100');
  const candidates=await db.select({id:productionJobs.id}).from(productionJobs).innerJoin(productionSites,eq(productionSites.id,productionJobs.siteId)).where(and(eq(productionSites.worldId,WORLD_ID),eq(productionJobs.status,'running'),lte(productionJobs.nextAttemptAt,now))).orderBy(asc(productionJobs.nextAttemptAt),asc(productionJobs.id)).limit(limit+1);
  const report={scanned:Math.min(candidates.length,limit),completed:0,retried:0,failed:0,skipped:0,hasMore:candidates.length>limit};
  for(const job of candidates.slice(0,limit)){const outcome=await completeDueProduction(db,job.id,now);report[outcome]++;}
  return report;
}
