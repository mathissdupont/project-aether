import type {EnterpriseDto} from '@aether/shared/enterprise';
import type {ConstructionDto} from '@aether/shared/construction';
import type {CitizenshipDto,CampaignDto} from '@aether/shared/participation';
import type {PoliticsDto} from '@aether/shared/politics';
import type { CharacterInput, MeDto, ProvinceDetailDto, WorldDto, EventDto } from '@aether/shared';
import type { EconomicResult, EconomyDto, MarketDto, MoneyTransferInput, SellOrderInput, StockTransferInput } from '@aether/shared/economy';
import type { ProductionDto,ProductionStartInput } from '@aether/shared/production';
import type {WorkDto,WorkDeliveryInput} from '@aether/shared/work';
import type {TravelDto,TravelStartInput} from '@aether/shared/travel';
import type {OrganizationsDto,OrganizationDto} from '@aether/shared/organizations';
import type {CouncilDto,WorldActivityDto} from '@aether/shared/civic';

export class ApiError extends Error {
  constructor(message: string, public status: number) { super(message); }
}
const base = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');
const neonMode = import.meta.env.VITE_AUTH_MODE === 'neon';
let csrfToken: string | null = null;
const neonClient = neonMode ? import('@neon/auth').then(({ createAuthClient }) => {
  const url = import.meta.env.VITE_NEON_AUTH_URL;
  if (!url?.startsWith('https://')) throw new Error('VITE_NEON_AUTH_URL için geçerli bir HTTPS adresi gerekiyor.');
  return createAuthClient(url);
}) : null;

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body) headers.set('Content-Type', 'application/json');
  if (csrfToken) headers.set('X-CSRF-Token', csrfToken);
  if (neonClient && (/^\/(me|characters|economy|market|production|work|travel|organizations|organization-invitations|councils|civic-proposals|states|elections|citizenship-applications|campaign-meetings|companies|construction)(\/|$|\?)/.test(path) || path === '/auth/session')) {
    // Better Auth JWT plugin GET /token. Never mistake an opaque session token for a JWT.
    const tokenResponse = await fetch(`${import.meta.env.VITE_NEON_AUTH_URL.replace(/\/$/, '')}/token`, { credentials: 'include', signal: AbortSignal.timeout(15000) });
    if (tokenResponse.ok) {
      const token: unknown = await tokenResponse.json();
      if (token && typeof token === 'object' && 'token' in token && typeof token.token === 'string') headers.set('Authorization', `Bearer ${token.token}`);
    }
  }
  let response: Response;
  try { response = await fetch(`${base}/api/v1${path}`, { ...options, headers, credentials: 'include', signal: options.signal ?? AbortSignal.timeout(15000) }); }
  catch { throw new ApiError('Sunucuya ulaşılamadı. Bağlantını kontrol edip tekrar dene.', 0); }
  const result = await response.json();
  if (!response.ok) throw new ApiError(result.error?.message ?? 'İşlem tamamlanamadı.', response.status);
  return result as T;
}
export const api = {
  enterprise:(id:string)=>request<EnterpriseDto>('/companies/'+id),
  construction:(settlementId:string,personal=false)=>request<ConstructionDto>((personal?'/me':'')+'/councils/'+settlementId+'/construction'),
  citizenship:(stateId:string)=>request<CitizenshipDto>('/me/states/'+stateId+'/citizenship'),
  campaign:(electionId:string,personal=false)=>request<CampaignDto>((personal?'/me':'')+'/elections/'+electionId+'/campaign'),
  politics:(stateId:string,personal=false)=>request<PoliticsDto>((personal?'/me':'')+'/states/'+stateId+'/politics'),
  politicsCommand:(path:string,body:unknown,key:string)=>request<EconomicResult>(path,{method:'POST',headers:{'Idempotency-Key':key},body:JSON.stringify(body)}),
  activity:()=>request<WorldActivityDto>('/world/activity'),
  council:(id:string,personal=false)=>request<CouncilDto>(`${personal?'/me':''}/councils/${id}`),
  civicCommand:(path:string,body:unknown,key:string)=>request<EconomicResult>(path,{method:'POST',headers:{'Idempotency-Key':key},body:JSON.stringify(body)}),
  organizations:(query='')=>request<OrganizationsDto>(`/organizations${query?`?q=${encodeURIComponent(query)}`:''}`),
  organization:(id:string)=>request<OrganizationDto>(`/organizations/${id}`),
  organizationCommand:(path:string,input:unknown,key:string)=>request<EconomicResult>(path,{method:'POST',headers:{'Idempotency-Key':key},body:JSON.stringify(input)}),
  world: () => request<WorldDto>('/world'),
  province: (id: string, signal?: AbortSignal) => request<ProvinceDetailDto>(`/provinces/${id}`, { signal }),
  events: (cursor?: string,provinceId?:string) => {
    const query=new URLSearchParams();if(cursor)query.set('cursor',cursor);if(provinceId)query.set('provinceId',provinceId);
    return request<{items:EventDto[];nextCursor:string|null}>(`/events${query.size?`?${query}`:''}`);
  },
  me: () => request<MeDto>('/me'),
  history: () => request<{ characters: { id: string; name: string; status: string }[] }>('/me/history'),
  async restoreSession() {
    if (neonClient) { const session = await (await neonClient).getSession(); if (!session.data?.user) return null; }
    try { const session = await request<{ csrfToken: string | null }>('/auth/session'); csrfToken = session.csrfToken; return await api.me(); }
    catch (e) { if (e instanceof ApiError && e.status === 401) return null; throw e; }
  },
  async signIn(action: 'login' | 'register', input: { email: string; password: string; name?: string }) {
    if (neonClient) {
      const client = await neonClient;
      const result = action === 'register' ? await client.signUp.email({ email: input.email, password: input.password, name: input.name! }) : await client.signIn.email({ email: input.email, password: input.password });
      if (result.error) throw new Error(result.error.message ?? 'Giriş tamamlanamadı.');
    } else {
      const result = await request<{ csrfToken: string }>(`/auth/${action}`, { method: 'POST', body: JSON.stringify(input) });
      csrfToken = result.csrfToken;
    }
    return api.me();
  },
  async signOut() {
    if (neonClient) { const result = await (await neonClient).signOut(); if (result.error) throw new Error(result.error.message); }
    else await request('/auth/logout', { method: 'POST', body: '{}' });
    csrfToken = null;
  },
  createCharacter: (input: CharacterInput, key: string) => request('/characters', { method: 'POST', headers: { 'Idempotency-Key': key }, body: JSON.stringify(input) }),
  retire: (id: string, key: string) => request(`/characters/${id}/retire`, { method: 'POST', headers: { 'Idempotency-Key': key }, body: '{}' }),
  economy: () => request<EconomyDto>('/economy'),
  market: () => request<MarketDto>('/market'),
  production:()=>request<ProductionDto>('/production'),
  work:()=>request<WorkDto>('/work'),
  travel:()=>request<TravelDto>('/travel'),
  startTravel:(input:TravelStartInput,key:string)=>request<EconomicResult>('/travel',{method:'POST',headers:{'Idempotency-Key':key},body:JSON.stringify(input)}),
  cancelTravel:(id:string,key:string)=>request<EconomicResult>(`/travel/${id}/cancel`,{method:'POST',headers:{'Idempotency-Key':key},body:'{}'}),
  deliverWork:(orderId:string,input:WorkDeliveryInput,key:string)=>request<EconomicResult>(`/work/orders/${orderId}/deliver`,{method:'POST',headers:{'Idempotency-Key':key},body:JSON.stringify(input)}),
  startProduction:(input:ProductionStartInput,key:string)=>request<EconomicResult>('/production/jobs',{method:'POST',headers:{'Idempotency-Key':key},body:JSON.stringify(input)}),
  cancelProduction:(jobId:string,key:string)=>request<EconomicResult>(`/production/jobs/${jobId}/cancel`,{method:'POST',headers:{'Idempotency-Key':key},body:'{}'}),
  recipients: (q: string, signal?: AbortSignal) => request<{ characters: { id: string; name: string; isNpc: boolean; settlementId: string }[] }>(`/economy/recipients?q=${encodeURIComponent(q)}`, { signal }),
  transferMoney: (input: MoneyTransferInput, key: string) => request<EconomicResult>('/economy/transfers', { method: 'POST', headers: { 'Idempotency-Key': key }, body: JSON.stringify(input) }),
  transferStock: (input: StockTransferInput, key: string) => request<EconomicResult>('/economy/stock-transfers', { method: 'POST', headers: { 'Idempotency-Key': key }, body: JSON.stringify(input) }),
  sell: (input: SellOrderInput, key: string) => request<EconomicResult>('/market/orders', { method: 'POST', headers: { 'Idempotency-Key': key }, body: JSON.stringify(input) }),
  buy: (orderId: string, key: string) => request<EconomicResult>(`/market/orders/${orderId}/buy`, { method: 'POST', headers: { 'Idempotency-Key': key }, body: '{}' }),
  cancelOrder: (orderId: string, key: string) => request<EconomicResult>(`/market/orders/${orderId}/cancel`, { method: 'POST', headers: { 'Idempotency-Key': key }, body: '{}' }),
};
