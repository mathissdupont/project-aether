import {dropDisposableDatabase} from '../helpers/disposable-database';
import 'dotenv/config';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {afterAll,afterEach,beforeAll,describe,expect,it} from 'vitest';
import {and,eq,sql} from 'drizzle-orm';
import {migrate} from 'drizzle-orm/node-postgres/migrator';
import {characters,citizenships,connectDatabase,inventories,journeys,marketOrders,playerProfiles,productionJobs,productionSites,travelCargo,travelRoutes} from '@aether/db';
import {createCharacter,retireCharacter} from '@aether/domain';
import {closeCharacterOrders,createSellOrderAction} from '@aether/domain/economy';
import {cancelCharacterProduction,completeDueProduction,startProduction} from '@aether/domain/production';
import {cancelCharacterTravel,cancelTravel,completeDueTravel,getTravel,processDueTravel,startTravel} from '@aether/domain/travel';
import {deliverWork,getWork} from '@aether/domain/work';
import {reconcileEconomy} from '../../packages/domain/src/reconcile';
import {ITEM_CATALOG} from '@aether/shared/economy';
import {seedWorld} from '../../db/seeds/seed';
import {seedSettlements} from '../../db/seeds/content';
import {createApp} from '../../services/api/src/app';
import {getEconomy} from '../../services/api/src/economy-queries';
import {getProduction} from '../../services/api/src/production-queries';
import {readConfig} from '../../services/api/src/config';
import {issueSession} from '../../services/api/src/auth';
import {runWorldCycle} from '@aether/simulation';

const adminUrl=new URL(process.env.DATABASE_URL_UNPOOLED!);
if(!['localhost','127.0.0.1'].includes(adminUrl.hostname))throw new Error('Travel tests require disposable local PostgreSQL');
const dbName=`aether_test_${randomUUID().replaceAll('-','')}`,admin=connectDatabase(adminUrl.toString());adminUrl.pathname=`/${dbName}`;
const owner=connectDatabase(adminUrl.toString()),runtimeUrl=new URL(process.env.DATABASE_URL!);runtimeUrl.pathname=`/${dbName}`;
const runtime=connectDatabase(runtimeUrl.toString()),config=readConfig({...process.env,NODE_ENV:'test',AUTH_MODE:'local',DATABASE_URL:runtimeUrl.toString()}),app=createApp(runtime.db,config);
type Actor={id:string;playerId:string;cookie:string;csrf:string};
async function actor(index=0,startPath:'stateless'|'citizen'='stateless'):Promise<Actor>{
  const [p]=await owner.db.insert(playerProfiles).values({authSubject:`test:${randomUUID()}`,name:'Seyahat Testi'}).returning();
  const created=await createCharacter(runtime.db,p.id,{name:'Gezgin Derya',settlementId:seedSettlements[index].id,startPath},randomUUID()),s=await issueSession(runtime.db,p.id);
  return {id:created.characterId,playerId:p.id,cookie:`aether_session=${s.token}`,csrf:s.csrfToken};
}
const post=(path:string,a:Actor,body:unknown={},key=randomUUID(),headers:Record<string,string>={})=>app.request(`/api/v1${path}`,{method:'POST',headers:{Origin:config.WEB_ORIGIN,Cookie:a.cookie,'X-CSRF-Token':a.csrf,'Content-Type':'application/json','Idempotency-Key':key,...headers},body:JSON.stringify(body)});
const trip=async(id:string)=>(await owner.db.select().from(journeys).where(eq(journeys.id,id)))[0];
const character=async(a:Actor)=>(await owner.db.select().from(characters).where(eq(characters.id,a.id)))[0];
const stock=async(a:Actor,itemId:string,settlementId:string)=>(await owner.db.select().from(inventories).where(and(eq(inventories.characterId,a.id),eq(inventories.itemId,itemId),eq(inventories.settlementId,settlementId))))[0];
async function departure(a:Actor,cargo:{itemId:string;quantity:string}[]=[],now=new Date()){
  const data=await getTravel(runtime.db,a.playerId),route=data.routes[0];
  const result=await startTravel(runtime.db,a.playerId,{routeId:route.id,cargo},randomUUID(),now);return {job:await trip(result.journeyId!),route};
}
async function harvest(a:Actor,quantity='3'){
  const work=await getWork(runtime.db,a.playerId),order=work.orders[0],[site]=await owner.db.select().from(productionSites).where(eq(productionSites.settlementId,work.settlementId));
  const started=await startProduction(runtime.db,a.playerId,{siteId:site.id,recipeId:`gather-${ITEM_CATALOG.find(i=>i.id===order.itemId)!.code}`,batches:quantity},randomUUID());
  const [job]=await owner.db.select().from(productionJobs).where(eq(productionJobs.id,started.jobId!));
  expect(await completeDueProduction(runtime.db,job.id,job.dueAt)).toBe('completed');return {order,site,job};
}
beforeAll(async()=>{await admin.pool.query(`CREATE DATABASE "${dbName}"`);await migrate(owner.db,{migrationsFolder:'./db/migrations'});await owner.pool.query(readFileSync(new URL('../../db/runtime-grants.sql',import.meta.url),'utf8'));await seedWorld(owner.db);});
afterEach(async()=>{for(const a of await owner.db.select().from(characters))await runtime.db.transaction(async tx=>{await tx.select().from(characters).where(eq(characters.id,a.id)).for('update');await cancelCharacterTravel(tx,a);await cancelCharacterProduction(tx,a);await closeCharacterOrders(tx,a);});});
afterAll(async()=>{await runtime.pool.end();await owner.pool.end();if(!/^aether_test_[a-f0-9]{32}$/.test(dbName))throw new Error('Unsafe cleanup target');await dropDisposableDatabase(admin.pool,dbName);await admin.pool.end();});

describe('timed travel and local play',()=>{
  it('seeds 71 land roads and two boat connections once, preserving homes and NPC count',async()=>{
    expect((await owner.pool.query('SELECT kind,count(*)::int n FROM travel_routes GROUP BY kind ORDER BY kind')).rows).toEqual([{kind:'land',n:71},{kind:'sea',n:2}]);
    await seedWorld(owner.db);expect((await owner.pool.query('SELECT count(*)::int n FROM travel_routes')).rows[0].n).toBe(73);
    expect((await owner.pool.query('SELECT count(*)::int n FROM characters WHERE home_settlement_id<>settlement_id')).rows[0].n).toBe(0);
    expect((await owner.pool.query('SELECT count(*)::int n FROM npc_profiles')).rows[0].n).toBe(50);
  });
  it('records departure without teleporting, rejects early arrival, preserves residence and citizenship on arrival',async()=>{
    const a=await actor(0,'citizen'),before=await character(a),citizenship=await owner.db.select().from(citizenships).where(eq(citizenships.characterId,a.id)),{job,route}=await departure(a);
    expect((await character(a)).settlementId).toBe(before.settlementId);expect(await completeDueTravel(runtime.db,job.id,new Date(job.dueAt.getTime()-1))).toBe('skipped');
    expect(await completeDueTravel(runtime.db,job.id,job.dueAt)).toBe('arrived');expect(await character(a)).toMatchObject({settlementId:route.destinationId,homeSettlementId:before.homeSettlementId});expect(citizenship).toHaveLength(1);expect(await owner.db.select().from(citizenships).where(eq(citizenships.characterId,a.id))).toEqual(citizenship);
    const there=await getTravel(runtime.db,a.playerId);expect(there.active).toBeNull();expect(there.history[0].status).toBe('arrived');
    expect((await getWork(runtime.db,a.playerId)).settlementId).toBe(route.destinationId);expect((await getProduction(runtime.db,a.playerId)).site).toBeTruthy();
    const produced=await harvest(a,'1');expect((await stock(a,produced.order.itemId,route.destinationId)).quantity).toBe(1n);
    const local=await actor(seedSettlements.findIndex(s=>s.id===route.destinationId)),earned=await harvest(local,'1');await deliverWork(runtime.db,local.playerId,earned.order.id,{quantity:'1'},randomUUID());
    const sale=await post('/market/orders',a,{itemId:produced.order.itemId,quantity:'1',unitPrice:'2'});expect(sale.status).toBe(201);expect((await post(`/market/orders/${(await sale.json()).orderId}/buy`,local)).status).toBe(200);
    const back=await startTravel(runtime.db,a.playerId,{routeId:route.id,cargo:[]},randomUUID(),job.dueAt),backJob=await trip(back.journeyId!);
    expect(await completeDueTravel(runtime.db,backJob.id,backJob.dueAt)).toBe('arrived');expect((await character(a)).settlementId).toBe(before.settlementId);
  });
  it('holds only selected cargo, transfers exactly once and leaves other stock at the original depot',async()=>{
    const a=await actor(),{order}=await harvest(a,'5'),from=(await character(a)).settlementId,{job,route}=await departure(a,[{itemId:order.itemId,quantity:'3'}]);
    expect(await stock(a,order.itemId,from)).toMatchObject({quantity:5n,reserved:3n});expect((await stock(a,order.itemId,route.destinationId)).quantity).toBe(0n);
    const results=await Promise.all(Array.from({length:4},()=>completeDueTravel(runtime.db,job.id,job.dueAt)));expect(results.filter(x=>x==='arrived')).toHaveLength(1);
    expect(await stock(a,order.itemId,from)).toMatchObject({quantity:2n,reserved:0n});expect((await stock(a,order.itemId,route.destinationId)).quantity).toBe(3n);
    expect((await getEconomy(runtime.db,a.playerId)).inventory.find(i=>i.itemId===order.itemId)?.quantity).toBe('3');
    expect((await getTravel(runtime.db,a.playerId)).stores.some(s=>s.settlementId===from&&s.quantity==='2')).toBe(true);
    expect(await completeDueTravel(runtime.db,job.id,job.dueAt)).toBe('skipped');expect((await owner.pool.query("SELECT count(*)::int n FROM inventory_operations WHERE kind='transport' AND actor_id=$1",[a.id])).rows[0].n).toBe(1);
  });
  it('cancels open sales at departure and releases the trip load on cancellation',async()=>{
    const a=await actor(),{order}=await harvest(a),c=await character(a),sale=await runtime.db.transaction(tx=>createSellOrderAction(tx,c,{itemId:order.itemId,quantity:'1',unitPrice:'5'}));
    const {job}=await departure(a,[{itemId:order.itemId,quantity:'2'}]);expect((await owner.db.select().from(marketOrders).where(eq(marketOrders.id,sale.orderId!)))[0].status).toBe('cancelled');
    await cancelTravel(runtime.db,a.playerId,job.id,randomUUID());expect(await stock(a,order.itemId,c.settlementId)).toMatchObject({quantity:3n,reserved:0n});expect((await character(a)).settlementId).toBe(c.settlementId);
    expect(await completeDueTravel(runtime.db,job.id,job.dueAt)).toBe('skipped');
  });
  it('blocks departure while working, and all economic commands while travelling',async()=>{
    const a=await actor(),b=await actor(),{order,site}=await harvest(a),route=(await getTravel(runtime.db,a.playerId)).routes[0];
    const job=await startProduction(runtime.db,a.playerId,{siteId:site.id,recipeId:`gather-${ITEM_CATALOG.find(i=>i.id===order.itemId)!.code}`,batches:'1'},randomUUID());
    expect((await post('/travel',a,{routeId:route.id})).status).toBe(409);expect((await getTravel(runtime.db,a.playerId)).canDepart).toBe(false);
    const running=(await owner.db.select().from(productionJobs).where(eq(productionJobs.id,job.jobId!)))[0];await completeDueProduction(runtime.db,running.id,running.dueAt);await departure(a);
    for(const [path,body] of [['/production/jobs',{siteId:site.id,recipeId:'gather-grain',batches:'1'}],['/market/orders',{itemId:order.itemId,quantity:'1',unitPrice:'1'}],[`/work/orders/${order.id}/deliver`,{quantity:'1'}],['/economy/transfers',{recipientId:b.id,amount:'1'}],['/economy/stock-transfers',{recipientId:b.id,itemId:order.itemId,quantity:'1'}]] as const)expect((await post(path,a,body)).status,path).toBe(409);
    expect((await post('/economy/stock-transfers',b,{recipientId:a.id,itemId:order.itemId,quantity:'1'})).status).toBe(409);
    expect((await getProduction(runtime.db,a.playerId)).recipes.every(r=>!r.canStart)).toBe(true);
  });
  it('retains old procurement and production history after moving and supports another local delivery',async()=>{
    const a=await actor(),{order}=await harvest(a,'3');await deliverWork(runtime.db,a.playerId,order.id,{quantity:'1'},randomUUID());
    const {job}=await departure(a,[{itemId:order.itemId,quantity:'1'}]);await completeDueTravel(runtime.db,job.id,job.dueAt);
    const next=await harvest(a,'1');await deliverWork(runtime.db,a.playerId,next.order.id,{quantity:'1'},randomUUID());
    expect(await reconcileEconomy(runtime.db)).toEqual({balanceMismatches:0,unbalancedPostings:0,inventoryMismatches:0,reservationMismatches:0});
  });
  it('uses one receipt on repeated keys and allows only one trip under concurrent different keys',async()=>{
    const a=await actor(),route=(await getTravel(runtime.db,a.playerId)).routes[0],key=randomUUID();
    const responses=await Promise.all(Array.from({length:4},()=>post('/travel',a,{routeId:route.id},key)));expect(responses.every(r=>r.status===201)).toBe(true);
    const bodies=await Promise.all(responses.map(r=>r.json()));expect(new Set(bodies.map(b=>b.journeyId)).size).toBe(1);
    await cancelTravel(runtime.db,a.playerId,bodies[0].journeyId,randomUUID());
    const attempts=await Promise.all([post('/travel',a,{routeId:route.id}),post('/travel',a,{routeId:route.id})]);expect(attempts.map(r=>r.status).sort()).toEqual([201,409]);
  });
  it('requires auth, CSRF, server-owned route/timing/actor, valid bounded integer cargo and local stock',async()=>{
    const a=await actor(),route=(await getTravel(runtime.db,a.playerId)).routes[0],itemId=ITEM_CATALOG[0].id;
    expect((await app.request('/api/v1/travel')).status).toBe(401);expect((await post('/travel',a,{routeId:route.id},randomUUID(),{'X-CSRF-Token':''})).status).toBe(403);
    for(const extra of [{characterId:a.id},{toId:route.destinationId},{dueAt:'2000-01-01'},{now:'2099-01-01'}])expect((await post('/travel',a,{routeId:route.id,...extra})).status).toBe(400);
    for(const quantity of ['0','-1','1.5','01','21','9223372036854775808','abc',1])expect((await post('/travel',a,{routeId:route.id,cargo:[{itemId,quantity}]})).status).toBe(400);
    expect((await post('/travel',a,{routeId:randomUUID()})).status).toBe(409);expect((await post('/travel',a,{routeId:route.id,cargo:[{itemId,quantity:'1'}]})).status).toBe(409);
    expect((await post('/travel',a,{routeId:route.id,cargo:[{itemId,quantity:'1'},{itemId,quantity:'1'}]})).status).toBe(400);
  });
  it('keeps cargo, private events and history scoped to the authenticated character',async()=>{
    const a=await actor(),b=await actor(),{order}=await harvest(a),{job}=await departure(a,[{itemId:order.itemId,quantity:'1'}]);
    const other=await(await app.request(`/api/v1/travel?characterId=${a.id}`,{headers:{Cookie:b.cookie}})).json();expect(other.characterId).toBe(b.id);expect(other.active).toBeNull();expect(other.stores).toEqual([]);expect(other.history).toEqual([]);
    expect((await post(`/travel/${job.id}/cancel`,b)).status).toBe(403);expect(JSON.stringify(await(await app.request('/api/v1/events')).json())).not.toContain('travel.started');
  });
  it('offers the latest road revision and rejects new departures on an obsolete route',async()=>{
    const a=await actor(),current=(await getTravel(runtime.db,a.playerId)).routes[0],[route]=await owner.db.select().from(travelRoutes).where(eq(travelRoutes.id,current.id)),obsolete=randomUUID();
    await owner.db.insert(travelRoutes).values({...route,id:obsolete,version:1});
    expect((await getTravel(runtime.db,a.playerId)).routes.filter(r=>r.destinationId===current.destinationId).map(r=>r.id)).toEqual([current.id]);expect((await post('/travel',a,{routeId:obsolete})).status).toBe(409);
  });
  it('retirement releases cargo at the source without passing goods to a successor',async()=>{
    const a=await actor(),{order}=await harvest(a),from=(await character(a)).settlementId,{job}=await departure(a,[{itemId:order.itemId,quantity:'2'}]);
    await retireCharacter(runtime.db,a.playerId,a.id,randomUUID());expect((await trip(job.id)).status).toBe('cancelled');expect(await stock(a,order.itemId,from)).toMatchObject({quantity:3n,reserved:0n});
    const next=await createCharacter(runtime.db,a.playerId,{name:'Yeni Gezgin',settlementId:from,startPath:'stateless'},randomUUID());expect((await getTravel(runtime.db,a.playerId)).characterId).toBe(next.characterId);expect((await getTravel(runtime.db,a.playerId)).stores).toEqual([]);
  });
});

describe('travel failures and database invariants',()=>{
  it('rolls a failed arrival back, keeps cargo held, retries after reconnect and arrives once',async()=>{
    const a=await actor(),{order}=await harvest(a),from=(await character(a)).settlementId,{job,route}=await departure(a,[{itemId:order.itemId,quantity:'2'}]);
    await owner.pool.query(`ALTER TABLE domain_events ADD CONSTRAINT test_travel_failure CHECK(actor_id<>'${a.id}'::uuid OR type<>'travel.arrived')`);
    try{expect(await completeDueTravel(runtime.db,job.id,job.dueAt)).toBe('retried');expect(await stock(a,order.itemId,from)).toMatchObject({quantity:3n,reserved:2n});expect((await stock(a,order.itemId,route.destinationId)).quantity).toBe(0n);expect((await character(a)).settlementId).toBe(from);}finally{await owner.pool.query('ALTER TABLE domain_events DROP CONSTRAINT test_travel_failure');}
    const restarted=connectDatabase(runtimeUrl.toString());try{const retry=await trip(job.id);expect(await completeDueTravel(restarted.db,job.id,new Date(retry.nextAttemptAt.getTime()-1))).toBe('skipped');expect(await completeDueTravel(restarted.db,job.id,retry.nextAttemptAt)).toBe('arrived');}finally{await restarted.pool.end();}
  });
  it('releases cargo and remains at source after the fifth failed arrival',async()=>{
    const a=await actor(),{order}=await harvest(a),from=(await character(a)).settlementId,{job}=await departure(a,[{itemId:order.itemId,quantity:'1'}]);
    await owner.pool.query(`ALTER TABLE domain_events ADD CONSTRAINT test_travel_failure CHECK(actor_id<>'${a.id}'::uuid OR type<>'travel.arrived')`);
    try{for(let attempt=1;attempt<=5;attempt++){const current=await trip(job.id);expect(await completeDueTravel(runtime.db,job.id,current.nextAttemptAt)).toBe(attempt===5?'failed':'retried');}}finally{await owner.pool.query('ALTER TABLE domain_events DROP CONSTRAINT test_travel_failure');}
    expect(await trip(job.id)).toMatchObject({status:'failed',attempts:5});expect((await character(a)).settlementId).toBe(from);expect(await stock(a,order.itemId,from)).toMatchObject({quantity:3n,reserved:0n});
  });
  it('serializes cancellation against arrival so cargo is either at source or destination',async()=>{
    const a=await actor(),{order}=await harvest(a),from=(await character(a)).settlementId,{job,route}=await departure(a,[{itemId:order.itemId,quantity:'3'}]);
    await Promise.allSettled([completeDueTravel(runtime.db,job.id,job.dueAt),cancelTravel(runtime.db,a.playerId,job.id,randomUUID(),job.dueAt)]);
    const final=await trip(job.id);expect(['arrived','cancelled']).toContain(final.status);const atSource=await stock(a,order.itemId,from),atDestination=await stock(a,order.itemId,route.destinationId);expect(atSource.quantity+atDestination.quantity).toBe(3n);expect(atSource.reserved).toBe(0n);expect(atDestination.quantity).toBe(final.status==='arrived'?3n:0n);
  });
  it('processes bounded batches even when the same world checkpoint is already recorded',async()=>{
    const a=await actor(),b=await actor(),first=await departure(a),second=await departure(b),now=new Date(Math.max(first.job.dueAt.getTime(),second.job.dueAt.getTime()));
    const cycle=await runWorldCycle(runtime.db,now,1,{npcLimit:0});expect(cycle.travel.arrived).toBe(1);expect(cycle.travel.hasMore).toBe(true);expect((await runWorldCycle(runtime.db,now,1,{npcLimit:0})).travel.arrived).toBe(1);
    expect(await processDueTravel(runtime.db,now,1)).toMatchObject({scanned:0,arrived:0});await expect(processDueTravel(runtime.db,now,101)).rejects.toThrow();
  });
  it('rejects raw teleportation, home edits, early finalization and immutable history edits',async()=>{
    const a=await actor(),before=await character(a),{job,route}=await departure(a);
    await expect(runtime.db.update(characters).set({settlementId:route.destinationId}).where(eq(characters.id,a.id))).rejects.toThrow();
    await expect(owner.db.update(characters).set({homeSettlementId:route.destinationId}).where(eq(characters.id,a.id))).rejects.toThrow();
    await expect(runtime.db.transaction(async tx=>{await tx.execute(sql`UPDATE journeys SET status='arrived',finished_at=${job.startedAt.toISOString()},finished_in_xid=txid_current() WHERE id=${job.id}`);await tx.update(characters).set({settlementId:route.destinationId}).where(eq(characters.id,a.id));})).rejects.toThrow();
    expect((await character(a)).settlementId).toBe(before.settlementId);await cancelTravel(runtime.db,a.playerId,job.id,randomUUID());
    await expect(owner.db.update(journeys).set({status:'travelling',finishedAt:null,finishedInXid:null}).where(eq(journeys.id,job.id))).rejects.toThrow();await expect(owner.db.delete(journeys).where(eq(journeys.id,job.id))).rejects.toThrow();
  });
  it('rejects unbacked cargo quantity edits and refuses downgrade once history exists',async()=>{
    const a=await actor(),{order}=await harvest(a),{job}=await departure(a,[{itemId:order.itemId,quantity:'1'}]);
    await expect(owner.db.update(travelCargo).set({quantity:2n}).where(eq(travelCargo.journeyId,job.id))).rejects.toThrow();
    await expect(owner.pool.query(readFileSync(new URL('../../db/rollback/m6_travel.down.sql',import.meta.url),'utf8'))).rejects.toThrow();await owner.pool.query('ROLLBACK');
    expect(await reconcileEconomy(runtime.db)).toEqual({balanceMismatches:0,unbalancedPostings:0,inventoryMismatches:0,reservationMismatches:0});
  });
});
