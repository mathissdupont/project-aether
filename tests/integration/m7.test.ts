import {dropDisposableDatabase} from '../helpers/disposable-database';
import 'dotenv/config';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import {and,eq} from 'drizzle-orm';
import {migrate} from 'drizzle-orm/node-postgres/migrator';
import {characters,connectDatabase,ledgerAccounts,organizationActions,organizationInvitations,organizationMemberships,organizations,playerProfiles,productionJobs,productionSites} from '@aether/db';
import {createCharacter,retireCharacter} from '@aether/domain';
import {postMoney,wallet} from '@aether/domain/economy';
import {completeDueProduction,startProduction} from '@aether/domain/production';
import {changeOrganizationMember,closeOrganization,createOrganization,getOrganization,getOrganizations,inviteOrganization,organizationMoney,respondOrganizationInvitation} from '@aether/domain/organizations';
import {getTravel,startTravel,cancelTravel} from '@aether/domain/travel';
import {deliverWork,getWork} from '@aether/domain/work';
import {reconcileEconomy} from '../../packages/domain/src/reconcile';
import {getEconomy} from '../../services/api/src/economy-queries';
import {ITEM_CATALOG} from '@aether/shared/economy';
import {seedWorld} from '../../db/seeds/seed';
import {seedSettlements} from '../../db/seeds/content';
import {createApp} from '../../services/api/src/app';
import {readConfig} from '../../services/api/src/config';
import {issueSession} from '../../services/api/src/auth';
const ownerUrl=new URL(process.env.DATABASE_URL_UNPOOLED!);if(!['localhost','127.0.0.1'].includes(ownerUrl.hostname))throw new Error('Organization tests require disposable local PostgreSQL');
const dbName=`aether_test_${randomUUID().replaceAll('-','')}`,admin=connectDatabase(ownerUrl.toString());ownerUrl.pathname=`/${dbName}`;
const owner=connectDatabase(ownerUrl.toString()),runtimeUrl=new URL(process.env.DATABASE_URL!);runtimeUrl.pathname=`/${dbName}`;
const runtime=connectDatabase(runtimeUrl.toString()),config=readConfig({...process.env,NODE_ENV:'test',AUTH_MODE:'local',DATABASE_URL:runtimeUrl.toString()}),app=createApp(runtime.db,config);
let location=0;
type Actor={id:string;playerId:string;cookie:string;csrf:string};
async function actor():Promise<Actor>{const [p]=await owner.db.insert(playerProfiles).values({authSubject:`test:${randomUUID()}`,name:'Kuruluş Testi'}).returning();const created=await createCharacter(runtime.db,p.id,{name:'Ortak Derya',settlementId:seedSettlements[location++%36].id,startPath:'stateless'},randomUUID()),s=await issueSession(runtime.db,p.id);return {id:created.characterId,playerId:p.id,cookie:`aether_session=${s.token}`,csrf:s.csrfToken};}
const post=(path:string,a:Actor,body:unknown={},key=randomUUID(),headers:Record<string,string>={})=>app.request(`/api/v1${path}`,{method:'POST',headers:{Origin:config.WEB_ORIGIN,Cookie:a.cookie,'X-CSRF-Token':a.csrf,'Content-Type':'application/json','Idempotency-Key':key,...headers},body:JSON.stringify(body)});
const detail=(a:Actor,id:string)=>getOrganization(runtime.db,a.playerId,id);
async function create(a:Actor){return (await createOrganization(runtime.db,a.playerId,{name:`Koru ${randomUUID()}`,kind:'company'},randomUUID())).organizationId!;}
async function join(a:Actor,b:Actor,id:string){const i=await inviteOrganization(runtime.db,a.playerId,id,{characterId:b.id},randomUUID());await respondOrganizationInvitation(runtime.db,b.playerId,i.invitationId!,'accept',randomUUID());return i.invitationId!;}
async function fund(a:Actor,units='3'){
  const work=await getWork(runtime.db,a.playerId),order=work.orders[0],[site]=await owner.db.select().from(productionSites).where(eq(productionSites.settlementId,work.settlementId));
  const result=await startProduction(runtime.db,a.playerId,{siteId:site.id,recipeId:`gather-${ITEM_CATALOG.find(i=>i.id===order.itemId)!.code}`,batches:units},randomUUID()),[job]=await owner.db.select().from(productionJobs).where(eq(productionJobs.id,result.jobId!));await completeDueProduction(runtime.db,job.id,job.dueAt);await deliverWork(runtime.db,a.playerId,order.id,{quantity:units},randomUUID());
}
beforeAll(async()=>{await admin.pool.query(`CREATE DATABASE "${dbName}"`);await migrate(owner.db,{migrationsFolder:'./db/migrations'});await owner.pool.query(readFileSync(new URL('../../db/runtime-grants.sql',import.meta.url),'utf8'));await seedWorld(owner.db);});
afterAll(async()=>{await runtime.pool.end();await owner.pool.end();if(!/^aether_test_[a-f0-9]{32}$/.test(dbName))throw new Error('Unsafe cleanup target');await dropDisposableDatabase(admin.pool,dbName);await admin.pool.end();});
describe('organizations, roles and real shared money',()=>{
  it('creates an empty treasury with one owner, local HQ and no money issuance',async()=>{
    const a=await actor(),before=(await owner.pool.query("SELECT count(*)::int n FROM ledger_transactions WHERE kind='issuance'")).rows[0].n,id=await create(a),o=await detail(a,id);
    expect(o).toMatchObject({balance:'0',ownerId:a.id,myRole:'owner',memberCount:1});expect(o.members[0]).toMatchObject({characterId:a.id,role:'owner'});expect((await getEconomy(runtime.db,a.playerId)).balance).toBe('0');
    expect((await owner.pool.query("SELECT count(*)::int n FROM ledger_transactions WHERE kind='issuance'")).rows[0].n).toBe(before);
  });
  it('requires consent, protects private treasury and accepts an invitation only once',async()=>{
    const a=await actor(),b=await actor(),c=await actor(),id=await create(a),invite=await inviteOrganization(runtime.db,a.playerId,id,{characterId:b.id},randomUUID());
    await expect(detail(b,id)).rejects.toMatchObject({status:403});expect((await getOrganizations(runtime.db,b.playerId)).invitations[0].id).toBe(invite.invitationId);
    expect((await post(`/organization-invitations/${invite.invitationId}/accept`,c)).status).toBe(403);const key=randomUUID(),responses=await Promise.all(Array.from({length:3},()=>post(`/organization-invitations/${invite.invitationId}/accept`,b,{},key)));expect(responses.every(r=>r.status===200)).toBe(true);
    expect((await detail(b,id)).myRole).toBe('member');expect((await detail(a,id)).members).toHaveLength(2);expect((await post(`/organization-invitations/${invite.invitationId}/accept`,b)).status).toBe(409);
  });
  it('moves earned personal money into a shared treasury and pays a member without minting',async()=>{
    const a=await actor(),b=await actor(),id=await create(a);await join(a,b,id);await fund(a);const personal=await getEconomy(runtime.db,a.playerId);
    await organizationMoney(runtime.db,a.playerId,id,'deposit',{amount:'10'},randomUUID());expect((await detail(a,id)).balance).toBe('10');expect((await getEconomy(runtime.db,a.playerId)).balance).toBe((BigInt(personal.balance)-10n).toString());
    await organizationMoney(runtime.db,a.playerId,id,'payment',{recipientId:b.id,amount:'4'},randomUUID());expect((await detail(a,id)).balance).toBe('6');expect((await getEconomy(runtime.db,b.playerId)).balance).toBe('4');expect((await getEconomy(runtime.db,b.playerId)).history[0].counterparty).toContain('ortak kasa');
  });
  it('denies member spending and management, allows steward payments, then revokes authority immediately',async()=>{
    const a=await actor(),b=await actor(),c=await actor(),id=await create(a);await join(a,b,id);await fund(a);await organizationMoney(runtime.db,a.playerId,id,'deposit',{amount:'10'},randomUUID());
    expect((await post(`/organizations/${id}/payment`,b,{recipientId:b.id,amount:'1'})).status).toBe(403);expect((await post(`/organizations/${id}/invitations`,b,{characterId:c.id})).status).toBe(403);
    await changeOrganizationMember(runtime.db,a.playerId,id,b.id,'role',{role:'steward'},randomUUID());expect((await post(`/organizations/${id}/payment`,b,{recipientId:a.id,amount:'2'})).status).toBe(200);
    await changeOrganizationMember(runtime.db,a.playerId,id,b.id,'role',{role:'member'},randomUUID());expect((await post(`/organizations/${id}/payment`,b,{recipientId:b.id,amount:'1'})).status).toBe(403);
  });
  it('transfers ownership atomically without transferring personal wealth or renewing access',async()=>{
    const a=await actor(),b=await actor(),id=await create(a);await join(a,b,id);await changeOrganizationMember(runtime.db,a.playerId,id,b.id,'transfer',{},randomUUID());
    expect(await detail(b,id)).toMatchObject({ownerId:b.id,myRole:'owner'});expect((await detail(a,id)).myRole).toBe('member');expect((await post(`/organizations/${id}/close`,a)).status).toBe(403);
    expect((await post(`/organizations/${id}/members/${a.id}/role`,b,{role:'owner'})).status).toBe(400);expect((await post(`/organizations/${id}/members/${b.id}/leave`,b)).status).toBe(409);
  });
  it('keeps final-unit payments single under concurrent spenders and retries a receipt only once',async()=>{
    const a=await actor(),b=await actor(),id=await create(a);await join(a,b,id);await changeOrganizationMember(runtime.db,a.playerId,id,b.id,'role',{role:'steward'},randomUUID());await fund(a,'1');await organizationMoney(runtime.db,a.playerId,id,'deposit',{amount:'5'},randomUUID());
    const results=await Promise.all([post(`/organizations/${id}/payment`,a,{recipientId:a.id,amount:'5'}),post(`/organizations/${id}/payment`,b,{recipientId:b.id,amount:'5'})]);expect(results.map(r=>r.status).sort()).toEqual([200,409]);expect((await detail(a,id)).balance).toBe('0');
    const key=randomUUID();await fund(b,'1');const response=await Promise.all(Array.from({length:4},()=>post(`/organizations/${id}/deposit`,b,{amount:'3'},key)));expect(response.every(r=>r.status===200)).toBe(true);expect((await detail(b,id)).balance).toBe('3');expect((await post(`/organizations/${id}/deposit`,b,{amount:'2'},key)).status).toBe(409);
  });
  it('leaving/removal closes private access, and a new invitation can create a new membership history',async()=>{
    const a=await actor(),b=await actor(),id=await create(a);await join(a,b,id);await changeOrganizationMember(runtime.db,b.playerId,id,b.id,'leave',{},randomUUID());await expect(detail(b,id)).rejects.toMatchObject({status:403});await join(a,b,id);await changeOrganizationMember(runtime.db,a.playerId,id,b.id,'remove',{},randomUUID());await expect(detail(b,id)).rejects.toMatchObject({status:403});
    expect(await owner.db.select().from(organizationMemberships).where(and(eq(organizationMemberships.organizationId,id),eq(organizationMemberships.characterId,b.id)))).toHaveLength(2);
  });
  it('declines, revokes and expires invitations without granting memberships',async()=>{
    const a=await actor(),b=await actor(),id=await create(a);let invite=await inviteOrganization(runtime.db,a.playerId,id,{characterId:b.id},randomUUID());await respondOrganizationInvitation(runtime.db,b.playerId,invite.invitationId!,'decline',randomUUID());
    invite=await inviteOrganization(runtime.db,a.playerId,id,{characterId:b.id},randomUUID());await respondOrganizationInvitation(runtime.db,a.playerId,invite.invitationId!,'revoke',randomUUID());
    invite=await inviteOrganization(runtime.db,a.playerId,id,{characterId:b.id},randomUUID());const [i]=await owner.db.select().from(organizationInvitations).where(eq(organizationInvitations.id,invite.invitationId!));await expect(respondOrganizationInvitation(runtime.db,b.playerId,i.id,'accept',randomUUID(),i.expiresAt)).rejects.toMatchObject({code:'INVITATION_CLOSED'});expect((await detail(a,id)).members).toHaveLength(1);
  });
  it('blocks owner retirement, leaves ordinary memberships on retirement and does not give them to a successor',async()=>{
    const a=await actor(),b=await actor(),id=await create(a);await join(a,b,id);await expect(retireCharacter(runtime.db,a.playerId,a.id,randomUUID())).rejects.toMatchObject({code:'OWNER_TRANSFER_REQUIRED'});
    await retireCharacter(runtime.db,b.playerId,b.id,randomUUID());expect((await detail(a,id)).members).toHaveLength(1);const next=await createCharacter(runtime.db,b.playerId,{name:'Yeni Ortak',settlementId:seedSettlements[0].id,startPath:'stateless'},randomUUID());expect(next.characterId).not.toBe(b.id);expect((await getOrganizations(runtime.db,b.playerId)).mine).toEqual([]);
  });
  it('expires older invitations to other characters before applying the pending invitation limit',async()=>{
    const a=await actor(),b=await actor(),c=await actor(),id=await create(a),oldId=randomUUID();
    await owner.db.insert(organizationInvitations).values({id:oldId,organizationId:id,characterId:b.id,invitedBy:a.id,createdAt:new Date(Date.now()-14*86400000),expiresAt:new Date(Date.now()-7*86400000)});
    await inviteOrganization(runtime.db,a.playerId,id,{characterId:c.id},randomUUID());expect((await owner.db.select().from(organizationInvitations).where(eq(organizationInvitations.id,oldId)))[0].status).toBe('expired');
  });
  it('only closes an empty treasury, revoking memberships/invitations and preserving history',async()=>{
    const a=await actor(),b=await actor(),id=await create(a);await fund(a,'1');await organizationMoney(runtime.db,a.playerId,id,'deposit',{amount:'5'},randomUUID());await inviteOrganization(runtime.db,a.playerId,id,{characterId:b.id},randomUUID());
    expect((await post(`/organizations/${id}/close`,a)).status).toBe(409);await organizationMoney(runtime.db,a.playerId,id,'payment',{recipientId:a.id,amount:'5'},randomUUID());await closeOrganization(runtime.db,a.playerId,id,randomUUID());expect(await detail(a,id)).toMatchObject({status:'closed',balance:'0',members:[],invitations:[]});expect((await getOrganizations(runtime.db,b.playerId)).invitations).toEqual([]);await retireCharacter(runtime.db,a.playerId,a.id,randomUUID());
  });
  it('validates authority, strict input, name uniqueness, recipient membership, auth and CSRF',async()=>{
    const a=await actor(),b=await actor(),id=await create(a);expect((await app.request('/api/v1/organizations')).status).toBe(401);expect((await post('/organizations',a,{name:'Koru',kind:'company'},randomUUID(),{'X-CSRF-Token':''})).status).toBe(403);
    for(const body of [{name:'Koru',kind:'company',ownerId:b.id},{name:'<script>',kind:'company'},{name:'ab',kind:'company'},{name:'Koru',kind:'government'}])expect((await post('/organizations',a,body)).status).toBe(400);
    const name=`Birlik ${randomUUID()}`;expect((await post('/organizations',a,{name,kind:'guild'})).status).toBe(201);expect((await post('/organizations',b,{name:name.toLocaleLowerCase('tr-TR'),kind:'association'})).status).toBe(409);
    for(const amount of ['0','-1','1.5','01','9223372036854775808',1])expect((await post(`/organizations/${id}/deposit`,a,{amount})).status).toBe(400);
    expect((await post(`/organizations/${id}/payment`,a,{recipientId:b.id,amount:'1'})).status).toBe(404);expect((await post(`/organizations/${id}/deposit`,b,{amount:'1'})).status).toBe(403);
  });
  it('keeps directory summaries public to other players without private balances, members or events',async()=>{
    const a=await actor(),b=await actor(),id=await create(a),name=(await detail(a,id)).name,data=await getOrganizations(runtime.db,b.playerId,name);expect(data.directory[0].id).toBe(id);expect(JSON.stringify(data.directory)).not.toContain('balance');expect(JSON.stringify(data.directory)).not.toContain('history');expect(data.mine).toEqual([]);
    expect((await app.request(`/api/v1/organizations/${id}?characterId=${a.id}`,{headers:{Cookie:b.cookie}})).status).toBe(403);expect(JSON.stringify(await(await app.request('/api/v1/events')).json())).not.toContain('organization.created');
  });
  it('blocks treasury commands during travel without altering membership or HQ',async()=>{
    const a=await actor(),id=await create(a),before=await detail(a,id),route=(await getTravel(runtime.db,a.playerId)).routes[0],trip=await startTravel(runtime.db,a.playerId,{routeId:route.id,cargo:[]},randomUUID());expect((await post(`/organizations/${id}/deposit`,a,{amount:'1'})).status).toBe(409);expect((await detail(a,id)).settlementId).toBe(before.settlementId);await cancelTravel(runtime.db,a.playerId,trip.journeyId!,randomUUID());
  });
});
describe('organization database and transaction integrity',()=>{
  it('rolls cash, history and receipt back together when the final event fails',async()=>{
    const a=await actor(),id=await create(a);await fund(a,'1');const before=(await getEconomy(runtime.db,a.playerId)).balance;await owner.pool.query(`ALTER TABLE domain_events ADD CONSTRAINT test_org_failure CHECK(actor_id<>'${a.id}'::uuid OR type<>'organization.deposit')`);
    try{await expect(organizationMoney(runtime.db,a.playerId,id,'deposit',{amount:'3'},randomUUID())).rejects.toThrow();}finally{await owner.pool.query('ALTER TABLE domain_events DROP CONSTRAINT test_org_failure');}expect((await detail(a,id)).balance).toBe('0');expect((await getEconomy(runtime.db,a.playerId)).balance).toBe(before);
  });
  it('rejects ordinary transfers from the treasury, unbacked payments, owner edits and raw retirement',async()=>{
    const a=await actor(),b=await actor(),id=await create(a);await fund(a,'1');await organizationMoney(runtime.db,a.playerId,id,'deposit',{amount:'5'},randomUUID());const [treasury]=await owner.db.select().from(ledgerAccounts).where(eq(ledgerAccounts.organizationId,id));
    for(const kind of ['transfer','organization'] as const)await expect(runtime.db.transaction(async tx=>{const own=await wallet(tx,a.id);await postMoney(tx,treasury.id,own.id,1n,a.id,kind,randomUUID());})).rejects.toThrow();
    await expect(runtime.db.update(organizations).set({ownerId:b.id}).where(eq(organizations.id,id))).rejects.toThrow();await expect(runtime.db.update(characters).set({status:'retired'}).where(eq(characters.id,a.id))).rejects.toThrow();expect((await detail(a,id)).balance).toBe('5');
  });
  it('preserves organization and membership audit and refuses physical downgrade once history exists',async()=>{
    const a=await actor(),id=await create(a);await expect(owner.db.delete(organizationActions).where(eq(organizationActions.organizationId,id))).rejects.toThrow();await expect(owner.db.delete(organizations).where(eq(organizations.id,id))).rejects.toThrow();
    await expect(owner.pool.query(readFileSync(new URL('../../db/rollback/m7_organizations.down.sql',import.meta.url),'utf8'))).rejects.toThrow();await owner.pool.query('ROLLBACK');expect(await reconcileEconomy(runtime.db)).toEqual({balanceMismatches:0,unbalancedPostings:0,inventoryMismatches:0,reservationMismatches:0});
  });
});
