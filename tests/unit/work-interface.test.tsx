// @vitest-environment jsdom
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {WorkPanel} from '../../apps/web/src/WorkPanel';
import {PlayerActions} from '../../apps/web/src/PlayerActions';
import type {RunCommand} from '../../apps/web/src/EconomyView';
import type {EconomyDto} from '@aether/shared/economy';
import type {WorkDto} from '@aether/shared/work';
import type {ProductionDto} from '@aether/shared/production';
import type {MeDto,WorldDto} from '@aether/shared';
import {ITEM_CATALOG} from '@aether/shared/economy';
import {PRODUCTION_RECIPES} from '@aether/shared/production';
const mocked=vi.hoisted(()=>({work:vi.fn(),production:vi.fn(),startProduction:vi.fn(),deliverWork:vi.fn()}));
vi.mock('../../apps/web/src/api',()=>({api:mocked}));
const grain=ITEM_CATALOG[0].id,recipe=PRODUCTION_RECIPES.find(r=>r.id==='gather-grain')!;
const economy:EconomyDto={characterId:'actor',settlementId:'town',balance:'0',currency:'birim',inventory:ITEM_CATALOG.map(i=>({itemId:i.id,name:i.name,quantity:'0',reserved:'0',available:'0',incoming:'0'})),history:[]};
const work:WorkDto={characterId:'actor',settlementId:'town',buyerName:'Yerel Tedarikçi',initialBudget:'100',remainingBudget:'100',orders:[{id:'order',itemId:grain,itemName:'Tahıl',unitPrice:'5',target:'20',delivered:'0',remaining:'20'}],deliveries:[]};
const production:ProductionDto={characterId:'actor',serverNow:'2026-11-24T12:00:00Z',speed:4,site:{id:'site',name:'Ortak alan',capacity:2,occupied:0},recipes:[{...recipe,canStart:true,unavailableReason:null,sourceAvailable:'100'}],jobs:[]};
const run=vi.fn<RunCommand>(),changed=vi.fn<()=>Promise<void>>(),openProduction=vi.fn(),openMarket=vi.fn();
beforeEach(()=>{vi.resetAllMocks();mocked.work.mockResolvedValue(structuredClone(work));mocked.production.mockResolvedValue(structuredClone(production));mocked.startProduction.mockResolvedValue({jobId:'job'});mocked.deliverWork.mockResolvedValue({deliveryId:'delivery'});run.mockImplementation(async(_fingerprint,send)=>{await send('operation-key');return true;});changed.mockResolvedValue(undefined);});
afterEach(cleanup);
const show=(assets=economy)=>render(<WorkPanel economy={assets} busy={false} run={run} onChanged={changed} openProduction={openProduction} openMarket={openMarket}/>);
describe('first earnings use actual commands and server results',()=>{
  it('offers one-click local gathering with a visible finite budget and no fake starting balance',async()=>{show();await screen.findByText('100 / 100 birim');expect(screen.getByText('5 birim / adet')).toBeTruthy();fireEvent.click(screen.getByRole('button',{name:'Toplamaya başla: Tahıl'}));await waitFor(()=>expect(mocked.startProduction).toHaveBeenCalledWith({siteId:'site',recipeId:'gather-grain',batches:'1'},'operation-key'));expect(mocked.deliverWork).not.toHaveBeenCalled();});
  it('delivers only available material and rereads the actual server payment record',async()=>{const assets={...economy,inventory:economy.inventory.map(i=>({...i,quantity:i.itemId===grain?'1':'0',available:i.itemId===grain?'1':'0'}))};show(assets);await screen.findByText('İlk kazancın');mocked.work.mockResolvedValue({...work,remainingBudget:'95',deliveries:[{id:'delivery',itemName:'Tahıl',quantity:'1',payment:'5',createdAt:'2026-11-24T12:00:00Z'}]});fireEvent.click(screen.getByRole('button',{name:'1 adet teslim et'}));await screen.findByRole('heading',{name:'Teslimatların'});expect(mocked.deliverWork).toHaveBeenCalledWith('order',{quantity:'1'},'operation-key');expect(screen.getByText('+5 birim')).toBeTruthy();});
  it('does not deliver inventory reserved for another action',async()=>{show({...economy,inventory:economy.inventory.map(i=>({...i,quantity:'1',reserved:'1',available:'0'}))});await screen.findByText('İlk kazancın');expect(screen.queryByRole('button',{name:'1 adet teslim et'})).toBeNull();});
  it('keeps elapsed production waiting for the server instead of pretending an output exists',async()=>{mocked.production.mockResolvedValue({...production,recipes:[{...production.recipes[0],canStart:false,unavailableReason:'Devam eden üretimin var.'}],jobs:[{id:'job',recipeId:recipe.id,recipeVersion:1,name:recipe.name,batches:'1',status:'running',startedAt:'2026-11-24T11:55:00Z',dueAt:'2026-11-24T11:59:00Z',finishedAt:null,inputs:[],outputs:recipe.outputs,attempts:0,lastErrorCode:null,nextAttemptAt:'2026-11-24T11:59:00Z'}]});show();await screen.findByText('Süre doldu; sunucunun çıktıyı kaydetmesi bekleniyor.');expect(screen.queryByRole('button',{name:'1 adet teslim et'})).toBeNull();expect((screen.getByRole('button',{name:'Toplamaya başla: Tahıl'}) as HTMLButtonElement).disabled).toBe(true);});
  it('shows exhausted shared demand honestly and provides a working market entry',async()=>{mocked.work.mockResolvedValue({...work,remainingBudget:'0',orders:[{...work.orders[0],delivered:'20',remaining:'0'}]});show();await screen.findByText(/Bu alım programının bütçesi tükendi/);expect((screen.getByRole('button',{name:'Toplamaya başla: Tahıl'}) as HTMLButtonElement).disabled).toBe(true);fireEvent.click(screen.getByRole('button',{name:'Pazarı aç'}));expect(openMarket).toHaveBeenCalledOnce();});
  it('retries a real API failure without inventing a local contract',async()=>{mocked.work.mockRejectedValueOnce(new Error('Alım kayıtları okunamadı.'));show();await screen.findByRole('alert');expect(screen.queryByText('100 / 100 birim')).toBeNull();fireEvent.click(screen.getByRole('button',{name:'Tekrar dene'}));await screen.findByText('100 / 100 birim');});
});
describe('visible entry into playable actions',()=>{
  const world={settlements:[{id:'town',name:'Koru Köyü'}]} as WorldDto;
  const me:MeDto={player:{id:'player',name:'Oyuncu'},character:{id:'actor',name:'Derya',status:'active',settlementId:'town',startPath:'stateless',birthGameSeconds:0,citizenshipId:null,skills:[]}};
  it('gives a visitor an actual registration/login entry',()=>{const auth=vi.fn();render(<PlayerActions me={null} world={world} openAuth={auth} openCreate={vi.fn()} openEconomy={vi.fn()}/>);fireEvent.click(screen.getByRole('button',{name:'Oynamaya başla'}));expect(auth).toHaveBeenCalledOnce();});
  it('gives an account without a character the creation action',()=>{const create=vi.fn();render(<PlayerActions me={{...me,character:null}} world={world} openAuth={vi.fn()} openCreate={create} openEconomy={vi.fn()}/>);fireEvent.click(screen.getByRole('button',{name:'Karakterini oluştur'}));expect(create).toHaveBeenCalledOnce();});
  it('routes an active character directly to work, production and market',()=>{const open=vi.fn();render(<PlayerActions me={me} world={world} openAuth={vi.fn()} openCreate={vi.fn()} openEconomy={open}/>);for(const name of ['Gelir kazan','Üret','Pazara git'])fireEvent.click(screen.getByRole('button',{name}));expect(open.mock.calls.map(c=>c[0])).toEqual(['work','production','market']);});
});
