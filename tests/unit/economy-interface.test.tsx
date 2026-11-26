// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { EconomyView } from '../../apps/web/src/EconomyView';
import { ITEM_CATALOG, type EconomyDto, type MarketDto } from '@aether/shared/economy';
import type { MeDto, WorldDto } from '@aether/shared';
const mocked = vi.hoisted(() => ({ economy: vi.fn(), market: vi.fn(), recipients: vi.fn(), transferMoney: vi.fn(), transferStock: vi.fn(), sell: vi.fn(), buy: vi.fn(), cancelOrder: vi.fn() }));
vi.mock('../../apps/web/src/api', () => ({ api: mocked }));
const actorId='30000000-0000-4000-8000-000000000001', recipientId='30000000-0000-4000-8000-000000000002', settlementId='40000000-0000-4000-8000-000000000001', orderId='50000000-0000-4000-8000-000000000001';
const me: MeDto={ player:{ id:actorId,name:'Oyuncu' },character:{ id:actorId,name:'Derya',status:'active',settlementId,startPath:'stateless',birthGameSeconds:0,citizenshipId:null,skills:[] } };
const world={ settlements:[{ id:settlementId,name:'Koru Köyü' }] } as WorldDto;
const initial: EconomyDto={ characterId:actorId,settlementId,balance:'9007199254740993',currency:'birim',inventory:[{ itemId:ITEM_CATALOG[0].id,name:'Tahıl',quantity:'5',reserved:'1',available:'4',incoming:'0' }],history:[] };
const market: MarketDto={ settlementId,orders:[{ id:orderId,sellerId:recipientId,sellerName:'Aren',isNpc:true,itemId:ITEM_CATALOG[0].id,itemName:'Tahıl',quantity:'2',unitPrice:'7',totalPrice:'14',status:'open',createdAt:'2026-11-24T00:00:00Z' }],myOrders:[] };
beforeAll(() => { HTMLDialogElement.prototype.showModal=function(){ this.open=true; }; HTMLDialogElement.prototype.close=function(){ this.open=false; }; });
beforeEach(() => {
  vi.resetAllMocks(); mocked.economy.mockResolvedValue(structuredClone(initial)); mocked.market.mockResolvedValue(structuredClone(market));
  mocked.recipients.mockResolvedValue({ characters:[{ id:recipientId,name:'Aren',isNpc:true,settlementId },{ id:'remote',name:'Uzak Gezgin',isNpc:false,settlementId:'remote' }] });
  mocked.transferMoney.mockResolvedValue({}); mocked.transferStock.mockResolvedValue({}); mocked.sell.mockResolvedValue({}); mocked.buy.mockResolvedValue({}); mocked.cancelOrder.mockResolvedValue({});
});
afterEach(cleanup);
const show=()=>render(<EconomyView me={me} world={world} openAuth={vi.fn()} openCreate={vi.fn()}/>);
async function marketTab() { await screen.findByRole('heading',{ name:'Hazine ve pazar' }); fireEvent.click(screen.getByRole('button',{ name:'Yerel pazar' })); }
describe('real economic controls (DOM verification)', () => {
  it('discards the old local market and warehouse when the same character arrives elsewhere',async()=>{
    const destination='40000000-0000-4000-8000-000000000002',updatedWorld={settlements:[...world.settlements,{id:destination,name:'Yeni Liman'}]} as WorldDto;
    const view=render(<EconomyView me={me} world={updatedWorld} openAuth={vi.fn()} openCreate={vi.fn()}/>);await screen.findByText('9.007.199.254.740.993');
    mocked.economy.mockResolvedValue({...initial,settlementId:destination,balance:'7',inventory:initial.inventory.map(i=>({...i,quantity:'3',reserved:'0',available:'3'}))});mocked.market.mockResolvedValue({settlementId:destination,orders:[],myOrders:[]});
    view.rerender(<EconomyView me={{...me,character:{...me.character!,settlementId:destination}}} world={updatedWorld} openAuth={vi.fn()} openCreate={vi.fn()}/>);
    await screen.findByRole('row',{name:'Tahıl 3 0 3 0'});expect(mocked.economy).toHaveBeenCalledTimes(2);expect(screen.queryByText('9.007.199.254.740.993')).toBeNull();expect(screen.getByText('Derya · Yeni Liman')).toBeTruthy();
  });
  it('gates private data for visitors and accounts without a character', () => {
    const { rerender }=render(<EconomyView me={null} world={world} openAuth={vi.fn()} openCreate={vi.fn()}/>); expect(mocked.economy).not.toHaveBeenCalled();
    expect(screen.getByRole('button',{ name:'Giriş yap veya kayıt ol' })).toBeTruthy();
    rerender(<EconomyView me={{...me,character:null}} world={world} openAuth={vi.fn()} openCreate={vi.fn()}/>); expect(screen.getByRole('button',{ name:'Karakter oluştur' })).toBeTruthy(); expect(mocked.economy).not.toHaveBeenCalled();
  });
  it('displays large balances exactly and distinguishes held from available inventory', async () => {
    show(); await screen.findByText('9.007.199.254.740.993');
    const row=screen.getByRole('row',{ name:'Tahıl 5 1 4 0' }); expect(within(row).getAllByRole('cell').map(cell=>cell.textContent)).toEqual(['5','1','4','0']);
  });
  it('retains a transfer operation key after a network failure and refreshes after success', async () => {
    mocked.transferMoney.mockRejectedValueOnce(new Error('Yanıt alınamadı')).mockResolvedValueOnce({}); show();
    await screen.findByRole('option',{ name:/^Aren · NPC/ }); fireEvent.change(screen.getByLabelText('Alıcı'),{target:{value:recipientId}}); fireEvent.change(screen.getByLabelText('Tutar (birim)'),{target:{value:'10'}});
    fireEvent.click(screen.getByRole('button',{name:'Aktarımı kaydet'})); await screen.findByRole('alert');
    fireEvent.click(screen.getByRole('button',{name:'Aktarımı kaydet'})); await screen.findByText('Para transferi kaydedildi.');
    expect(mocked.transferMoney.mock.calls[0][0]).toEqual({recipientId,amount:'10'}); expect(mocked.transferMoney.mock.calls[0][1]).toBe(mocked.transferMoney.mock.calls[1][1]); expect(mocked.economy).toHaveBeenCalledTimes(2);
  });
  it('limits goods recipients to the current settlement and submits string quantities', async () => {
    show(); await screen.findByRole('option',{name:/^Aren · NPC/}); fireEvent.change(screen.getByLabelText('Aktarım türü'),{target:{value:'stock'}});
    expect(screen.queryByRole('option',{name:/^Uzak Gezgin/})).toBeNull();
    fireEvent.change(screen.getByLabelText('Alıcı'),{target:{value:recipientId}}); fireEvent.change(screen.getByLabelText('Ürün'),{target:{value:ITEM_CATALOG[0].id}}); fireEvent.change(screen.getByLabelText('Adet'),{target:{value:'2'}});
    fireEvent.click(screen.getByRole('button',{name:'Aktarımı kaydet'})); await screen.findByText('Ürün teslim edildi.'); expect(mocked.transferStock.mock.calls[0][0]).toEqual({recipientId,itemId:ITEM_CATALOG[0].id,quantity:'2'});
  });
  it('submits a real sell order with the exact quantity and unit price', async () => {
    show(); await marketTab(); fireEvent.change(screen.getByLabelText('Miktar'),{target:{value:'2'}}); fireEvent.change(screen.getByLabelText('Birim fiyat'),{target:{value:'7'}});
    expect(screen.getByText('14 birim')).toBeTruthy(); fireEvent.click(screen.getByRole('button',{name:'Satışa koy'})); await screen.findByText('Satış emri açıldı; ürünler satış için ayrıldı.');
    expect(mocked.sell.mock.calls[0][0]).toEqual({itemId:ITEM_CATALOG[0].id,quantity:'2',unitPrice:'7'});
  });
  it('requires purchase confirmation and leaves a retryable error when the order is stale', async () => {
    mocked.buy.mockRejectedValueOnce(new Error('Satış emri artık açık değil.')).mockResolvedValueOnce({}); show(); await marketTab();
    fireEvent.click(screen.getByRole('button',{name:'Satın al'})); const dialog=screen.getByRole('dialog'); expect(mocked.buy).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button',{name:'Satın almayı onayla'})); await waitFor(()=>expect(screen.getAllByRole('alert')).toHaveLength(2));
    expect(screen.getByRole('dialog')).toBeTruthy(); fireEvent.click(within(dialog).getByRole('button',{name:'Satın almayı onayla'})); await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull());
    expect(mocked.buy.mock.calls[0][0]).toBe(orderId); expect(mocked.buy.mock.calls[0][1]).toBe(mocked.buy.mock.calls[1][1]);
  });
  it('cancels an owned open order through the server', async () => {
    mocked.market.mockResolvedValue({ ...market,orders:[],myOrders:[{...market.orders[0],sellerId:actorId}] }); show(); await marketTab();
    fireEvent.click(screen.getByRole('button',{name:'İptal et'})); await screen.findByText('Emir iptal edildi; ürünler serbest bırakıldı.'); expect(mocked.cancelOrder.mock.calls[0][0]).toBe(orderId);
  });
  it('shows empty assets honestly and disables unaffordable transactions', async () => {
    mocked.economy.mockResolvedValue({...initial,balance:'0',inventory:initial.inventory.map(i=>({...i,quantity:'0',reserved:'0',available:'0'}))}); show(); await screen.findByRole('option',{name:/^Aren · NPC/});
    expect((screen.getByRole('button',{name:'Aktarımı kaydet'}) as HTMLButtonElement).disabled).toBe(true); await marketTab();
    expect(screen.getByText('Satışa ayrılabilecek ürünün yok.')).toBeTruthy(); expect((screen.getByRole('button',{name:'Satın al'}) as HTMLButtonElement).disabled).toBe(true);
  });
  it('surfaces a retryable economic API failure without displaying a fabricated wallet', async () => {
    mocked.economy.mockRejectedValueOnce(new Error('Ekonomi kaydı eksik.')); show(); await screen.findByRole('heading',{name:'Ekonomi kaydı açılamadı'});
    expect(screen.queryByText('Bakiyen')).toBeNull(); fireEvent.click(screen.getByRole('button',{name:'Tekrar dene'})); await screen.findByRole('heading',{name:'Hazine ve pazar'});
  });
});
