// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App } from '../../apps/web/src/App';
import { CharacterDialog } from '../../apps/web/src/Dialogs';
import { WORLD_ID, worldClock, type WorldDto } from '@aether/shared';
import { ownerOf, REAL_EPOCH, seedProvinces, seedSettlements, seedStates } from '../../db/seeds/content';
const mocked = vi.hoisted(() => ({ world: vi.fn(), events: vi.fn(), province: vi.fn(), restoreSession: vi.fn(), history: vi.fn(), me: vi.fn(), signIn: vi.fn(), signOut: vi.fn(), createCharacter: vi.fn(), retire: vi.fn(),economy:vi.fn(),market:vi.fn(),work:vi.fn(),production:vi.fn(),travel:vi.fn(),activity:vi.fn() }));
vi.mock('../../apps/web/src/api', () => ({ api: mocked }));
const world: WorldDto = { id: WORLD_ID, name: 'Aether', seedVersion: 'v1', clock: worldClock(REAL_EPOCH, REAL_EPOCH), states: seedStates, provinces: seedProvinces.map((p,i) => ({ ...p, sovereignId: ownerOf(i)?.id ?? null, controllerId: ownerOf(i)?.id ?? null, population: 1000 })), settlements: seedSettlements.map((s,i) => ({ ...s, stateId: ownerOf(i)?.id ?? null })) };
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function() { this.open = true; };
  HTMLDialogElement.prototype.close = function() { this.open = false; };
});
beforeEach(() => {
  vi.resetAllMocks();
  mocked.world.mockResolvedValue(world);
  mocked.activity.mockResolvedValue({regions:[],routes:[]});
  mocked.events.mockResolvedValue({ items: [], nextCursor: null });
  mocked.restoreSession.mockResolvedValue(null);
  mocked.history.mockResolvedValue({ characters: [] });
  mocked.travel.mockResolvedValue({characterId:'actor',locationId:seedSettlements[0].id,homeId:seedSettlements[0].id,serverNow:new Date().toISOString(),speed:4,canDepart:true,unavailableReason:null,routes:[],active:null,history:[],stores:[]});
  mocked.province.mockImplementation(async (id: string) => ({ ...world.provinces.find(p => p.id === id), neighbors: [], claims: [], resources: ['Tahıl'], settlements: [], npcs: [] }));
});
afterEach(cleanup);
describe('React interface behavior (DOM, not a rendered browser)', () => {
  it('shows resources and actual roads on the economy layer, keeping all province controls',async()=>{
    mocked.activity.mockResolvedValue({regions:[{provinceId:seedProvinces[0].id,settlementId:seedSettlements[0].id,resources:['Tahıl'],capacity:2,working:1,offers:2,taxRateBps:500,publicBalance:'10',openProposalId:'ballot',demand:[]}],routes:[{id:'road',kind:'land',path:[[0,0],[10,10]]}]});
    render(<App/>);await screen.findByRole('heading',{name:'Aether dünyası'});fireEvent.click(screen.getByRole('button',{name:'Ekonomi'}));await screen.findByRole('img',{name:'Tahıl kaynağı'});expect(screen.getByRole('img',{name:'Yerel mecliste açık oylama'})).toBeTruthy();const atlas=screen.getByRole('group',{name:/36 bölgeli/});expect(within(atlas).getAllByRole('button')).toHaveLength(36);expect(screen.getByLabelText('Kara yolları ve tekne geçişleri')).toBeTruthy();fireEvent.click(screen.getByRole('button',{name:'Yollar'}));expect(screen.queryByLabelText('Kara yolları ve tekne geçişleri')).toBeNull();
  });
  it('loads the organization module from navigation and gates a visitor before private reads',async()=>{
    render(<App/>);fireEvent.click(await screen.findByRole('button',{name:'Kuruluşlar'}));await screen.findByRole('heading',{name:'Kuruluşlar'});expect(screen.getByRole('button',{name:'Giriş yap veya kayıt ol'})).toBeTruthy();
  });
  function playableSession(){
    const me={player:{id:'player',name:'Oyuncu'},character:{id:'actor',name:'Cemre',status:'active',settlementId:seedSettlements[0].id,startPath:'citizen',birthGameSeconds:0,citizenshipId:null,skills:[]}};
    mocked.economy.mockResolvedValue({characterId:'actor',settlementId:seedSettlements[0].id,balance:'0',currency:'birim',inventory:[],history:[]});mocked.market.mockResolvedValue({settlementId:seedSettlements[0].id,orders:[],myOrders:[]});
    mocked.work.mockResolvedValue({characterId:'actor',settlementId:seedSettlements[0].id,buyerName:'Yerel alım temsilcisi',initialBudget:'100',remainingBudget:'100',orders:[],deliveries:[]});mocked.production.mockResolvedValue({characterId:'actor',serverNow:new Date().toISOString(),speed:4,site:{id:'site',name:'Ortak alan',capacity:2,occupied:0},recipes:[],jobs:[]});return me;
  }
  it('opens first earnings directly from the atlas action bar',async()=>{mocked.restoreSession.mockResolvedValue(playableSession());render(<App/>);fireEvent.click(await screen.findByRole('button',{name:'Gelir kazan'}));await screen.findByRole('heading',{name:'İlk kazancın'});await waitFor(()=>expect(mocked.work).toHaveBeenCalledOnce());expect(await screen.findByText('100 / 100 birim')).toBeTruthy();});
  it('opens the real work screen immediately after character creation',async()=>{const me=playableSession();mocked.restoreSession.mockResolvedValue({...me,character:null});mocked.me.mockResolvedValue(me);mocked.createCharacter.mockResolvedValue({characterId:'actor'});render(<App/>);fireEvent.click(await screen.findByRole('button',{name:'Karakterini oluştur'}));fireEvent.change(screen.getByRole('textbox',{name:'Karakter adı'}),{target:{value:'Cemre'}});fireEvent.click(screen.getByRole('button',{name:'Dünyaya katıl'}));await screen.findByRole('heading',{name:'İlk kazancın'});await screen.findByText('100 / 100 birim');expect(mocked.createCharacter).toHaveBeenCalledOnce();expect(screen.queryByRole('dialog')).toBeNull();});
  it('renders all 36 interactive regions and selects one from the keyboard', async () => {
    render(<App/>);
    await screen.findByRole('heading', { name: 'Aether dünyası' });
    const atlas = screen.getByRole('group', { name: /36 bölgeli/ });
    expect(within(atlas).getAllByRole('button')).toHaveLength(36);
    fireEvent.keyDown(within(atlas).getByRole('button', { name: /^Gümüşsırt,/ }), { key: 'Enter' });
    await screen.findByRole('heading', { name: 'Gümüşsırt' });
    expect(mocked.province).toHaveBeenLastCalledWith(seedProvinces[2].id, expect.any(AbortSignal));
  });
  it('finds Turkish province names and opens the actual selection', async () => {
    render(<App/>); await screen.findByRole('heading', { name: 'Aether dünyası' });
    const input = screen.getByRole('searchbox', { name: 'Bölge ara' });
    fireEvent.change(input, { target: { value: 'gümüş' } }); fireEvent.keyDown(input, { key: 'Enter' });
    await screen.findByRole('heading', { name: 'Gümüşsırt' });
    expect((input as HTMLInputElement).value).toBe('');
  });
  it('shows physical water and terrain, switches political layers and opens the large atlas',async()=>{
    render(<App/>);await screen.findByRole('heading',{name:'Aether dünyası'});
    expect(screen.getByRole('button',{name:'Arazi'}).getAttribute('aria-pressed')).toBe('true');
    for(const lake of ['Sarnıç Gölü','Duru Göl','Saklı Göl'])expect(screen.getByRole('img',{name:lake})).toBeTruthy();
    fireEvent.click(screen.getByRole('button',{name:'Siyasi'}));expect(screen.getByRole('button',{name:'Siyasi'}).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button',{name:'Haritayı büyüt'}));
    const dialog=screen.getByRole('dialog',{name:'Geniş dünya haritası'});
    expect(within(dialog).getByRole('group',{name:/36 bölgeli/})).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button',{name:'Adlar'}));expect(within(dialog).getByRole('button',{name:'Adlar'}).getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(within(dialog).getByRole('button',{name:'Haritayı kapat'}));expect(screen.queryByRole('dialog',{name:'Geniş dünya haritası'})).toBeNull();
  });
  it('shows a retryable server failure instead of fictional world data', async () => {
    mocked.world.mockRejectedValue(new Error('Bağlantı kesildi'));
    render(<App/>); await screen.findByRole('heading', { name: 'Dünyaya ulaşılamadı' });
    expect(screen.queryByRole('group', { name: /36 bölgeli/ })).toBeNull();
    mocked.world.mockResolvedValue(world); fireEvent.click(screen.getByRole('button', { name: 'Tekrar dene' }));
    await screen.findByRole('heading', { name: 'Aether dünyası' });
  });
  it('renders only the implemented world, chronicle and economy modules', async () => {
    render(<App/>); await screen.findByRole('heading', { name: 'Aether dünyası' });
    const nav = screen.getByRole('navigation', { name: 'Ana gezinme' });
    expect(within(nav).getAllByRole('button').map(b => b.textContent)).toEqual(['Dünya atlası', 'Dünya kroniği', 'Hazine ve pazar', 'Kuruluşlar', 'Yerel siyaset', 'Devlet siyaseti']);
  });
  it('preserves an idempotency key on retry, reports errors and submits the selected start path', async () => {
    mocked.createCharacter.mockRejectedValueOnce(new Error('Yanıt alınamadı')).mockResolvedValueOnce({});
    const done = vi.fn().mockResolvedValue(undefined);
    render(<CharacterDialog world={world} close={vi.fn()} onDone={done}/>);
    fireEvent.change(screen.getByLabelText('Karakter adı'), { target: { value: 'Derya Yalın' } });
    fireEvent.change(screen.getByLabelText('Başlangıç yolu'), { target: { value: 'stateless' } });
    const submit = screen.getByRole('button', { name: 'Dünyaya katıl' });
    fireEvent.click(submit); await screen.findByRole('alert');
    expect(done).not.toHaveBeenCalled();
    fireEvent.click(submit); await waitFor(() => expect(done).toHaveBeenCalledOnce());
    expect(mocked.createCharacter.mock.calls[0][0]).toMatchObject({ name: 'Derya Yalın', startPath: 'stateless' });
    expect(mocked.createCharacter.mock.calls[0][1]).toBe(mocked.createCharacter.mock.calls[1][1]);
  });
  it('restricts settlement options to the selected independent path', () => {
    render(<CharacterDialog world={world} close={vi.fn()} onDone={vi.fn()}/>);
    fireEvent.change(screen.getByLabelText('Başlangıç yolu'), { target: { value: 'independent' } });
    const options = within(screen.getByLabelText('Başlangıç yerleşimi')).getAllByRole('option');
    expect(options).toHaveLength(16);
    expect(options.every(o => !o.textContent?.includes('Veyra Birliği'))).toBe(true);
  });
});
