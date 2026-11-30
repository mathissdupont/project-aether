import {createConstruction} from './construction';
import {randomUUID} from 'node:crypto';
import {and,asc,desc,eq,inArray,lte,sql} from 'drizzle-orm';
import {constructionPayments,constructionProjects,stateCashMovements,characters,civicCashMovements,civicElectors,civicProposals,civicVotes,journeys,ledgerAccounts,localCouncils,npcProfiles,productionSites,settlements,worlds,type Database,type Transaction} from '@aether/db';
import {WORLD_ID,worldClock} from '@aether/shared';
import {CIVIC_BALLOT_GAME_SECONDS,civicContributionInput,civicProposalInput,civicVoteInput,expansionCost,npcCivicChoice,type CouncilDto,type CivicChoice,type CivicProposalDto} from '@aether/shared/civic';
import {economicCommand,lockCharacters,wallet,type Character} from './economy';
import {DomainError,recordEvent} from './core';
import {civicCash} from './civic-fiscal';
type Proposal=typeof civicProposals.$inferSelect;
async function council(tx:Transaction,settlementId:string,lock=false){const q=tx.select().from(localCouncils).where(and(eq(localCouncils.settlementId,settlementId),eq(localCouncils.worldId,WORLD_ID)));const [c]=lock?await q.for('update'):await q;if(!c)throw new DomainError('COUNCIL_NOT_FOUND','Yerel meclis bulunamadı.',404);return c;}
async function civicEvent(tx:Transaction,settlementId:string,actorId:string,type:string,title:string,key:string,now:Date){const [town]=await tx.select().from(settlements).where(eq(settlements.id,settlementId)),[world]=await tx.select().from(worlds).where(eq(worlds.id,WORLD_ID));await recordEvent(tx,{worldId:WORLD_ID,provinceId:town.provinceId,actorId,type,title,gameSeconds:worldClock(world.realEpoch,now,world.speed).gameSeconds,occurredAt:now,idempotencyKey:key});}
export async function getCouncil(db:Database,settlementId:string,playerId?:string):Promise<CouncilDto>{
  return db.transaction(async tx=>{
    const c=await council(tx,settlementId),[town]=await tx.select().from(settlements).where(eq(settlements.id,settlementId)),[account]=await tx.select().from(ledgerAccounts).where(eq(ledgerAccounts.councilId,c.id)),[site]=await tx.select().from(productionSites).where(eq(productionSites.settlementId,settlementId)),[world]=await tx.select().from(worlds).where(eq(worlds.id,WORLD_ID));
    const [actor]=playerId?await tx.select().from(characters).where(and(eq(characters.playerId,playerId),eq(characters.worldId,WORLD_ID),eq(characters.status,'active'))):[];
    const moving=actor?(await tx.select({id:journeys.id}).from(journeys).where(and(eq(journeys.characterId,actor.id),eq(journeys.status,'travelling')))).length>0:false;
    const rows=await tx.select().from(civicProposals).where(eq(civicProposals.councilId,c.id)).orderBy(desc(civicProposals.startedAt),desc(civicProposals.id)).limit(20),ids=rows.map(p=>p.id);
    const votes=ids.length?await tx.select({proposalId:civicVotes.proposalId,characterId:civicVotes.characterId,choice:civicVotes.choice,name:characters.name,isNpc:characters.isNpc}).from(civicVotes).innerJoin(characters,eq(characters.id,civicVotes.characterId)).where(inArray(civicVotes.proposalId,ids)):[];
    const electors=actor&&ids.length?await tx.select().from(civicElectors).where(and(inArray(civicElectors.proposalId,ids),eq(civicElectors.characterId,actor.id))):[];
    const authors=rows.length?await tx.select({id:characters.id,name:characters.name}).from(characters).where(inArray(characters.id,rows.map(p=>p.proposerId))):[];
    const constructionActive=(await tx.select().from(constructionProjects).where(and(eq(constructionProjects.councilId,c.id),inArray(constructionProjects.status,['awaiting','running'])))).length>0;
    const now=new Date(),isResident=actor?.homeSettlementId===settlementId;
    const proposals:CivicProposalDto[]=rows.map(p=>{const local=votes.filter(v=>v.proposalId===p.id),myVote=local.find(v=>v.characterId===actor?.id)?.choice??null;return {id:p.id,kind:p.kind,title:p.title,proposerName:authors.find(a=>a.id===p.proposerId)!.name,rateBps:p.rateBps,targetCapacity:p.targetCapacity,cost:p.cost.toString(),eligibleCount:p.eligibleCount,quorum:Math.ceil(p.eligibleCount/2),yes:local.filter(v=>v.choice==='yes').length,no:local.filter(v=>v.choice==='no').length,abstain:local.filter(v=>v.choice==='abstain').length,status:p.status,startedAt:p.startedAt.toISOString(),dueAt:p.dueAt.toISOString(),finishedAt:p.finishedAt?.toISOString()??null,result:p.result,attempts:p.attempts,canVote:!!actor&&!moving&&p.status==='open'&&p.dueAt>now&&!myVote&&electors.some(e=>e.proposalId===p.id),myVote,votes:local.map(v=>({name:v.name,isNpc:v.isNpc,choice:v.choice}))};});
    const localHistory=await tx.select({id:civicCashMovements.id,kind:civicCashMovements.kind,amount:civicCashMovements.amount,actorName:characters.name,createdAt:civicCashMovements.createdAt}).from(civicCashMovements).innerJoin(characters,eq(characters.id,civicCashMovements.actorId)).where(eq(civicCashMovements.councilId,c.id)).orderBy(desc(civicCashMovements.createdAt),desc(civicCashMovements.id)).limit(20);
    const grants=await tx.select({id:stateCashMovements.id,kind:stateCashMovements.kind,amount:stateCashMovements.amount,actorName:characters.name,createdAt:stateCashMovements.createdAt}).from(stateCashMovements).innerJoin(characters,eq(characters.id,stateCashMovements.actorId)).where(eq(stateCashMovements.councilId,c.id)).orderBy(desc(stateCashMovements.createdAt),desc(stateCashMovements.id)).limit(20);
    const buildingCash=await tx.select({id:constructionPayments.id,stage:constructionPayments.stage,amount:constructionPayments.amount,actorName:characters.name,createdAt:constructionPayments.createdAt}).from(constructionPayments).innerJoin(constructionProjects,eq(constructionProjects.id,constructionPayments.projectId)).innerJoin(characters,eq(characters.id,constructionPayments.actorId)).where(and(eq(constructionProjects.councilId,c.id),inArray(constructionPayments.stage,['fund','refund']))).orderBy(desc(constructionPayments.createdAt)).limit(20);
    const history=[...buildingCash.map(h=>({...h,kind:h.stage==='fund'?'construction-fund':'construction-refund'})),...localHistory,...grants.map(h=>({...h,kind:'state-grant'}))].sort((a,b)=>b.createdAt.getTime()-a.createdAt.getTime()||b.id.localeCompare(a.id)).slice(0,20);
    return {workshopBuilt:site.workshopBuilt,constructionActive,id:c.id,settlementId,settlementName:town.name,balance:account.balance.toString(),taxRateBps:c.taxRateBps,revision:c.revision,capacity:site.capacity,nextExpansionCost:site.capacity<4?expansionCost(site.capacity).toString():null,serverNow:now.toISOString(),speed:world.speed,isResident,canPropose:!!isResident&&!moving&&!rows.some(p=>p.status==='open'),proposals,cashHistory:history.map(h=>({...h,amount:h.amount.toString(),actorName:h.kind==='sales-tax'?null:h.actorName,createdAt:h.createdAt.toISOString()}))};
  },{isolationLevel:'repeatable read',accessMode:'read only'});
}
async function castVote(tx:Transaction,actor:Character,p:Proposal,choice:CivicChoice,now:Date){
  if(p.status!=='open'||p.dueAt<=now||p.startedAt>now)throw new DomainError('BALLOT_CLOSED','Oylama süresi dolmuş veya karar sonuçlanmış.',409);
  const [eligible]=await tx.select().from(civicElectors).where(and(eq(civicElectors.proposalId,p.id),eq(civicElectors.characterId,actor.id)));if(!eligible)throw new DomainError('NOT_ELIGIBLE','Bu oylamanın açılış seçmen listesinde yoksun.',403);
  const [exists]=await tx.select().from(civicVotes).where(and(eq(civicVotes.proposalId,p.id),eq(civicVotes.characterId,actor.id)));if(exists)throw new DomainError('ALREADY_VOTED','Oyun zaten kaydedildi; değiştirilemez.',409);
  await tx.execute(sql`INSERT INTO civic_votes(proposal_id,character_id,choice,cast_at) VALUES(${p.id},${actor.id},${choice},${now.toISOString()})`);
}
export async function proposeCivic(db:Database,playerId:string,settlementId:string,raw:unknown,key:string,now=new Date()){
  const input=civicProposalInput.parse(raw);
  return economicCommand(db,playerId,key,'civic.propose',{settlementId,...input},async(tx,actor)=>{
    const npcRows=await tx.select({character:characters,role:npcProfiles.role}).from(characters).innerJoin(npcProfiles,eq(npcProfiles.characterId,characters.id)).where(and(eq(characters.homeSettlementId,settlementId),eq(characters.isNpc,true),eq(characters.status,'active')));
    const locked=await lockCharacters(tx,[actor.id,...npcRows.map(n=>n.character.id)],{actor});const c=await council(tx,settlementId,true);
    if(actor.homeSettlementId!==settlementId)throw new DomainError('RESIDENT_REQUIRED','Öneri için bu yerleşimde ikamet hakkın olmalı.',403);
    if((await tx.select().from(civicProposals).where(and(eq(civicProposals.councilId,c.id),eq(civicProposals.status,'open')))).length)throw new DomainError('PROPOSAL_ACTIVE','Bu mecliste devam eden bir oylama var.',409);
    const [site]=await tx.select().from(productionSites).where(eq(productionSites.settlementId,settlementId)),[world]=await tx.select().from(worlds).where(eq(worlds.id,WORLD_ID));
    if(input.kind==='market-tax'&&input.rateBps===c.taxRateBps)throw new DomainError('POLICY_UNCHANGED','Bu vergi oranı zaten yürürlükte.',409);
    if(input.kind==='workshop-expansion'&&(await tx.select().from(constructionProjects).where(and(eq(constructionProjects.councilId,c.id),inArray(constructionProjects.status,['awaiting','running'])))).length)throw new DomainError('PROJECT_ACTIVE','Önce bekleyen kapal? atölye işini tamamla.',409);
    if(input.kind==='workshop-expansion'&&site.capacity>=4)throw new DomainError('CAPACITY_LIMIT','Ortak alan bu aşamada en fazla dört kişiliktir.',409);
    if(input.kind==='workshop-building'&&(site.workshopBuilt||(await tx.select().from(constructionProjects).where(and(eq(constructionProjects.councilId,c.id),inArray(constructionProjects.status,['awaiting','running'])))).length))throw new DomainError('BUILDING_EXISTS','Kapal? at?lye veya bekleyen in?aat zaten var.',409);
    const electorate=await tx.select().from(characters).where(and(eq(characters.homeSettlementId,settlementId),eq(characters.worldId,WORLD_ID),eq(characters.status,'active')));
    const id=randomUUID(),dueAt=new Date(now.getTime()+CIVIC_BALLOT_GAME_SECONDS*1000/world.speed),rate=input.kind==='market-tax'?input.rateBps:null,target=input.kind==='workshop-building'?site.capacity+2:input.kind==='workshop-expansion'?site.capacity+1:null,cost=input.kind==='workshop-building'?160n:input.kind==='workshop-expansion'?expansionCost(site.capacity):0n;
    await tx.execute(sql`INSERT INTO civic_proposals(id,council_id,proposer_id,kind,title,rate_bps,target_capacity,cost,base_revision,eligible_count,started_at,due_at,next_attempt_at) VALUES(${id},${c.id},${actor.id},${input.kind},${input.title},${rate},${target},${cost},${c.revision},${electorate.length},${now.toISOString()},${dueAt.toISOString()},${dueAt.toISOString()})`);
    for(const a of electorate)await tx.execute(sql`INSERT INTO civic_electors(proposal_id,character_id,player_id) VALUES(${id},${a.id},${a.playerId})`);
    const [p]=await tx.select().from(civicProposals).where(eq(civicProposals.id,id));
    for(const n of npcRows)await castVote(tx,locked.find(a=>a.id===n.character.id)!,p,npcCivicChoice(n.role,p.kind,p.rateBps),now);
    await civicEvent(tx,settlementId,actor.id,'civic.proposed',`${input.title} önerisi yerel mecliste oylamaya açıldı.`,`civic-proposed:${id}`,now);return {characterId:actor.id,proposalId:id};
  });
}
export async function voteCivic(db:Database,playerId:string,proposalId:string,raw:unknown,key:string,now=new Date()){
  const input=civicVoteInput.parse(raw);return economicCommand(db,playerId,key,'civic.vote',{proposalId,...input},async(tx,actor)=>{
    await lockCharacters(tx,[actor.id],{actor});const [snapshot]=await tx.select().from(civicProposals).where(eq(civicProposals.id,proposalId));if(!snapshot)throw new DomainError('PROPOSAL_NOT_FOUND','Öneri bulunamadı.',404);
    const [c]=await tx.select().from(localCouncils).where(eq(localCouncils.id,snapshot.councilId));await council(tx,c.settlementId,true);
    const [p]=await tx.select().from(civicProposals).where(eq(civicProposals.id,proposalId)).for('update');await castVote(tx,actor,p,input.choice,now);return {characterId:actor.id,proposalId};
  });
}
export async function contributeCivic(db:Database,playerId:string,settlementId:string,raw:unknown,key:string,now=new Date()){
  const input=civicContributionInput.parse(raw);return economicCommand(db,playerId,key,'civic.contribute',{settlementId,...input},async(tx,actor)=>{
    await lockCharacters(tx,[actor.id],{actor});const c=await council(tx,settlementId,true);if(actor.settlementId!==settlementId)throw new DomainError('LOCAL_CONTRIBUTION_REQUIRED','Katkı için bu yerleşimde bulunmalısın.',409);
    const personal=await wallet(tx,actor.id),[treasury]=await tx.select().from(ledgerAccounts).where(eq(ledgerAccounts.councilId,c.id)),amount=BigInt(input.amount),transactionId=await civicCash(tx,c.id,actor.id,'contribution',personal.id,treasury.id,amount);
    await civicEvent(tx,settlementId,actor.id,'civic.contribution',`${actor.name}, yerel çalışma bütçesine ${amount} birim katkı yaptı.`,`civic-contribution:${transactionId}`,now);return {characterId:actor.id,transactionId};
  });
}
async function finishCivic(tx:Transaction,p:Proposal,c:typeof localCouncils.$inferSelect,now:Date,forcedFailure=false){
  const votes=await tx.select().from(civicVotes).where(eq(civicVotes.proposalId,p.id)),passed=votes.length>=Math.ceil(p.eligibleCount/2)&&votes.filter(v=>v.choice==='yes').length>votes.filter(v=>v.choice==='no').length;
  const [account]=await tx.select().from(ledgerAccounts).where(eq(ledgerAccounts.councilId,c.id)),[site]=await tx.select().from(productionSites).where(eq(productionSites.settlementId,c.settlementId)).for('update');
  let status:Proposal['status']=forcedFailure?'failed':passed?'enacted':'rejected',result=forcedFailure?'İşlem beş denemede tamamlanamadı.':passed?'Kabul edildi.':'Çoğunluk veya katılım şartı sağlanmadı.';
  if(!forcedFailure&&passed&&(c.revision!==p.baseRevision||(p.kind==='workshop-expansion'&&(account.balance<p.cost||site.capacity+1!==p.targetCapacity)))){status='blocked';result='Oylar kabul yönünde; bütçe veya güncel altyapı koşulu karşılanmadı.';}
  await tx.update(civicProposals).set({status,result,finishedAt:now,finishedInXid:sql`txid_current()`,attempts:p.attempts+1}).where(eq(civicProposals.id,p.id));
  if(status==='enacted'){
    await tx.update(localCouncils).set({revision:c.revision+1,...(p.kind==='market-tax'?{taxRateBps:p.rateBps!}:{})}).where(eq(localCouncils.id,c.id));
    if(p.kind==='workshop-building')await createConstruction(tx,p.id,c.id,site.capacity);
    if(p.kind==='workshop-expansion'){const recipient=await wallet(tx,c.contractorId);await civicCash(tx,c.id,c.contractorId,'public-works',account.id,recipient.id,p.cost,null,p.id);await tx.update(productionSites).set({capacity:p.targetCapacity!}).where(eq(productionSites.id,site.id));}
  }
  await civicEvent(tx,c.settlementId,p.proposerId,`civic.${status}`,`${p.title}: ${result}`,`civic-finished:${p.id}`,now);return status;
}
export async function completeDueCivic(db:Database,id:string,now=new Date()):Promise<'enacted'|'rejected'|'blocked'|'failed'|'retried'|'skipped'>{
  let attempted:number|null=null;
  try{return await db.transaction(async tx=>{
    const [snapshot]=await tx.select().from(civicProposals).where(eq(civicProposals.id,id));if(!snapshot||snapshot.status!=='open'||snapshot.nextAttemptAt>now)return 'skipped';const [c]=await tx.select().from(localCouncils).where(eq(localCouncils.id,snapshot.councilId));
    const [actor]=await tx.select().from(characters).where(eq(characters.id,c.contractorId)).for('update',{skipLocked:true});if(!actor)return 'skipped';const currentCouncil=await council(tx,c.settlementId,true);const [p]=await tx.select().from(civicProposals).where(eq(civicProposals.id,id)).for('update');if(p.status!=='open'||p.dueAt>now||p.nextAttemptAt>now)return 'skipped';attempted=p.attempts;return finishCivic(tx,p,currentCouncil,now);
  });}catch(error){if(attempted===null)throw error;const expected=attempted;return db.transaction(async tx=>{const [s]=await tx.select().from(civicProposals).where(eq(civicProposals.id,id));const [c]=await tx.select().from(localCouncils).where(eq(localCouncils.id,s.councilId));await tx.select().from(characters).where(eq(characters.id,c.contractorId)).for('update');await council(tx,c.settlementId,true);const [p]=await tx.select().from(civicProposals).where(eq(civicProposals.id,id)).for('update');if(p.status!=='open'||p.attempts!==expected)return 'skipped';if(p.attempts>=4)return finishCivic(tx,p,c,now,true);await tx.update(civicProposals).set({attempts:p.attempts+1,nextAttemptAt:new Date(now.getTime()+(p.attempts+1)*60000)}).where(eq(civicProposals.id,id));return 'retried';});}
}
export async function processDueCivic(db:Database,now=new Date(),limit=25){
  if(!Number.isInteger(limit)||limit<1||limit>100)throw new Error('Civic batch limit must be 1–100');const due=await db.select({id:civicProposals.id}).from(civicProposals).where(and(eq(civicProposals.status,'open'),lte(civicProposals.nextAttemptAt,now))).orderBy(asc(civicProposals.nextAttemptAt),asc(civicProposals.id)).limit(limit+1);
  const report={scanned:Math.min(limit,due.length),enacted:0,rejected:0,blocked:0,failed:0,retried:0,skipped:0,hasMore:due.length>limit};for(const p of due.slice(0,limit))report[await completeDueCivic(db,p.id,now)]++;return report;
}
