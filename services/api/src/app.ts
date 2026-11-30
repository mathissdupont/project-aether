import {getEnterprise,transferCompanyStock,sellCompanyStock,buyForCompany,produceForCompany,cancelCompanyOrder,cancelCompanyProduction} from '@aether/domain/enterprise';
import {getConstruction,startConstruction,cancelConstruction} from '@aether/domain/construction';
import {applyCitizenship,cancelCitizenship,getCitizenship,startCampaignMeeting,cancelCampaignMeeting,endorseCandidate,getCampaign} from '@aether/domain/participation';
import {getStatePolitics,startStateElection,standStateElection,withdrawStateCandidacy,voteStateElection,contributeState,grantStateCouncil,resignStateOffice} from '@aether/domain/politics';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { Hono, type Context } from 'hono';
import { cors } from 'hono/cors';
import { bodyLimit } from 'hono/body-limit';
import { secureHeaders } from 'hono/secure-headers';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { z, ZodError } from 'zod';
import { and, eq } from 'drizzle-orm';
import { characters, sessions, type Database } from '@aether/db';
import { consumeRateLimit, createCharacter, DomainError, retireCharacter } from '@aether/domain';
import { characterInput, credentialsInput, registerInput } from '@aether/shared';
import { moneyTransferInput, sellOrderInput, stockTransferInput } from '@aether/shared/economy';
import { buySellOrder, cancelSellOrder, createSellOrder, transferMoney, transferStock } from '@aether/domain/economy';
import { getEconomy, getMarket, getRecipients } from './economy-queries';
import { runWorldCycle } from '@aether/simulation';
import { productionStartInput } from '@aether/shared/production';
import { startProduction,cancelProduction } from '@aether/domain/production';
import { getProduction } from './production-queries';
import {getWork,deliverWork} from '@aether/domain/work';
import {workDeliveryInput} from '@aether/shared/work';
import {getTravel,startTravel,cancelTravel} from '@aether/domain/travel';
import {travelStartInput} from '@aether/shared/travel';
import {getOrganizations,getOrganization,createOrganization,inviteOrganization,respondOrganizationInvitation,changeOrganizationMember,organizationMoney,closeOrganization} from '@aether/domain/organizations';
import {getCouncil,proposeCivic,voteCivic,contributeCivic} from '@aether/domain/civic';
import {getWorldActivity} from './world-activity';
import { createAuthAdapter, issueSession, loginLocal, registerLocal, tokenHash } from './auth';
import { getEvents, getMe, getProvince, getWorld } from './queries';
import type { Config } from './config';

export type ApiEnv = { Variables: { session: { playerId: string; csrfToken: string | null } | null; clientAddress: string; requestId: string } };
const uuid = z.string().uuid();
const cookieName = 'aether_session';
const receiptKey = (c: Context) => z.string().uuid().parse(c.req.header('Idempotency-Key'));
function sqlCode(error: unknown): string | undefined {
  if (!error || typeof error !== 'object') return;
  if ('code' in error && typeof error.code === 'string') return error.code;
  if ('cause' in error) return sqlCode(error.cause);
}
export function createApp(db: Database, config: Config, options: { trustNeonEdge?: boolean } = {}) {
  const app = new Hono<ApiEnv>();
  const authenticate = createAuthAdapter(db, config);
  app.use('*', async (c, next) => {
    c.set('requestId', randomUUID());
    c.header('X-Request-Id', c.get('requestId'));
    c.header('Cache-Control', 'no-store');
    await next();
  });
  app.use('*', secureHeaders({ contentSecurityPolicy: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] }, referrerPolicy: 'no-referrer' }));
  app.use('*', cors({ origin: config.WEB_ORIGIN, credentials: true, allowMethods: ['GET', 'POST', 'OPTIONS'], allowHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key', 'X-CSRF-Token'] }));
  app.use('*', bodyLimit({ maxSize: 16384, onError: c => c.json({ error: { code: 'BODY_TOO_LARGE', message: 'İstek çok büyük.' } }, 413) }));
  app.use('/api/*', async (c, next) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(c.req.method) && !c.req.path.startsWith('/api/v1/internal/')) {
      if (c.req.header('Origin') !== new URL(config.WEB_ORIGIN).origin) throw new DomainError('INVALID_ORIGIN', 'İstek kaynağı doğrulanamadı.', 403);
      if (!c.req.header('Content-Type')?.startsWith('application/json')) throw new DomainError('JSON_REQUIRED', 'JSON istek bekleniyor.');
    }
    await next();
  });
  const requireSession = async (c: Context<ApiEnv>, next: () => Promise<void>) => {
    const session = await authenticate(c.req.header('Authorization'), getCookie(c, cookieName));
    if (!session) throw new DomainError('UNAUTHORIZED', 'Devam etmek için giriş yap.', 401);
    c.set('session', session);
    if (c.req.method !== 'GET' && session.csrfToken && c.req.header('X-CSRF-Token') !== session.csrfToken) throw new DomainError('INVALID_CSRF', 'Oturum güvenlik anahtarı geçersiz.', 403);
    await next();
  };
  app.get('/api/v1/health', async c => {
    // Touch the DB to distinguish an actual ready API from a static process.
    await db.execute('select 1');
    return c.json({ status: 'ok', milestone: 11, authMode: config.AUTH_MODE });
  });
  app.get('/api/v1/world', async c => c.json(await getWorld(db)));
  app.get('/api/v1/world/activity',async c=>c.json(await getWorldActivity(db)));
  app.get('/api/v1/councils/:id',async c=>c.json(await getCouncil(db,uuid.parse(c.req.param('id')))));
  app.get('/api/v1/me/councils/:id',requireSession,async c=>c.json(await getCouncil(db,uuid.parse(c.req.param('id')),c.get('session')!.playerId)));
  app.post('/api/v1/councils/:id/proposals',requireSession,async c=>{const playerId=c.get('session')!.playerId;await consumeRateLimit(db,`civic-propose:${playerId}`,5,60000);return c.json(await proposeCivic(db,playerId,uuid.parse(c.req.param('id')),await c.req.json(),receiptKey(c)),201);});
  app.post('/api/v1/civic-proposals/:id/votes',requireSession,async c=>{const playerId=c.get('session')!.playerId;await consumeRateLimit(db,`commands:${playerId}`,30,60000);return c.json(await voteCivic(db,playerId,uuid.parse(c.req.param('id')),await c.req.json(),receiptKey(c)));});
  app.post('/api/v1/councils/:id/contributions',requireSession,async c=>{const playerId=c.get('session')!.playerId;await consumeRateLimit(db,`commands:${playerId}`,30,60000);return c.json(await contributeCivic(db,playerId,uuid.parse(c.req.param('id')),await c.req.json(),receiptKey(c)));});
  app.get('/api/v1/companies/:id',requireSession,async c=>{const id=uuid.parse(c.req.param('id')),playerId=c.get('session')!.playerId;return c.json(await getEnterprise(db,playerId,id,await getProduction(db,playerId,id)));});
  for(const action of ['stock','orders','production'] as const)app.post('/api/v1/companies/:id/'+action,requireSession,async c=>{const playerId=c.get('session')!.playerId,id=uuid.parse(c.req.param('id')),body:unknown=await c.req.json(),key=receiptKey(c);await consumeRateLimit(db,'commands:'+playerId,30,60000);return c.json(action==='stock'?await transferCompanyStock(db,playerId,id,body,key):action==='orders'?await sellCompanyStock(db,playerId,id,body,key):await produceForCompany(db,playerId,id,body,key));});
  for(const action of ['buy','cancel'] as const)app.post('/api/v1/companies/:id/orders/:orderId/'+action,requireSession,async c=>{const playerId=c.get('session')!.playerId,id=uuid.parse(c.req.param('id')),orderId=uuid.parse(c.req.param('orderId'));z.object({}).strict().parse(await c.req.json());await consumeRateLimit(db,'commands:'+playerId,30,60000);return c.json(action==='buy'?await buyForCompany(db,playerId,id,orderId,receiptKey(c)):await cancelCompanyOrder(db,playerId,id,orderId,receiptKey(c)));});
  app.post('/api/v1/companies/:id/production/:jobId/cancel',requireSession,async c=>{const playerId=c.get('session')!.playerId;z.object({}).strict().parse(await c.req.json());await consumeRateLimit(db,'commands:'+playerId,30,60000);return c.json(await cancelCompanyProduction(db,playerId,uuid.parse(c.req.param('id')),uuid.parse(c.req.param('jobId')),receiptKey(c)));});
  app.get('/api/v1/councils/:id/construction',async c=>c.json(await getConstruction(db,uuid.parse(c.req.param('id')))));
  app.get('/api/v1/me/councils/:id/construction',requireSession,async c=>c.json(await getConstruction(db,uuid.parse(c.req.param('id')),c.get('session')!.playerId)));
  for(const action of ['start','cancel'] as const)app.post('/api/v1/construction/:id/'+action,requireSession,async c=>{const playerId=c.get('session')!.playerId,id=uuid.parse(c.req.param('id')),body:unknown=await c.req.json();await consumeRateLimit(db,'commands:'+playerId,30,60000);if(action==='cancel')z.object({}).strict().parse(body);return c.json(action==='start'?await startConstruction(db,playerId,id,body,receiptKey(c)):await cancelConstruction(db,playerId,id,receiptKey(c)));});
  app.get('/api/v1/me/states/:id/citizenship',requireSession,async c=>c.json(await getCitizenship(db,c.get('session')!.playerId,uuid.parse(c.req.param('id')))));
  app.get('/api/v1/elections/:id/campaign',async c=>c.json(await getCampaign(db,uuid.parse(c.req.param('id')))));
  app.get('/api/v1/me/elections/:id/campaign',requireSession,async c=>c.json(await getCampaign(db,uuid.parse(c.req.param('id')),c.get('session')!.playerId)));
  for(const route of ['states/:id/citizenship-applications','citizenship-applications/:id/cancel','elections/:id/meetings','campaign-meetings/:id/cancel','elections/:id/endorsements'] as const)app.post('/api/v1/'+route,requireSession,async c=>{
    const playerId=c.get('session')!.playerId,id=uuid.parse(c.req.param('id')),body:unknown=await c.req.json(),key=receiptKey(c);await consumeRateLimit(db,'commands:'+playerId,30,60000);
    if(route==='elections/:id/endorsements')return c.json(await endorseCandidate(db,playerId,id,body,key));
    z.object({}).strict().parse(body);
    return c.json(route==='states/:id/citizenship-applications'?await applyCitizenship(db,playerId,id,key):route==='citizenship-applications/:id/cancel'?await cancelCitizenship(db,playerId,id,key):route==='elections/:id/meetings'?await startCampaignMeeting(db,playerId,id,key):await cancelCampaignMeeting(db,playerId,id,key));
  });
  app.get('/api/v1/states/:id/politics',async c=>c.json(await getStatePolitics(db,uuid.parse(c.req.param('id')))));
  app.get('/api/v1/me/states/:id/politics',requireSession,async c=>c.json(await getStatePolitics(db,uuid.parse(c.req.param('id')),c.get('session')!.playerId)));
  for(const action of ['elections','contributions','grants','resign'] as const)app.post('/api/v1/states/:id/'+action,requireSession,async c=>{
    const playerId=c.get('session')!.playerId,id=uuid.parse(c.req.param('id')),body:unknown=await c.req.json(),key=receiptKey(c);
    await consumeRateLimit(db,action==='elections'?'elections:'+playerId:'commands:'+playerId,action==='elections'?5:30,60000);
    if(action==='contributions')return c.json(await contributeState(db,playerId,id,body,key));
    if(action==='grants')return c.json(await grantStateCouncil(db,playerId,id,body,key));
    z.object({}).strict().parse(body);return c.json(action==='resign'?await resignStateOffice(db,playerId,id,key):await startStateElection(db,playerId,id,key));
  });
  for(const action of ['candidates','withdraw','votes'] as const)app.post('/api/v1/elections/:id/'+action,requireSession,async c=>{
    const playerId=c.get('session')!.playerId,id=uuid.parse(c.req.param('id')),body:unknown=await c.req.json(),key=receiptKey(c);await consumeRateLimit(db,'commands:'+playerId,30,60000);
    if(action==='candidates')return c.json(await standStateElection(db,playerId,id,body,key));
    if(action==='votes')return c.json(await voteStateElection(db,playerId,id,body,key));
    z.object({}).strict().parse(body);return c.json(await withdrawStateCandidacy(db,playerId,id,key));
  });
  app.get('/api/v1/provinces/:id', async c => c.json(await getProvince(db, uuid.parse(c.req.param('id')))));
  app.get('/api/v1/events', async c => {
    const query = z.object({ cursor: uuid.optional(), provinceId: uuid.optional() }).parse(c.req.query());
    return c.json(await getEvents(db, query.cursor, query.provinceId));
  });
  for (const action of ['register', 'login'] as const) {
    app.post(`/api/v1/auth/${action}`, async c => {
      if (config.AUTH_MODE !== 'local') throw new DomainError('LOCAL_AUTH_DISABLED', 'Bu ortamda Neon Auth kullanılıyor.', 404);
      await consumeRateLimit(db, 'auth:global', 100, 60000);
      await consumeRateLimit(db, `auth:ip:${c.get('clientAddress') ?? 'unknown'}`, 30, 15 * 60000);
      const body: unknown = await c.req.json();
      const input = credentialsInput.passthrough().parse(body);
      await consumeRateLimit(db, `auth:email:${input.email}`);
      const player = action === 'register' ? await registerLocal(db, registerInput.parse(body)) : await loginLocal(db, credentialsInput.parse(body));
      const session = await issueSession(db, player.id);
      setCookie(c, cookieName, session.token, { httpOnly: true, secure: config.NODE_ENV === 'production', sameSite: 'Lax', path: '/', maxAge: 7 * 86400 });
      return c.json({ player: { id: player.id, name: player.name }, csrfToken: session.csrfToken }, action === 'register' ? 201 : 200);
    });
  }
  app.get('/api/v1/auth/session', requireSession, c => c.json({ csrfToken: c.get('session')!.csrfToken }));
  app.post('/api/v1/auth/logout', requireSession, async c => {
    const token = getCookie(c, cookieName);
    if (token && config.AUTH_MODE === 'local') await db.delete(sessions).where(eq(sessions.tokenHash, tokenHash(token)));
    deleteCookie(c, cookieName, { path: '/' });
    return c.json({ ok: true });
  });
  app.get('/api/v1/me', requireSession, async c => c.json(await getMe(db, c.get('session')!.playerId)));
  app.get('/api/v1/me/history', requireSession, async c => c.json({ characters: await db.select({ id: characters.id, name: characters.name, status: characters.status }).from(characters).where(and(eq(characters.playerId, c.get('session')!.playerId))) }));
  app.post('/api/v1/characters', requireSession, async c => {
    await consumeRateLimit(db, `commands:${c.get('session')!.playerId}`, 30, 60000);
    const input = characterInput.parse(await c.req.json());
    const result = await createCharacter(db, c.get('session')!.playerId, input, receiptKey(c));
    return c.json(result, 201);
  });
  app.post('/api/v1/characters/:id/retire', requireSession, async c => {
    await consumeRateLimit(db, `commands:${c.get('session')!.playerId}`, 30, 60000);
    z.object({}).strict().parse(await c.req.json());
    return c.json(await retireCharacter(db, c.get('session')!.playerId, uuid.parse(c.req.param('id')), receiptKey(c)));
  });
  app.get('/api/v1/economy', requireSession, async c => c.json(await getEconomy(db, c.get('session')!.playerId)));
  app.get('/api/v1/economy/recipients', requireSession, async c => {
    const query = z.string().trim().max(40).parse(c.req.query('q') ?? '');
    return c.json(await getRecipients(db, c.get('session')!.playerId, query));
  });
  app.get('/api/v1/market', requireSession, async c => c.json(await getMarket(db, c.get('session')!.playerId)));
  app.post('/api/v1/economy/transfers', requireSession, async c => {
    const playerId = c.get('session')!.playerId;
    await consumeRateLimit(db, `commands:${playerId}`, 30, 60000);
    return c.json(await transferMoney(db, playerId, moneyTransferInput.parse(await c.req.json()), receiptKey(c)), 201);
  });
  app.post('/api/v1/economy/stock-transfers', requireSession, async c => {
    const playerId = c.get('session')!.playerId;
    await consumeRateLimit(db, `commands:${playerId}`, 30, 60000);
    return c.json(await transferStock(db, playerId, stockTransferInput.parse(await c.req.json()), receiptKey(c)), 201);
  });
  app.post('/api/v1/market/orders', requireSession, async c => {
    const playerId = c.get('session')!.playerId;
    await consumeRateLimit(db, `commands:${playerId}`, 30, 60000);
    return c.json(await createSellOrder(db, playerId, sellOrderInput.parse(await c.req.json()), receiptKey(c)), 201);
  });
  for (const action of ['buy','cancel'] as const) app.post(`/api/v1/market/orders/:id/${action}`, requireSession, async c => {
    const playerId = c.get('session')!.playerId;
    await consumeRateLimit(db, `commands:${playerId}`, 30, 60000);
    z.object({}).strict().parse(await c.req.json());
    const execute = action === 'buy' ? buySellOrder : cancelSellOrder;
    return c.json(await execute(db, playerId, uuid.parse(c.req.param('id')), receiptKey(c)));
  });
  app.get('/api/v1/production',requireSession,async c=>c.json(await getProduction(db,c.get('session')!.playerId)));
  app.get('/api/v1/work',requireSession,async c=>c.json(await getWork(db,c.get('session')!.playerId)));
  app.get('/api/v1/travel',requireSession,async c=>c.json(await getTravel(db,c.get('session')!.playerId)));
  app.get('/api/v1/organizations',requireSession,async c=>c.json(await getOrganizations(db,c.get('session')!.playerId,c.req.query('q')??'')));
  app.get('/api/v1/organizations/:id',requireSession,async c=>c.json(await getOrganization(db,c.get('session')!.playerId,uuid.parse(c.req.param('id')))));
  app.post('/api/v1/organizations',requireSession,async c=>{
    const playerId=c.get('session')!.playerId;await consumeRateLimit(db,`organization-create:${playerId}`,5,60000);
    return c.json(await createOrganization(db,playerId,await c.req.json(),receiptKey(c)),201);
  });
  app.post('/api/v1/organizations/:id/invitations',requireSession,async c=>{
    const playerId=c.get('session')!.playerId;await consumeRateLimit(db,`commands:${playerId}`,30,60000);
    return c.json(await inviteOrganization(db,playerId,uuid.parse(c.req.param('id')),await c.req.json(),receiptKey(c)),201);
  });
  for(const action of ['accept','decline','revoke'] as const)app.post(`/api/v1/organization-invitations/:id/${action}`,requireSession,async c=>{
    const playerId=c.get('session')!.playerId;await consumeRateLimit(db,`commands:${playerId}`,30,60000);z.object({}).strict().parse(await c.req.json());
    return c.json(await respondOrganizationInvitation(db,playerId,uuid.parse(c.req.param('id')),action,receiptKey(c)));
  });
  for(const action of ['role','remove','transfer','leave'] as const)app.post(`/api/v1/organizations/:id/members/:characterId/${action}`,requireSession,async c=>{
    const playerId=c.get('session')!.playerId;await consumeRateLimit(db,`commands:${playerId}`,30,60000);const body=await c.req.json();if(action!=='role')z.object({}).strict().parse(body);
    return c.json(await changeOrganizationMember(db,playerId,uuid.parse(c.req.param('id')),uuid.parse(c.req.param('characterId')),action,body,receiptKey(c)));
  });
  for(const action of ['deposit','payment'] as const)app.post(`/api/v1/organizations/:id/${action}`,requireSession,async c=>{
    const playerId=c.get('session')!.playerId;await consumeRateLimit(db,`commands:${playerId}`,30,60000);
    return c.json(await organizationMoney(db,playerId,uuid.parse(c.req.param('id')),action,await c.req.json(),receiptKey(c)));
  });
  app.post('/api/v1/organizations/:id/close',requireSession,async c=>{
    const playerId=c.get('session')!.playerId;await consumeRateLimit(db,`commands:${playerId}`,30,60000);z.object({}).strict().parse(await c.req.json());
    return c.json(await closeOrganization(db,playerId,uuid.parse(c.req.param('id')),receiptKey(c)));
  });
  app.post('/api/v1/travel',requireSession,async c=>{
    const playerId=c.get('session')!.playerId;await consumeRateLimit(db,`commands:${playerId}`,30,60000);
    return c.json(await startTravel(db,playerId,travelStartInput.parse(await c.req.json()),receiptKey(c)),201);
  });
  app.post('/api/v1/travel/:id/cancel',requireSession,async c=>{
    const playerId=c.get('session')!.playerId;await consumeRateLimit(db,`commands:${playerId}`,30,60000);z.object({}).strict().parse(await c.req.json());
    return c.json(await cancelTravel(db,playerId,uuid.parse(c.req.param('id')),receiptKey(c)));
  });
  app.post('/api/v1/work/orders/:id/deliver',requireSession,async c=>{
    const playerId=c.get('session')!.playerId;await consumeRateLimit(db,`commands:${playerId}`,30,60000);
    return c.json(await deliverWork(db,playerId,uuid.parse(c.req.param('id')),workDeliveryInput.parse(await c.req.json()),receiptKey(c)));
  });
  app.post('/api/v1/production/jobs',requireSession,async c=>{
    const playerId=c.get('session')!.playerId;await consumeRateLimit(db,`commands:${playerId}`,30,60000);
    return c.json(await startProduction(db,playerId,productionStartInput.parse(await c.req.json()),receiptKey(c)),201);
  });
  app.post('/api/v1/production/jobs/:id/cancel',requireSession,async c=>{
    const playerId=c.get('session')!.playerId;await consumeRateLimit(db,`commands:${playerId}`,30,60000);z.object({}).strict().parse(await c.req.json());
    return c.json(await cancelProduction(db,playerId,uuid.parse(c.req.param('id')),receiptKey(c)));
  });
  app.post('/api/v1/internal/simulation/run-due', async c => {
    const timestamp = c.req.header('X-Aether-Timestamp') ?? '';
    const signature = c.req.header('X-Aether-Signature') ?? '';
    const body = await c.req.text();
    const expected = createHmac('sha256', config.INTERNAL_SERVICE_SECRET).update(`${timestamp}\n${body}`).digest();
    const provided = /^[a-f0-9]{64}$/.test(signature) ? Buffer.from(signature, 'hex') : Buffer.alloc(0);
    if (!/^\d{13}$/.test(timestamp) || Math.abs(Date.now() - Number(timestamp)) > 60000 || provided.length !== expected.length || !timingSafeEqual(expected, provided)) throw new DomainError('INVALID_SERVICE_SIGNATURE', 'Servis kimliği doğrulanamadı.', 401);
    return c.json(await runWorldCycle(db));
  });
  // Only the Neon entrypoint opts into the documented edge-stripped X-Neon header trust boundary.
  app.post('/api/v1/internal/simulation/neon-trigger', async c => {
    if (!options.trustNeonEdge || !c.req.header('X-Neon-Trigger-Invocation-Id')) throw new DomainError('UNAUTHORIZED', 'Neon tetikleyicisi doğrulanamadı.', 401);
    const envelope = z.object({ version: z.literal(1), invocation_id: z.string(), trigger: z.object({ type: z.literal('schedule') }), data: z.object({ scheduled_at: z.string().datetime() }) }).parse(await c.req.json());
    if (envelope.invocation_id !== c.req.header('X-Neon-Trigger-Invocation-Id')) throw new DomainError('UNAUTHORIZED', 'Geçersiz tetikleyici.', 401);
    // Use server time, never a client-supplied scheduled_at to advance world state.
    return c.json(await runWorldCycle(db));
  });
  app.notFound(c => c.json({ error: { code: 'NOT_FOUND', message: 'Uç nokta bulunamadı.' } }, 404));
  app.onError((error, c) => {
    if (error instanceof DomainError) { if (error.status === 429) c.header('Retry-After', '900'); return c.json({ error: { code: error.code, message: error.message } }, error.status); }
    if (error instanceof ZodError || error instanceof SyntaxError) return c.json({ error: { code: 'VALIDATION_ERROR', message: error instanceof ZodError ? error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; ') : 'Geçersiz JSON.' } }, 400);
    if (sqlCode(error) === '23505') return c.json({ error: { code: 'CONFLICT', message: 'Bu kayıt zaten mevcut veya aktif karakter sınırına ulaşıldı.' } }, 409);
    // Never log request bodies, passwords, SQL parameters or connection strings.
    console.error(JSON.stringify({ requestId: c.get('requestId'), code: sqlCode(error) ?? 'INTERNAL_ERROR', route: c.req.path }));
    return c.json({ error: { code: 'INTERNAL_ERROR', message: 'İşlem tamamlanamadı. Tekrar deneyin.', requestId: c.get('requestId') } }, 500);
  });
  return app;
}
