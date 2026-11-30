import {createHash,randomUUID} from 'node:crypto';
import {and,asc,desc,eq,inArray,isNull,lte,sql} from 'drizzle-orm';
import {characters,citizenships,journeys,ledgerAccounts,localCouncils,npcProfiles,officeHolders,productionSites,settlements,stateCandidates,stateCashMovements,stateElections,stateElectors,stateOffices,states,stateTerritories,stateVotes,worlds,type Database,type Transaction} from '@aether/db';
import {WORLD_ID,worldClock} from '@aether/shared';
import {candidacyInput,electionVoteInput,MANDATE_GAME_SECONDS,NOMINATION_GAME_SECONDS,priorityForRole,stateContributionInput,stateGrantInput,VOTING_GAME_SECONDS,type PoliticsDto} from '@aether/shared/politics';
import {authorize} from './authorization';
import {DomainError,recordEvent} from './core';
import {economicCommand,lockCharacters,postMoney,wallet,type Character} from './economy';

type Election=typeof stateElections.$inferSelect;
async function office(tx:Transaction,stateId:string,lock=false){
  // Offices are immutable seed records. Serialize commands without granting UPDATE on them.
  if(lock)await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${stateId},9009))`);
  const [o]=await tx.select().from(stateOffices).where(eq(stateOffices.stateId,stateId));
  if(!o)throw new DomainError('STATE_NOT_FOUND','Devlet kurumu bulunamadı.',404);return o;
}
async function citizen(tx:Transaction,actor:Character,stateId:string){
  const [c]=await tx.select().from(citizenships).where(and(eq(citizenships.characterId,actor.id),eq(citizenships.stateId,stateId)));
  if(!c)throw new DomainError('CITIZEN_REQUIRED','Bu işlem için devletin vatandaşı olmalısın.',403);
}
async function politicsEvent(tx:Transaction,stateId:string,actorId:string,type:string,title:string,key:string,now:Date){
  const [s]=await tx.select().from(states).where(eq(states.id,stateId)),[world]=await tx.select().from(worlds).where(eq(worlds.id,WORLD_ID));
  await recordEvent(tx,{worldId:WORLD_ID,provinceId:s.capitalId,actorId,type,title,gameSeconds:worldClock(world.realEpoch,now,world.speed).gameSeconds,occurredAt:now,idempotencyKey:key,payload:{stateId}});
}
async function activeCandidates(tx:Transaction,e:Election){
  const [o]=await tx.select().from(stateOffices).where(eq(stateOffices.id,e.officeId));
  return tx.select({candidate:stateCandidates,character:characters}).from(stateCandidates).innerJoin(characters,eq(characters.id,stateCandidates.characterId)).innerJoin(citizenships,and(eq(citizenships.characterId,characters.id),eq(citizenships.stateId,o.stateId))).where(and(eq(stateCandidates.electionId,e.id),isNull(stateCandidates.withdrawnAt),eq(characters.status,'active'))).orderBy(asc(characters.id));
}
async function nominate(tx:Transaction,actor:Character,e:Election,input:{priority:typeof stateCandidates.$inferSelect.priority;manifesto:string},now:Date){
  if(e.status!=='nominating'||now<e.startedAt||now>=e.nominationEndsAt)throw new DomainError('NOMINATIONS_CLOSED','Adaylık süresi kapandı.',409);
  const [eligible]=await tx.select().from(stateElectors).where(and(eq(stateElectors.electionId,e.id),eq(stateElectors.characterId,actor.id)));
  if(!eligible)throw new DomainError('NOT_ELIGIBLE','Seçimin açılış seçmen listesinde değilsin.',403);
  const existing=await tx.select().from(stateCandidates).where(eq(stateCandidates.electionId,e.id));
  if(existing.some(c=>c.characterId===actor.id))throw new DomainError('ALREADY_CANDIDATE','Adaylık kaydın zaten var.',409);
  if(existing.length>=20)throw new DomainError('CANDIDATE_LIMIT','Bu prototipte bir seçim en fazla 20 aday alabilir.',409);
  await tx.execute(sql`INSERT INTO state_candidates(election_id,character_id,priority,manifesto,nominated_at) VALUES(${e.id},${actor.id},${input.priority},${input.manifesto},${now.toISOString()})`);
}
async function castVote(tx:Transaction,actor:Character,e:Election,candidateId:string,now:Date){
  if(e.status!=='voting'||now<e.nominationEndsAt||now>=e.votingEndsAt)throw new DomainError('ELECTION_CLOSED','Oy verme süresi kapalı.',409);
  const [o]=await tx.select().from(stateOffices).where(eq(stateOffices.id,e.officeId));await citizen(tx,actor,o.stateId);
  const [eligible]=await tx.select().from(stateElectors).where(and(eq(stateElectors.electionId,e.id),eq(stateElectors.characterId,actor.id)));
  if(!eligible)throw new DomainError('NOT_ELIGIBLE','Seçimin açılış seçmen listesinde değilsin.',403);
  if((await tx.select().from(stateVotes).where(and(eq(stateVotes.electionId,e.id),eq(stateVotes.characterId,actor.id)))).length)throw new DomainError('ALREADY_VOTED','Oyun zaten kaydedildi; değiştirilemez.',409);
  if(!(await activeCandidates(tx,e)).some(c=>c.character.id===candidateId))throw new DomainError('CANDIDATE_UNAVAILABLE','Aday artık seçilebilir değil.',409);
  await tx.execute(sql`INSERT INTO state_votes(election_id,character_id,candidate_id,cast_at) VALUES(${e.id},${actor.id},${candidateId},${now.toISOString()})`);
}
export async function startStateElection(db:Database,playerId:string,stateId:string,key:string,now=new Date()){
  return economicCommand(db,playerId,key,'state.election.start',{stateId},async(tx,actor)=>{
    await lockCharacters(tx,[actor.id],{actor,allowTravelling:true});await citizen(tx,actor,stateId);const o=await office(tx,stateId,true);
    if((await tx.select().from(stateElections).where(and(eq(stateElections.officeId,o.id),inArray(stateElections.status,['nominating','voting'])))).length)throw new DomainError('ELECTION_ACTIVE','Bu devletin seçimi zaten sürüyor.',409);
    const holders=await tx.select().from(officeHolders).where(and(eq(officeHolders.officeId,o.id),isNull(officeHolders.endedAt)));
    if(holders.some(h=>h.termEndsAt>now))throw new DomainError('MANDATE_ACTIVE','Temsilcinin görev süresi devam ediyor.',409);
    for(const h of holders)await tx.update(officeHolders).set({endedAt:h.termEndsAt}).where(eq(officeHolders.id,h.id));
    const electorate=await tx.select({character:characters,role:npcProfiles.role}).from(characters).innerJoin(citizenships,and(eq(citizenships.characterId,characters.id),eq(citizenships.stateId,stateId))).leftJoin(npcProfiles,eq(npcProfiles.characterId,characters.id)).where(and(eq(characters.worldId,WORLD_ID),eq(characters.status,'active'))).orderBy(asc(characters.id));
    if(electorate.length>2000)throw new DomainError('ELECTORATE_LIMIT','Bu prototipte bir seçim en fazla 2000 seçmeni destekler.',409);
    const [world]=await tx.select().from(worlds).where(eq(worlds.id,WORLD_ID));const id=randomUUID(),nominationEndsAt=new Date(now.getTime()+NOMINATION_GAME_SECONDS*1000/world.speed),votingEndsAt=new Date(nominationEndsAt.getTime()+VOTING_GAME_SECONDS*1000/world.speed);
    await tx.execute(sql`INSERT INTO state_elections(id,office_id,initiator_id,started_at,nomination_ends_at,voting_ends_at,eligible_count,next_attempt_at) VALUES(${id},${o.id},${actor.id},${now.toISOString()},${nominationEndsAt.toISOString()},${votingEndsAt.toISOString()},${electorate.length},${nominationEndsAt.toISOString()})`);
    for(const a of electorate)await tx.execute(sql`INSERT INTO state_electors(election_id,character_id,player_id) VALUES(${id},${a.character.id},${a.character.playerId})`);
    const [e]=await tx.select().from(stateElections).where(eq(stateElections.id,id)),npc=electorate.find(a=>a.character.isNpc);
    if(npc)await nominate(tx,npc.character,e,{priority:priorityForRole(npc.role??''),manifesto:'Yerel üretim ile kamu bütçesi arasında dengeli bir çalışma yürüteceğim.'},now);
    await politicsEvent(tx,stateId,actor.id,'state.election.opened','Halk temsilciliği için adaylık dönemi açıldı.',`state-election-opened:${id}`,now);return {characterId:actor.id,electionId:id};
  });
}
async function electionCommand(db:Database,playerId:string,id:string,key:string,action:string,input:unknown,execute:(tx:Transaction,actor:Character,e:Election,stateId:string)=>Promise<void>){
  return economicCommand(db,playerId,key,action,{electionId:id,input},async(tx,actor)=>{
    await lockCharacters(tx,[actor.id],{actor,allowTravelling:true});const [snapshot]=await tx.select().from(stateElections).where(eq(stateElections.id,id));if(!snapshot)throw new DomainError('ELECTION_NOT_FOUND','Seçim bulunamadı.',404);
    const [o]=await tx.select().from(stateOffices).where(eq(stateOffices.id,snapshot.officeId));await citizen(tx,actor,o.stateId);await office(tx,o.stateId,true);const [e]=await tx.select().from(stateElections).where(eq(stateElections.id,id)).for('update');await execute(tx,actor,e,o.stateId);return {characterId:actor.id,electionId:id};
  });
}
export async function standStateElection(db:Database,playerId:string,id:string,raw:unknown,key:string,now=new Date()){
  const input=candidacyInput.parse(raw);return electionCommand(db,playerId,id,key,'state.election.stand',input,async(tx,actor,e,stateId)=>{await nominate(tx,actor,e,input,now);await politicsEvent(tx,stateId,actor.id,'state.candidate.entered',`${actor.name}, halk temsilciliğine aday oldu.`,`state-candidate:${id}:${actor.id}`,now);});
}
export async function withdrawStateCandidacy(db:Database,playerId:string,id:string,key:string,now=new Date()){
  return electionCommand(db,playerId,id,key,'state.election.withdraw',{},async(tx,actor,e,stateId)=>{
    if(e.status!=='nominating'||now>=e.nominationEndsAt)throw new DomainError('NOMINATIONS_CLOSED','Adaylıktan çekilme süresi kapandı.',409);
    const [c]=await tx.select().from(stateCandidates).where(and(eq(stateCandidates.electionId,id),eq(stateCandidates.characterId,actor.id),isNull(stateCandidates.withdrawnAt)));if(!c)throw new DomainError('CANDIDATE_NOT_FOUND','Aktif adaylığın yok.',409);
    await tx.update(stateCandidates).set({withdrawnAt:now}).where(and(eq(stateCandidates.electionId,id),eq(stateCandidates.characterId,actor.id)));await politicsEvent(tx,stateId,actor.id,'state.candidate.withdrawn',`${actor.name}, adaylıktan çekildi.`,`state-withdraw:${id}:${actor.id}`,now);
  });
}
export async function voteStateElection(db:Database,playerId:string,id:string,raw:unknown,key:string,now=new Date()){
  const input=electionVoteInput.parse(raw);return electionCommand(db,playerId,id,key,'state.election.vote',input,async(tx,actor,e)=>castVote(tx,actor,e,input.candidateId,now));
}
export async function prepareStateRetirement(tx:Transaction,actor:Character,now:Date){
  const holders=await tx.select().from(officeHolders).where(and(eq(officeHolders.characterId,actor.id),isNull(officeHolders.endedAt))).orderBy(asc(officeHolders.officeId));
  for(const h of holders){const [o]=await tx.select().from(stateOffices).where(eq(stateOffices.id,h.officeId));await office(tx,o.stateId,true);await tx.update(officeHolders).set({endedAt:new Date(Math.min(now.getTime(),h.termEndsAt.getTime()))}).where(eq(officeHolders.id,h.id));await politicsEvent(tx,o.stateId,actor.id,'state.mandate.ended',`${actor.name}, halk temsilciliğinden ayrıldı.`,`state-mandate-ended:${h.id}`,now);}
}
export async function resignStateOffice(db:Database,playerId:string,stateId:string,key:string,now=new Date()){
  return economicCommand(db,playerId,key,'state.resign',{stateId},async(tx,actor)=>{await lockCharacters(tx,[actor.id],{actor,allowTravelling:true});await office(tx,stateId,true);const [h]=await tx.select().from(officeHolders).innerJoin(stateOffices,eq(stateOffices.id,officeHolders.officeId)).where(and(eq(stateOffices.stateId,stateId),eq(officeHolders.characterId,actor.id),isNull(officeHolders.endedAt)));if(!h||h.office_holders.termEndsAt<=now)throw new DomainError('FORBIDDEN','Bu devletin görevdeki temsilcisi değilsin.',403);await prepareStateRetirement(tx,actor,now);return {characterId:actor.id};});
}
async function stateCash(tx:Transaction,stateId:string,actor:Character,kind:'contribution'|'grant',amount:bigint,now:Date,councilId:string|null=null,mandateId:string|null=null){
  const id=randomUUID(),[treasury]=await tx.select().from(ledgerAccounts).where(eq(ledgerAccounts.stateId,stateId));
  const other=kind==='contribution'?await wallet(tx,actor.id):(await tx.select().from(ledgerAccounts).where(eq(ledgerAccounts.councilId,councilId!)))[0];
  const posting=await postMoney(tx,kind==='contribution'?other.id:treasury.id,kind==='contribution'?treasury.id:other.id,amount,actor.id,'state',`state:${id}`,{stateId,kind});
  await tx.execute(sql`INSERT INTO state_cash_movements(id,state_id,actor_id,kind,amount,transaction_id,council_id,mandate_id,created_at) VALUES(${id},${stateId},${actor.id},${kind},${amount},${posting.id},${councilId},${mandateId},${now.toISOString()})`);return posting.id;
}
export async function contributeState(db:Database,playerId:string,stateId:string,raw:unknown,key:string,now=new Date()){
  const input=stateContributionInput.parse(raw);return economicCommand(db,playerId,key,'state.contribute',{stateId,...input},async(tx,actor)=>{await lockCharacters(tx,[actor.id],{actor});await citizen(tx,actor,stateId);await office(tx,stateId,true);const transactionId=await stateCash(tx,stateId,actor,'contribution',BigInt(input.amount),now);await politicsEvent(tx,stateId,actor.id,'state.contribution',`${actor.name}, devletin kamu bütçesine ${input.amount} birim katkı yaptı.`,`state-money:${transactionId}`,now);return {characterId:actor.id,transactionId};});
}
export async function grantStateCouncil(db:Database,playerId:string,stateId:string,raw:unknown,key:string,now=new Date()){
  const input=stateGrantInput.parse(raw);return economicCommand(db,playerId,key,'state.grant',{stateId,...input},async(tx,actor)=>{
    await lockCharacters(tx,[actor.id],{actor});await citizen(tx,actor,stateId);const o=await office(tx,stateId,true),[h]=await tx.select().from(officeHolders).where(and(eq(officeHolders.officeId,o.id),eq(officeHolders.characterId,actor.id),isNull(officeHolders.endedAt)));
    authorize({playerId,characterId:actor.id,status:actor.status},'state.manage',{stateId},{citizenStateIds:[stateId],grantedPermissions:h&&h.startedAt<=now&&h.termEndsAt>now?[`state.manage:${stateId}`]:[]});
    const [c]=await tx.select({c:localCouncils}).from(localCouncils).innerJoin(settlements,eq(settlements.id,localCouncils.settlementId)).innerJoin(stateTerritories,and(eq(stateTerritories.provinceId,settlements.provinceId),eq(stateTerritories.stateId,stateId),eq(stateTerritories.relation,'sovereignty'),isNull(stateTerritories.validUntil))).where(eq(localCouncils.id,input.councilId));if(!c)throw new DomainError('FOREIGN_COUNCIL','Bütçe yalnız bu devletin egemenliğindeki yerel meclislere aktarılabilir.',403);
    await tx.select().from(localCouncils).where(eq(localCouncils.id,c.c.id)).for('update');const transactionId=await stateCash(tx,stateId,actor,'grant',BigInt(input.amount),now,c.c.id,h.id);await politicsEvent(tx,stateId,actor.id,'state.grant',`${actor.name}, yerel çalışma bütçesine ${input.amount} birim aktardı.`,`state-money:${transactionId}`,now);return {characterId:actor.id,transactionId};
  });
}

async function advanceElection(tx:Transaction,e:Election,stateId:string,now:Date,failed=false){
  if(!failed&&e.status==='nominating'&&now<e.votingEndsAt){
    await tx.update(stateElections).set({status:'voting',attempts:0,nextAttemptAt:e.votingEndsAt}).where(eq(stateElections.id,e.id));const current={...e,status:'voting' as const},candidates=await activeCandidates(tx,e);
    const voters=await tx.select({actor:characters,role:npcProfiles.role}).from(stateElectors).innerJoin(characters,eq(characters.id,stateElectors.characterId)).innerJoin(npcProfiles,eq(npcProfiles.characterId,characters.id)).where(and(eq(stateElectors.electionId,e.id),eq(characters.status,'active'))).orderBy(asc(characters.id));
    for(const v of voters){const preferred=priorityForRole(v.role),ranked=[...candidates].sort((a,b)=>Number(b.candidate.priority===preferred)-Number(a.candidate.priority===preferred)||createHash('sha256').update(`${e.id}:${v.actor.id}:${a.character.id}`).digest('hex').localeCompare(createHash('sha256').update(`${e.id}:${v.actor.id}:${b.character.id}`).digest('hex')));if(ranked[0])await castVote(tx,v.actor,current,ranked[0].character.id,now);}
    await politicsEvent(tx,stateId,e.initiatorId,'state.election.voting','Halk temsilciliği seçimi oy vermeye açıldı.',`state-election-voting:${e.id}`,now);return 'voting' as const;
  }
  const votes=await tx.select().from(stateVotes).where(eq(stateVotes.electionId,e.id)),candidates=await activeCandidates(tx,e),counts=candidates.map(c=>({id:c.character.id,count:votes.filter(v=>v.candidateId===c.character.id).length})),best=Math.max(0,...counts.map(c=>c.count)),leaders=counts.filter(c=>c.count===best);
  // Missed entire voting windows are voided, never backfilled with invented ballots.
  const winner=!failed&&e.status==='voting'&&votes.length>=Math.ceil(e.eligibleCount/2)&&leaders.length===1?leaders[0].id:null,status=failed?'failed':winner?'resolved':'void',result=failed?'İşlem beş denemede tamamlanamadı.':winner?'Tek en yüksek oy ve katılım koşulu sağlandı.':e.status==='nominating'?'Oy verme dönemi sunucu kesintisinde geçti; seçim yeniden açılabilir.':'Katılım, geçerli aday veya eşitlik koşulu nedeniyle temsilci seçilemedi.';
  await tx.update(stateElections).set({status,winnerId:winner,result,finishedAt:now,finishedInXid:sql`txid_current()`,attempts:e.attempts+1}).where(eq(stateElections.id,e.id));
  if(winner){const [world]=await tx.select().from(worlds).where(eq(worlds.id,WORLD_ID));await tx.execute(sql`INSERT INTO office_holders(office_id,election_id,character_id,started_at,term_ends_at) VALUES(${e.officeId},${e.id},${winner},${now.toISOString()},${new Date(now.getTime()+MANDATE_GAME_SECONDS*1000/world.speed).toISOString()})`);}
  await politicsEvent(tx,stateId,e.initiatorId,`state.election.${status}`,`Halk temsilciliği seçimi: ${result}`,`state-election-finished:${e.id}`,now);return status;
}
export async function completeDueElection(db:Database,id:string,now=new Date()):Promise<'voting'|'resolved'|'void'|'failed'|'retried'|'skipped'>{
  let attempted:number|null=null;
  async function locked(tx:Transaction,skip:boolean){
    const [snapshot]=await tx.select().from(stateElections).where(eq(stateElections.id,id));if(!snapshot||!['nominating','voting'].includes(snapshot.status)||snapshot.nextAttemptAt>now)return null;
    const ids=(await tx.select().from(stateElectors).where(eq(stateElectors.electionId,id))).map(v=>v.characterId);const lockedActors=await tx.select().from(characters).where(inArray(characters.id,ids)).orderBy(asc(characters.id)).for('update',skip?{skipLocked:true}:undefined);if(lockedActors.length!==ids.length)return null;
    const [o]=await tx.select().from(stateOffices).where(eq(stateOffices.id,snapshot.officeId));await office(tx,o.stateId,true);const [e]=await tx.select().from(stateElections).where(eq(stateElections.id,id)).for('update');if(!['nominating','voting'].includes(e.status)||e.nextAttemptAt>now)return null;return {e,stateId:o.stateId};
  }
  try{return await db.transaction(async tx=>{const row=await locked(tx,true);if(!row)return 'skipped';attempted=row.e.attempts;return advanceElection(tx,row.e,row.stateId,now);});}
  catch(error){if(attempted===null)throw error;const expected=attempted;return db.transaction(async tx=>{const row=await locked(tx,false);if(!row||row.e.attempts!==expected)return 'skipped';if(row.e.attempts>=4)return advanceElection(tx,row.e,row.stateId,now,true);await tx.update(stateElections).set({attempts:row.e.attempts+1,nextAttemptAt:new Date(now.getTime()+(row.e.attempts+1)*10000)}).where(eq(stateElections.id,id));return 'retried';});}
}
export async function processDueElections(db:Database,now=new Date(),limit=25){
  if(!Number.isInteger(limit)||limit<1||limit>100)throw new Error('Election batch limit must be 1–100');const due=await db.select({id:stateElections.id}).from(stateElections).where(and(inArray(stateElections.status,['nominating','voting']),lte(stateElections.nextAttemptAt,now))).orderBy(asc(stateElections.nextAttemptAt),asc(stateElections.id)).limit(limit+1);
  const report={scanned:Math.min(limit,due.length),voting:0,resolved:0,void:0,failed:0,retried:0,skipped:0,hasMore:due.length>limit};for(const e of due.slice(0,limit))report[await completeDueElection(db,e.id,now)]++;return report;
}

export async function getStatePolitics(db:Database,stateId:string,playerId?:string):Promise<PoliticsDto>{
  return db.transaction(async tx=>{
    const o=await office(tx,stateId),[s]=await tx.select().from(states).where(eq(states.id,stateId)),[world]=await tx.select().from(worlds).where(eq(worlds.id,WORLD_ID)),[treasury]=await tx.select().from(ledgerAccounts).where(eq(ledgerAccounts.stateId,stateId)),now=new Date();
    const [actor]=playerId?await tx.select().from(characters).where(and(eq(characters.playerId,playerId),eq(characters.status,'active'),eq(characters.worldId,WORLD_ID))):[];
    const citizens=await tx.select({id:characters.id}).from(citizenships).innerJoin(characters,eq(characters.id,citizenships.characterId)).where(and(eq(citizenships.stateId,stateId),eq(characters.status,'active'))),isCitizen=!!actor&&citizens.some(c=>c.id===actor.id),moving=!!actor&&(await tx.select().from(journeys).where(and(eq(journeys.characterId,actor.id),eq(journeys.status,'travelling')))).length>0;
    const [holder]=await tx.select({h:officeHolders,a:characters}).from(officeHolders).innerJoin(characters,eq(characters.id,officeHolders.characterId)).innerJoin(citizenships,and(eq(citizenships.characterId,characters.id),eq(citizenships.stateId,stateId))).where(and(eq(officeHolders.officeId,o.id),isNull(officeHolders.endedAt),eq(characters.status,'active')));
    const representative=holder&&holder.h.startedAt<=now&&holder.h.termEndsAt>now?{id:holder.h.id,characterId:holder.a.id,name:holder.a.name,isNpc:holder.a.isNpc,startedAt:holder.h.startedAt.toISOString(),termEndsAt:holder.h.termEndsAt.toISOString()}:null;
    const rows=await tx.select().from(stateElections).where(eq(stateElections.officeId,o.id)).orderBy(desc(stateElections.startedAt),desc(stateElections.id)).limit(20),elections:PoliticsDto['elections']=[],ids=rows.map(e=>e.id);
    const allCandidates=ids.length?await tx.select({c:stateCandidates,a:characters,citizenship:citizenships.stateId}).from(stateCandidates).innerJoin(characters,eq(characters.id,stateCandidates.characterId)).leftJoin(citizenships,eq(citizenships.characterId,characters.id)).where(inArray(stateCandidates.electionId,ids)).orderBy(asc(stateCandidates.nominatedAt),asc(characters.id)):[];
    const allVotes=ids.length?await tx.select({v:stateVotes,a:characters}).from(stateVotes).innerJoin(characters,eq(characters.id,stateVotes.characterId)).where(inArray(stateVotes.electionId,ids)).orderBy(asc(stateVotes.castAt),asc(characters.id)):[];
    const myElectorates=actor&&ids.length?await tx.select().from(stateElectors).where(and(inArray(stateElectors.electionId,ids),eq(stateElectors.characterId,actor.id))):[];
    for(const e of rows){
      const candidates=allCandidates.filter(c=>c.c.electionId===e.id),votes=allVotes.filter(v=>v.v.electionId===e.id);
      const eligible=myElectorates.some(v=>v.electionId===e.id),myVote=votes.find(v=>v.a.id===actor?.id)?.v.candidateId??null;
      elections.push({id:e.id,status:e.status,startedAt:e.startedAt.toISOString(),nominationEndsAt:e.nominationEndsAt.toISOString(),votingEndsAt:e.votingEndsAt.toISOString(),finishedAt:e.finishedAt?.toISOString()??null,eligibleCount:e.eligibleCount,quorum:Math.ceil(e.eligibleCount/2),turnout:votes.length,winnerId:e.winnerId,result:e.result,attempts:e.attempts,canStand:isCitizen&&eligible&&e.status==='nominating'&&e.nominationEndsAt>now&&candidates.length<20&&!candidates.some(c=>c.a.id===actor?.id),canVote:isCitizen&&eligible&&e.status==='voting'&&e.votingEndsAt>now&&!myVote,myVote,candidates:candidates.map(({a,c,citizenship})=>({characterId:a.id,name:a.name,isNpc:a.isNpc,priority:c.priority,manifesto:c.manifesto,withdrawn:!!c.withdrawnAt,eligible:a.status==='active'&&citizenship===stateId&&!c.withdrawnAt,votes:votes.filter(v=>v.v.candidateId===a.id).length})),votes:votes.map(v=>({name:v.a.name,isNpc:v.a.isNpc,candidateName:candidates.find(c=>c.a.id===v.v.candidateId)!.a.name}))});
    }
    const councils=await tx.select({id:localCouncils.id,settlementId:settlements.id,settlementName:settlements.name,balance:ledgerAccounts.balance,capacity:productionSites.capacity}).from(localCouncils).innerJoin(settlements,eq(settlements.id,localCouncils.settlementId)).innerJoin(stateTerritories,and(eq(stateTerritories.provinceId,settlements.provinceId),eq(stateTerritories.stateId,stateId),eq(stateTerritories.relation,'sovereignty'),isNull(stateTerritories.validUntil))).innerJoin(ledgerAccounts,eq(ledgerAccounts.councilId,localCouncils.id)).innerJoin(productionSites,eq(productionSites.settlementId,settlements.id)).orderBy(asc(settlements.name));
    const history=await tx.select({id:stateCashMovements.id,kind:stateCashMovements.kind,amount:stateCashMovements.amount,actorName:characters.name,settlementName:settlements.name,createdAt:stateCashMovements.createdAt}).from(stateCashMovements).innerJoin(characters,eq(characters.id,stateCashMovements.actorId)).leftJoin(localCouncils,eq(localCouncils.id,stateCashMovements.councilId)).leftJoin(settlements,eq(settlements.id,localCouncils.settlementId)).where(eq(stateCashMovements.stateId,stateId)).orderBy(desc(stateCashMovements.createdAt),desc(stateCashMovements.id)).limit(20);
    return {stateId,stateName:s.name,government:s.government,serverNow:now.toISOString(),speed:world.speed,isCitizen,canStart:isCitizen&&!representative&&!rows.some(e=>['nominating','voting'].includes(e.status)),canContribute:isCitizen&&!moving,canManage:isCitizen&&!moving&&representative?.characterId===actor?.id,unavailableReason:!isCitizen?'Bu devlette vatandaşlığın yok. İkamet ve vatandaşlık ayrı haklardır.':null,balance:treasury.balance.toString(),citizenCount:citizens.length,representative,elections,councils:councils.map(c=>({...c,balance:c.balance.toString()})),cashHistory:history.map(h=>({...h,amount:h.amount.toString(),createdAt:h.createdAt.toISOString()}))};
  },{isolationLevel:'repeatable read',accessMode:'read only'});
}
