import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('../', import.meta.url));
const listener = createServer();
await new Promise<void>(resolve => listener.listen(0, '127.0.0.1', resolve));
const address = listener.address();
if (!address || typeof address === 'string') throw new Error('No local test port');
const port = address.port;
await new Promise<void>(resolve => listener.close(() => resolve()));
const server = spawn(process.execPath, ['services/api/dist/node.js'], { cwd: root, env: { ...process.env, API_PORT: String(port), NODE_ENV: 'development', AUTH_MODE: 'local' }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
let failed = false;
server.on('error', () => { failed = true; });
server.stderr.on('data', () => { failed = true; });
server.stdout.resume();
try {
  const base = `http://127.0.0.1:${port}/api/v1`;
  let ready = false;
  for (let attempt = 0; attempt < 50 && !failed; attempt++) {
    try { const response = await fetch(`${base}/health`, { signal: AbortSignal.timeout(500) }); if (response.ok) { ready = true; break; } } catch { /* Startup may still be pending. */ }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert(ready, 'Built API did not become healthy');
  const world = await (await fetch(`${base}/world`)).json();
  assert.equal(world.provinces.length, 36); assert.equal(world.states.length, 8); assert.equal(world.clock.speed, 4);
  assert.equal((await fetch(`${base}/me`)).status, 401);
  assert.equal((await fetch(`${base}/economy`)).status, 401);
  assert.equal((await fetch(`${base}/market`)).status, 401);
  assert.equal((await fetch(`${base}/production`)).status, 401);
  assert.equal((await fetch(`${base}/work`)).status, 401);
  assert.equal((await fetch(`${base}/travel`)).status, 401);
  assert.equal((await fetch(`${base}/organizations`)).status, 401);
  const activity=await(await fetch(`${base}/world/activity`)).json();
  assert.equal(activity.regions.length,36);assert.equal(activity.routes.length,73);
  const settlementId=world.settlements[0].id;
  const council=await(await fetch(`${base}/councils/${settlementId}`)).json();assert.equal(council.settlementId,settlementId);assert.equal(council.isResident,false);
  assert.equal((await fetch(`${base}/me/councils/${settlementId}`)).status,401);
  assert.equal((await fetch(`${base}/characters`, { method: 'POST', headers: { Origin: 'http://localhost:5173', 'Content-Type': 'application/json' }, body: '{}' })).status, 401);
  const stateId=world.states[0].id,politics=await(await fetch(base+'/states/'+stateId+'/politics')).json();
  assert.equal(politics.stateId,stateId);assert.equal(politics.isCitizen,false);assert.equal(politics.canManage,false);assert(Array.isArray(politics.elections));
  assert.equal((await fetch(base+'/me/states/'+stateId+'/politics')).status,401);
  assert.equal((await fetch(base+'/me/states/'+stateId+'/citizenship')).status,401);
  assert.equal((await fetch(base+'/me/elections/00000000-0000-4000-8000-000000000001/campaign')).status,401);
  assert.equal((await fetch(base+'/elections/00000000-0000-4000-8000-000000000001/campaign')).status,404);
  assert.equal((await fetch(base+'/companies/00000000-0000-4000-8000-000000000001')).status,401);
  const construction=await(await fetch(base+'/councils/'+settlementId+'/construction')).json();assert(Array.isArray(construction.projects));
  assert.equal((await fetch(base+'/me/councils/'+settlementId+'/construction')).status,401);
  const events = await (await fetch(`${base}/events`)).json();
  assert(events.items.length >= 9);
  assert(!(JSON.stringify(world) + JSON.stringify(events)).includes('password_hash'));
  const html = await readFile(new URL('../apps/web/dist/index.html', import.meta.url), 'utf8');
  assert(html.includes('Project Aether') && html.includes('assets/'));
  console.log('Build smoke geçti: derlenmiş API sağlıklı; 36 bölge / 8 devlet / 4×; özel rotalar 401; web çıktısı hazır.');
} finally { server.kill('SIGTERM'); }
