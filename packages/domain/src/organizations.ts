import {provisionCompany} from './enterprise-context';
import {randomUUID} from 'node:crypto';
import {and,asc,desc,eq,gt,ilike,inArray,sql} from 'drizzle-orm';
import {characters,ledgerAccounts,organizationActions,organizationInvitations,organizationMemberships,organizations,type Database,type Transaction} from '@aether/db';
import {WORLD_ID} from '@aether/shared';
import {organizationCreateInput,organizationInviteInput,organizationMoneyInput,organizationPaymentInput,organizationRoleInput,type OrganizationDto,type OrganizationsDto,type OrganizationSummary} from '@aether/shared/organizations';
import {DomainError} from './core';
import {economicCommand,lockCharacters,postMoney,privateEvent,wallet,type Character} from './economy';
type Org=typeof organizations.$inferSelect;
type Action=typeof organizationActions.$inferInsert.type;
const activeMembership=(orgId:string,characterId:string)=>and(eq(organizationMemberships.organizationId,orgId),eq(organizationMemberships.characterId,characterId),eq(organizationMemberships.status,'active'));
async function actorFor(tx:Transaction,playerId:string){const [actor]=await tx.select().from(characters).where(and(eq(characters.playerId,playerId),eq(characters.worldId,WORLD_ID),eq(characters.status,'active')));if(!actor)throw new DomainError('ACTIVE_CHARACTER_REQUIRED','Aktif bir karakter gerekiyor.',403);return actor;}
async function lockOrg(tx:Transaction,id:string){const [o]=await tx.select().from(organizations).where(and(eq(organizations.id,id),eq(organizations.worldId,WORLD_ID))).for('update');if(!o)throw new DomainError('ORGANIZATION_NOT_FOUND','Kuruluş bulunamadı.',404);if(o.status!=='active')throw new DomainError('ORGANIZATION_CLOSED','Kuruluş kapanmış.',409);return o;}
async function memberFor(tx:Transaction,o:Org,actor:Character,ownerOnly=false){const [m]=await tx.select().from(organizationMemberships).where(activeMembership(o.id,actor.id));if(!m||(ownerOnly&&m.role!=='owner'))throw new DomainError('FORBIDDEN',ownerOnly?'Bu işlem kuruluş sahibine ait.':'Bu kuruluşun üyesi değilsin.',403);return m;}
async function audit(tx:Transaction,o:Org,actor:Character,type:Action,subjectId:string|null=null,amount:bigint|null=null,transactionId:string|null=null,id=randomUUID()){
  await tx.execute(sql`INSERT INTO organization_actions(id,organization_id,actor_id,subject_id,type,amount,transaction_id) VALUES(${id},${o.id},${actor.id},${subjectId},${type},${amount},${transactionId})`);
  await privateEvent(tx,actor,`organization.${type}`,`${o.name}: kuruluş işlemi kaydedildi.`,id);return id;
}
async function summaries(tx:Transaction,rows:Org[]):Promise<OrganizationSummary[]>{
  if(!rows.length)return [];const ids=rows.map(o=>o.id),owners=await tx.select({id:characters.id,name:characters.name}).from(characters).where(inArray(characters.id,rows.map(o=>o.ownerId)));
  const counts=await tx.select({id:organizationMemberships.organizationId,count:sql<number>`count(*)::integer`}).from(organizationMemberships).where(and(inArray(organizationMemberships.organizationId,ids),eq(organizationMemberships.status,'active'))).groupBy(organizationMemberships.organizationId);
  return rows.map(o=>({id:o.id,name:o.name,kind:o.kind,settlementId:o.settlementId,ownerId:o.ownerId,ownerName:owners.find(c=>c.id===o.ownerId)!.name,status:o.status,memberCount:counts.find(c=>c.id===o.id)?.count??0}));
}
export async function getOrganizations(db:Database,playerId:string,query=''):Promise<OrganizationsDto>{
  return db.transaction(async tx=>{
    const actor=await actorFor(tx,playerId),memberships=await tx.select().from(organizationMemberships).where(and(eq(organizationMemberships.characterId,actor.id),eq(organizationMemberships.status,'active')));
    const rows=await tx.select().from(organizations).where(and(eq(organizations.worldId,WORLD_ID),eq(organizations.status,'active'),query?ilike(organizations.name,`%${query.slice(0,60)}%`):undefined)).orderBy(asc(organizations.name),asc(organizations.id)).limit(50);
    const own=memberships.length?await tx.select().from(organizations).where(inArray(organizations.id,memberships.map(m=>m.organizationId))).orderBy(asc(organizations.name)):[];
    const invitations=await tx.select({id:organizationInvitations.id,organizationId:organizations.id,organizationName:organizations.name,expiresAt:organizationInvitations.expiresAt}).from(organizationInvitations).innerJoin(organizations,eq(organizations.id,organizationInvitations.organizationId)).where(and(eq(organizationInvitations.characterId,actor.id),eq(organizationInvitations.status,'pending'),eq(organizations.status,'active'),gt(organizationInvitations.expiresAt,new Date()))).orderBy(desc(organizationInvitations.createdAt)).limit(50);
    return {characterId:actor.id,directory:await summaries(tx,rows),mine:(await summaries(tx,own)).map(o=>({...o,role:memberships.find(m=>m.organizationId===o.id)!.role})),invitations:invitations.map(i=>({...i,expiresAt:i.expiresAt.toISOString()}))};
  },{isolationLevel:'repeatable read',accessMode:'read only'});
}
export async function getOrganization(db:Database,playerId:string,id:string):Promise<OrganizationDto>{
  return db.transaction(async tx=>{
    const actor=await actorFor(tx,playerId),[o]=await tx.select().from(organizations).where(and(eq(organizations.id,id),eq(organizations.worldId,WORLD_ID)));if(!o)throw new DomainError('ORGANIZATION_NOT_FOUND','Kuruluş bulunamadı.',404);
    const [membership]=await tx.select().from(organizationMemberships).where(and(eq(organizationMemberships.organizationId,id),eq(organizationMemberships.characterId,actor.id),o.status==='active'?eq(organizationMemberships.status,'active'):undefined)).orderBy(desc(organizationMemberships.joinedAt)).limit(1);if(!membership)throw new DomainError('FORBIDDEN','Ortak kasa ve üyelik bilgileri üyelere özeldir.',403);
    const [account]=await tx.select().from(ledgerAccounts).where(eq(ledgerAccounts.organizationId,id));
    const members=await tx.select({id:organizationMemberships.id,characterId:characters.id,name:characters.name,role:organizationMemberships.role}).from(organizationMemberships).innerJoin(characters,eq(characters.id,organizationMemberships.characterId)).where(and(eq(organizationMemberships.organizationId,id),eq(organizationMemberships.status,'active'))).orderBy(asc(organizationMemberships.joinedAt));
    const invitations=membership.role==='owner'?await tx.select({id:organizationInvitations.id,characterId:characters.id,name:characters.name,expiresAt:organizationInvitations.expiresAt}).from(organizationInvitations).innerJoin(characters,eq(characters.id,organizationInvitations.characterId)).where(and(eq(organizationInvitations.organizationId,id),eq(organizationInvitations.status,'pending'),gt(organizationInvitations.expiresAt,new Date()))).orderBy(desc(organizationInvitations.createdAt)).limit(50):[];
    const rows=await tx.select().from(organizationActions).where(eq(organizationActions.organizationId,id)).orderBy(desc(organizationActions.createdAt),desc(organizationActions.id)).limit(50),peopleIds=[...new Set(rows.flatMap(r=>[r.actorId,...(r.subjectId?[r.subjectId]:[])]))];
    const people=peopleIds.length?await tx.select({id:characters.id,name:characters.name}).from(characters).where(inArray(characters.id,peopleIds)):[],name=(id:string)=>people.find(c=>c.id===id)?.name??'Karakter';
    return {...(await summaries(tx,[o]))[0],myRole:membership.role,balance:account.balance.toString(),members,invitations:invitations.map(i=>({...i,expiresAt:i.expiresAt.toISOString()})),history:rows.map(r=>({id:r.id,type:r.type,actorName:name(r.actorId),subjectName:r.subjectId?name(r.subjectId):null,amount:r.amount?.toString()??null,createdAt:r.createdAt.toISOString()}))};
  },{isolationLevel:'repeatable read',accessMode:'read only'});
}
export async function createOrganization(db:Database,playerId:string,raw:unknown,key:string){
  const input=organizationCreateInput.parse(raw);
  return economicCommand(db,playerId,key,'organization.create',input,async(tx,actor)=>{
    await lockCharacters(tx,[actor.id],{actor});
    const existing=await tx.select({id:organizations.id}).from(organizations).where(and(eq(organizations.ownerId,actor.id),eq(organizations.status,'active')));if(existing.length>=3)throw new DomainError('ORGANIZATION_LIMIT','En fazla üç aktif kuruluşun sahibi olabilirsin.',409);
    await membershipCapacity(tx,actor.id);
    const id=randomUUID(),nameKey=input.name.normalize('NFKC').toLocaleLowerCase('tr-TR').replace(/ +/g,' ');
    await tx.execute(sql`INSERT INTO organizations(id,world_id,settlement_id,name,name_key,kind,owner_id) VALUES(${id},${actor.worldId},${actor.settlementId},${input.name},${nameKey},${input.kind},${actor.id})`);
    const [o]=await tx.select().from(organizations).where(eq(organizations.id,id));
    await tx.execute(sql`INSERT INTO ledger_accounts(world_id,organization_id,kind) VALUES(${actor.worldId},${o.id},'organization')`);
    if(o.kind==='company')await provisionCompany(tx,o.id,o.settlementId);
    await audit(tx,o,actor,'created',actor.id);await tx.execute(sql`INSERT INTO organization_memberships(organization_id,character_id,role) VALUES(${o.id},${actor.id},'owner')`);return {characterId:actor.id,organizationId:o.id};
  });
}
async function membershipCapacity(tx:Transaction,characterId:string){const rows=await tx.select({id:organizationMemberships.id}).from(organizationMemberships).where(and(eq(organizationMemberships.characterId,characterId),eq(organizationMemberships.status,'active')));if(rows.length>=20)throw new DomainError('MEMBERSHIP_LIMIT','En fazla 20 aktif kuruluş üyeliğin olabilir.',409);}
export async function inviteOrganization(db:Database,playerId:string,id:string,raw:unknown,key:string){
  const input=organizationInviteInput.parse(raw);
  return economicCommand(db,playerId,key,'organization.invite',{id,...input},async(tx,actor)=>{
    const people=await lockCharacters(tx,[actor.id,input.characterId],{actor}),o=await lockOrg(tx,id);await memberFor(tx,o,actor,true);
    const target=people.find(c=>c.id===input.characterId)!;if(target.isNpc)throw new DomainError('NPC_INVITATION_UNSUPPORTED','Bu aşamada yalnız oyuncu karakterleri davet edilebilir.',409);
    if((await tx.select().from(organizationMemberships).where(activeMembership(id,target.id))).length)throw new DomainError('ALREADY_MEMBER','Karakter zaten üye.',409);
    const now=new Date();await tx.update(organizationInvitations).set({status:'expired'}).where(and(eq(organizationInvitations.organizationId,id),eq(organizationInvitations.status,'pending'),sql`${organizationInvitations.expiresAt}<=${now.toISOString()}`));
    const pending=await tx.select().from(organizationInvitations).where(and(eq(organizationInvitations.organizationId,id),eq(organizationInvitations.status,'pending')));if(pending.length>=50)throw new DomainError('INVITATION_LIMIT','En fazla 50 açık davet olabilir.',409);
    if(pending.some(i=>i.characterId===target.id))throw new DomainError('INVITATION_EXISTS','Bu karakterin bekleyen daveti var.',409);
    const invitationId=randomUUID();await tx.execute(sql`INSERT INTO organization_invitations(id,organization_id,character_id,invited_by,expires_at) VALUES(${invitationId},${id},${target.id},${actor.id},${new Date(now.getTime()+7*86400000).toISOString()})`);await audit(tx,o,actor,'invited',target.id);return {characterId:actor.id,organizationId:id,invitationId};
  });
}
export async function respondOrganizationInvitation(db:Database,playerId:string,invitationId:string,action:'accept'|'decline'|'revoke',key:string,now=new Date()){
  return economicCommand(db,playerId,key,`organization.invitation.${action}`,{invitationId},async(tx,actor)=>{
    await lockCharacters(tx,[actor.id],{actor});const [snapshot]=await tx.select().from(organizationInvitations).where(eq(organizationInvitations.id,invitationId));if(!snapshot)throw new DomainError('INVITATION_NOT_FOUND','Davet bulunamadı.',404);
    const o=await lockOrg(tx,snapshot.organizationId);if(action==='revoke')await memberFor(tx,o,actor,true);else if(snapshot.characterId!==actor.id)throw new DomainError('FORBIDDEN','Bu davet sana ait değil.',403);
    const [invitation]=await tx.select().from(organizationInvitations).where(eq(organizationInvitations.id,invitationId)).for('update');if(invitation.status!=='pending'||invitation.expiresAt<=now)throw new DomainError('INVITATION_CLOSED','Davet sonuçlanmış veya süresi dolmuş.',409);
    if(action==='accept'){
      await membershipCapacity(tx,actor.id);const members=await tx.select({id:organizationMemberships.id}).from(organizationMemberships).where(and(eq(organizationMemberships.organizationId,o.id),eq(organizationMemberships.status,'active')));if(members.length>=50)throw new DomainError('MEMBERSHIP_LIMIT','Kuruluşun üye sınırı 50.',409);
      if((await tx.select().from(organizationMemberships).where(activeMembership(o.id,actor.id))).length)throw new DomainError('ALREADY_MEMBER','Zaten üyesin.',409);
    }
    await audit(tx,o,actor,action==='accept'?'accepted':action==='decline'?'declined':'revoked',invitation.characterId);
    await tx.update(organizationInvitations).set({status:action==='accept'?'accepted':action==='decline'?'declined':'revoked'}).where(eq(organizationInvitations.id,invitationId));
    if(action==='accept')await tx.execute(sql`INSERT INTO organization_memberships(organization_id,character_id,role) VALUES(${o.id},${actor.id},'member')`);
    return {characterId:actor.id,organizationId:o.id,invitationId};
  });
}
export async function changeOrganizationMember(db:Database,playerId:string,id:string,targetId:string,action:'role'|'remove'|'transfer'|'leave',raw:unknown,key:string){
  const input=action==='role'?organizationRoleInput.parse(raw):null;
  return economicCommand(db,playerId,key,`organization.member.${action}`,{id,targetId,...input},async(tx,actor)=>{
    await lockCharacters(tx,[actor.id,targetId],{actor});const o=await lockOrg(tx,id);await memberFor(tx,o,actor,action!=='leave');
    if(action==='leave'&&actor.id!==targetId)throw new DomainError('FORBIDDEN','Yalnız kendi üyeliğinden ayrılabilirsin.',403);
    const [target]=await tx.select().from(organizationMemberships).where(activeMembership(id,targetId));if(!target)throw new DomainError('MEMBER_NOT_FOUND','Aktif üye bulunamadı.',404);
    if(target.role==='owner')throw new DomainError('OWNER_TRANSFER_REQUIRED','Önce sahipliği başka üyeye devret veya boş kasalı kuruluşu kapat.',409);
    if(action==='transfer'){
      await audit(tx,o,actor,'transferred',targetId);await audit(tx,o,actor,'role',actor.id);
      await tx.update(organizationMemberships).set({role:'member'}).where(activeMembership(id,actor.id));await tx.update(organizationMemberships).set({role:'owner'}).where(eq(organizationMemberships.id,target.id));await tx.update(organizations).set({ownerId:targetId}).where(eq(organizations.id,id));
    }else{
      await audit(tx,o,actor,action==='role'?'role':action==='leave'?'left':'removed',targetId);
      await tx.update(organizationMemberships).set(action==='role'?{role:input!.role}:{status:action==='leave'?'left':'removed',endedAt:new Date()}).where(eq(organizationMemberships.id,target.id));
    }
    return {characterId:actor.id,organizationId:id};
  });
}
export async function organizationMoney(db:Database,playerId:string,id:string,action:'deposit'|'payment',raw:unknown,key:string){
  const input:{amount:string;recipientId?:string}=action==='deposit'?organizationMoneyInput.parse(raw):organizationPaymentInput.parse(raw);
  return economicCommand(db,playerId,key,`organization.${action}`,{id,...input},async(tx,actor)=>{
    const recipientId=input.recipientId??actor.id;await lockCharacters(tx,[actor.id,recipientId],{actor});const o=await lockOrg(tx,id),member=await memberFor(tx,o,actor);
    if(action==='payment'&&member.role==='member')throw new DomainError('FORBIDDEN','Kasadan ödeme için sahip veya yönetici olmalısın.',403);
    if(!(await tx.select().from(organizationMemberships).where(activeMembership(id,recipientId))).length)throw new DomainError('MEMBER_NOT_FOUND','Ödeme yalnız aktif kuruluş üyesine yapılabilir.',404);
    const [treasury]=await tx.select().from(ledgerAccounts).where(eq(ledgerAccounts.organizationId,id)),personal=await wallet(tx,recipientId),auditId=randomUUID(),amount=BigInt(input.amount);
    const posting=await postMoney(tx,action==='deposit'?personal.id:treasury.id,action==='deposit'?treasury.id:personal.id,amount,actor.id,'organization',`organization:${auditId}`,{organizationId:id});
    await audit(tx,o,actor,action,recipientId,amount,posting.id,auditId);return {characterId:actor.id,organizationId:id,transactionId:posting.id};
  });
}
export async function closeOrganization(db:Database,playerId:string,id:string,key:string){
  return economicCommand(db,playerId,key,'organization.close',{id},async(tx,actor)=>{
    await lockCharacters(tx,[actor.id],{actor});const o=await lockOrg(tx,id);await memberFor(tx,o,actor,true);const [treasury]=await tx.select().from(ledgerAccounts).where(eq(ledgerAccounts.organizationId,id));if(treasury.balance!==0n)throw new DomainError('TREASURY_NOT_EMPTY','Kapatmadan önce ortak kasadaki parayı üyelere öde.',409);
    if((await tx.execute(sql`SELECT 1 FROM inventories WHERE organization_id=${id} AND (quantity<>0 OR reserved<>0 OR incoming<>0) UNION ALL SELECT 1 FROM production_jobs WHERE organization_id=${id} AND status='running' UNION ALL SELECT 1 FROM market_orders WHERE seller_organization_id=${id} AND status='open' UNION ALL SELECT 1 FROM construction_projects WHERE organization_id=${id} AND status='running' LIMIT 1`)).rows.length)throw new DomainError('COMPANY_ASSETS_REMAIN','Şirket deposunu ve devam eden işleri kapatmadan kuruluşu kapatamazsın.',409);
    const members=await tx.select().from(organizationMemberships).where(and(eq(organizationMemberships.organizationId,id),eq(organizationMemberships.status,'active')));
    for(const m of members){await audit(tx,o,actor,'closed',m.characterId);await tx.update(organizationMemberships).set({status:'left',endedAt:new Date()}).where(eq(organizationMemberships.id,m.id));}
    await tx.update(organizationInvitations).set({status:'revoked'}).where(and(eq(organizationInvitations.organizationId,id),eq(organizationInvitations.status,'pending')));await tx.update(organizations).set({status:'closed'}).where(eq(organizations.id,id));return {characterId:actor.id,organizationId:id};
  });
}
export async function prepareOrganizationRetirement(tx:Transaction,actor:Character){
  const owned=await tx.select({id:organizations.id}).from(organizations).where(and(eq(organizations.ownerId,actor.id),eq(organizations.status,'active')));if(owned.length)throw new DomainError('OWNER_TRANSFER_REQUIRED','Emeklilikten önce kuruluşlarının sahipliğini devret veya boş kasalı kuruluşları kapat.',409);
  const memberships=await tx.select().from(organizationMemberships).where(and(eq(organizationMemberships.characterId,actor.id),eq(organizationMemberships.status,'active'))).orderBy(asc(organizationMemberships.organizationId));
  for(const m of memberships){const o=await lockOrg(tx,m.organizationId);await audit(tx,o,actor,'left',actor.id);await tx.update(organizationMemberships).set({status:'left',endedAt:new Date()}).where(eq(organizationMemberships.id,m.id));}
  await tx.update(organizationInvitations).set({status:'declined'}).where(and(eq(organizationInvitations.characterId,actor.id),eq(organizationInvitations.status,'pending')));
}
