import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import type { MeDto, WorldDto } from '@aether/shared';
import type { EconomyDto, MarketDto, MarketOrderDto } from '@aether/shared/economy';
import { api } from './api';
import { Modal } from './Dialogs';
import { ProductionPanel } from './ProductionPanel';
import {WorkPanel} from './WorkPanel';
export type EconomyTab='work'|'assets'|'market'|'production';

const units = (value: string) => BigInt(value).toLocaleString('tr-TR');
const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'İşlem tamamlanamadı.';
const statusLabel = { open: 'Açık', filled: 'Tamamlandı', cancelled: 'İptal edildi' };
const kindLabel: Record<string, string> = { civic:'Kamu bütçesi', organization:'Ortak kasa', procurement: 'Tedarik teslimatı', issuance: 'Sistem tahsisi', transfer: 'Para transferi', trade: 'Pazar alışverişi' };
export type RunCommand = (fingerprint: string, send: (key: string) => Promise<unknown>, success: string) => Promise<boolean>;

function TransferForm({ economy, busy, run }: { economy: EconomyDto; busy: boolean; run: RunCommand }) {
  const [kind, setKind] = useState<'money' | 'stock'>('money');
  const [query, setQuery] = useState('');
  const [recipients, setRecipients] = useState<Awaited<ReturnType<typeof api.recipients>>['characters']>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      api.recipients(query, controller.signal).then(result => { if (!controller.signal.aborted) { setRecipients(result.characters); setError(''); setLoading(false); } }).catch(error => { if (!controller.signal.aborted) { setError(errorMessage(error)); setLoading(false); } });
    }, 200);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query]);
  const available = economy.inventory.filter(i => BigInt(i.available) > 0n);
  const choices = kind === 'money' ? recipients : recipients.filter(r => r.settlementId === economy.settlementId);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const recipientId = String(data.get('recipient'));
    const amount = String(data.get('amount'));
    const payload = kind === 'money' ? { recipientId, amount } : { recipientId, itemId: String(data.get('item')), quantity: amount };
    const ok = await run(JSON.stringify({ kind, payload }), key => kind === 'money' ? api.transferMoney({ recipientId, amount }, key) : api.transferStock({ recipientId, itemId: String(data.get('item')), quantity: amount }, key), kind === 'money' ? 'Para transferi kaydedildi.' : 'Ürün teslim edildi.');
    if (ok) (form.elements.namedItem('amount') as HTMLInputElement).value = '';
  }
  return <section className="economy-section"><h2>Aktarım yap</h2><p className="muted">Para aynı dünyadaki aktif karakterlere, ürünler aynı yerleşimdeki karakterlere aktarılır.</p>
    <form onSubmit={submit}><fieldset disabled={busy}><legend className="sr-only">Aktarım bilgileri</legend>
      <label>Aktarım türü<select value={kind} onChange={e => setKind(e.target.value as 'money' | 'stock')}><option value="money">Para</option><option value="stock">Ürün</option></select></label>
      <label>Alıcı ara<input type="search" value={query} maxLength={40} onChange={e => { setQuery(e.target.value); setLoading(true); }} placeholder="Karakter adı veya tam kimliği" /></label>
      <label>Alıcı<select name="recipient" key={`${kind}:${query}`} defaultValue="" required><option value="" disabled>{loading ? 'Karakterler aranıyor…' : 'Karakter seç'}</option>{choices.map(r => <option key={r.id} value={r.id}>{r.name}{r.isNpc ? ' · NPC' : ''} · {r.id.slice(0,8)}</option>)}</select></label>
      {error && <p className="error" role="alert">{error}</p>}{!loading && !choices.length && <p className="muted">Bu aramada uygun alıcı bulunamadı.</p>}
      {kind === 'stock' && <label>Ürün<select name="item" defaultValue="" required><option value="" disabled>Ürün seç</option>{available.map(i => <option value={i.itemId} key={i.itemId}>{i.name} · {units(i.available)} kullanılabilir</option>)}</select></label>}
      <label>{kind === 'money' ? 'Tutar (birim)' : 'Adet'}<input name="amount" inputMode="numeric" pattern="[1-9][0-9]*" maxLength={19} required placeholder="Pozitif tam sayı" /></label>
      <button className="primary" disabled={busy || loading || !choices.length || (kind === 'stock' ? !available.length : BigInt(economy.balance) === 0n)}>{busy ? 'Kaydediliyor…' : 'Aktarımı kaydet'}</button>
    </fieldset></form>
  </section>;
}
function SellForm({ economy, busy, run }: { economy: EconomyDto; busy: boolean; run: RunCommand }) {
  const [quantity, setQuantity] = useState('');
  const [price, setPrice] = useState('');
  const available = economy.inventory.filter(i => BigInt(i.available) > 0n);
  const total = /^[1-9][0-9]{0,18}$/.test(quantity) && /^[1-9][0-9]{0,18}$/.test(price) ? (BigInt(quantity) * BigInt(price)).toString() : null;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const data = new FormData(event.currentTarget);
    const payload = { itemId: String(data.get('item')), quantity, unitPrice: price };
    const ok = await run(`sell:${JSON.stringify(payload)}`, key => api.sell(payload, key), 'Satış emri açıldı; ürünler satış için ayrıldı.');
    if (ok) { setQuantity(''); setPrice(''); }
  }
  return <section className="economy-section"><h2>Satış emri aç</h2><p className="muted">Emir bütünüyle satın alınır. Açık kaldığı sürece bu malları başka bir işlemde kullanamazsın.</p>
    {!available.length ? <p>Satışa ayrılabilecek ürünün yok.</p> : <form onSubmit={submit}><fieldset disabled={busy}><legend className="sr-only">Satış emri bilgileri</legend>
      <label>Satılacak ürün<select name="item" required>{available.map(i => <option key={i.itemId} value={i.itemId}>{i.name} · {units(i.available)} kullanılabilir</option>)}</select></label>
      <div className="form-columns"><label>Miktar<input inputMode="numeric" pattern="[1-9][0-9]*" maxLength={19} required value={quantity} onChange={e => setQuantity(e.target.value)} /></label><label>Birim fiyat<input inputMode="numeric" pattern="[1-9][0-9]*" maxLength={19} required value={price} onChange={e => setPrice(e.target.value)} /></label></div>
      <p className="order-total">Toplam satış bedeli <strong>{total ? `${units(total)} birim` : '—'}</strong></p><button className="primary" disabled={busy}>{busy ? 'Kaydediliyor…' : 'Satışa koy'}</button>
    </fieldset></form>}
  </section>;
}
function EconomyWorkspace({ characterId, characterName, world,initialTab }: { characterId: string; characterName: string; world: WorldDto;initialTab:EconomyTab }) {
  const [economy, setEconomy] = useState<EconomyDto | null>(null);
  const [market, setMarket] = useState<MarketDto | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<EconomyTab>(initialTab);
  const [confirm, setConfirm] = useState<MarketOrderDto | null>(null);
  const command = useRef<{ fingerprint: string; key: string } | null>(null);
  const inFlight = useRef(false);
  const requestSequence = useRef(0);
  const refresh = useCallback(async () => {
    const sequence = ++requestSequence.current;
    const [nextEconomy, nextMarket] = await Promise.all([api.economy(), api.market()]);
    if (sequence === requestSequence.current) { setEconomy(nextEconomy); setMarket(nextMarket); }
  }, []);
  useEffect(() => {
    let active = true;
    Promise.all([api.economy(), api.market()]).then(([nextEconomy,nextMarket]) => { if (active) { setEconomy(nextEconomy); setMarket(nextMarket); } }).catch(error => { if (active) setError(errorMessage(error)); }).finally(() => { if (active) setLoading(false); });
    const poll = setInterval(() => { if (document.visibilityState === 'visible' && !inFlight.current) void refresh().catch(error => setError(errorMessage(error))); }, 15000);
    return () => { active = false; clearInterval(poll); };
  }, [refresh]);
  const run: RunCommand = async (fingerprint, send, success) => {
    if (inFlight.current) return false;
    inFlight.current = true; setBusy(true); setError(''); setNotice('');
    if (command.current?.fingerprint !== fingerprint) command.current = { fingerprint, key: crypto.randomUUID() };
    try { await send(command.current!.key); await refresh(); command.current = null; setNotice(success); return true; }
    catch (error) { setError(errorMessage(error)); return false; }
    finally { inFlight.current = false; setBusy(false); }
  };
  const settlement = world.settlements.find(s => s.id === economy?.settlementId);
  if (loading) return <div className="empty-state" role="status">Hazine ve pazar kayıtları okunuyor…</div>;
  if (!economy || !market) return <div className="empty-state"><h1>Ekonomi kaydı açılamadı</h1><p className="error" role="alert">{error}</p><button onClick={() => { setError(''); void refresh().catch(error => setError(errorMessage(error))); }}>Tekrar dene</button></div>;
  return <div className="economy-view"><div className="economy-heading"><div><p className="eyebrow">{characterName} · {settlement?.name}</p><h1>Hazine ve pazar</h1></div><div className="wallet-balance"><span>Bakiyen</span><strong>{units(economy.balance)} <small>birim</small></strong></div></div>
    <div className="economy-tabs"><div className="segments"><button aria-pressed={tab === 'work'} onClick={() => setTab('work')}>Çalış ve kazan</button><button aria-pressed={tab === 'assets'} onClick={() => setTab('assets')}>Varlıklarım</button><button aria-pressed={tab === 'market'} onClick={() => setTab('market')}>Yerel pazar</button><button aria-pressed={tab === 'production'} onClick={() => setTab('production')}>Üretim</button></div><button disabled={busy} onClick={() => { setError(''); void refresh().catch(error => setError(errorMessage(error))); }}>Yenile</button></div>
    {error && <p className="error" role="alert">{error}</p>}{notice && <p className="economy-notice" role="status">{notice}</p>}
    {tab==='work'?<WorkPanel economy={economy} busy={busy} run={run} onChanged={refresh} openProduction={()=>setTab('production')} openMarket={()=>setTab('market')}/>:tab === 'assets' ? <><section className="economy-section"><h2>Yerleşimdeki stokların</h2><div className="table-scroll"><table className="economy-table"><thead><tr><th>Ürün</th><th>Toplam</th><th>Ayrılan</th><th>Kullanılabilir</th><th>Beklenen çıktı</th></tr></thead><tbody>{economy.inventory.map(i => <tr key={i.itemId}><th scope="row">{i.name}</th><td>{units(i.quantity)}</td><td>{units(i.reserved)}</td><td>{units(i.available)}</td><td>{units(i.incoming)}</td></tr>)}</tbody></table></div><p className="table-note">Beklenen çıktı, iş tamamlanana kadar kullanılabilir stok sayılmaz. Varlıklar bu karaktere aittir; yeni karaktere otomatik aktarılmaz.</p><p className="table-note">Aktarım alıcı kimliğin: <code className="character-id">{characterId}</code></p></section>
      <TransferForm economy={economy} busy={busy} run={run}/>
      <section className="economy-section"><h2>Para hareketleri</h2>{!economy.history.length ? <p className="muted">Henüz kayıtlı para hareketi yok.</p> : <div className="table-scroll"><table className="economy-table"><thead><tr><th>İşlem</th><th>Karşı taraf</th><th>Değişim</th></tr></thead><tbody>{economy.history.map(h => <tr key={h.id}><th scope="row">{kindLabel[h.kind] ?? h.kind}<small>{new Date(h.occurredAt).toLocaleString('tr-TR')}</small></th><td>{h.counterparty ?? 'Sistem kaynağı'}</td><td className={BigInt(h.delta) < 0n ? 'amount-debit' : 'amount-credit'}>{BigInt(h.delta) > 0n ? '+' : ''}{units(h.delta)}</td></tr>)}</tbody></table></div>}<p className="table-note">Son 50 para hareketi. Bu kayıtlar yalnızca sana gösterilir.</p></section>
    </> : tab==='production'?<ProductionPanel economy={economy} busy={busy} run={run} onChanged={refresh}/>:<><section className="economy-section"><h2>{settlement?.name} pazarı</h2><p className="market-tax-note">Yerel pazar vergisi %{(market.taxRateBps??0)/100}. Vergi satıcının payından düşülür; alıcı toplam satış bedelini öder. Alışveriş anındaki oran uygulanır.</p><p className="muted">Aynı yerleşimde teslim edilen açık emirler. Fiyatları satıcılar belirler.</p>{!market.orders.length ? <p>Bu yerleşimde henüz açık satış emri yok.</p> : <div className="table-scroll"><table className="economy-table"><thead><tr><th>Ürün / satıcı</th><th>Adet</th><th>Birim fiyat</th><th>Toplam</th><th><span className="sr-only">İşlem</span></th></tr></thead><tbody>{market.orders.map(order => <tr key={order.id}><th scope="row">{order.itemName}<small>{order.sellerName}{order.isNpc && <span className="npc-badge">NPC</span>}</small></th><td>{units(order.quantity)}</td><td>{units(order.unitPrice)}</td><td>{units(order.totalPrice)}</td><td>{order.sellerId === characterId ? <small>Senin emrin</small> : <button disabled={busy || BigInt(economy.balance) < BigInt(order.totalPrice)} title={BigInt(economy.balance) < BigInt(order.totalPrice) ? 'Bakiye yetersiz' : undefined} onClick={() => setConfirm(order)}>Satın al</button>}</td></tr>)}</tbody></table></div>}<p className="table-note">En eski 100 açık emir gösterilir. Satın alma sırasında fiyat, rezervasyon ve bakiye sunucuda yeniden kontrol edilir.</p></section>
      <SellForm economy={economy} busy={busy} run={run}/>
      <section className="economy-section"><h2>Satış emirlerin</h2>{!market.myOrders.length ? <p className="muted">Henüz satış emri açmadın.</p> : <div className="table-scroll"><table className="economy-table"><thead><tr><th>Ürün</th><th>Adet</th><th>Durum</th><th><span className="sr-only">İşlem</span></th></tr></thead><tbody>{market.myOrders.map(order => <tr key={order.id}><th scope="row">{order.itemName}</th><td>{units(order.quantity)}</td><td>{statusLabel[order.status]}</td><td>{order.status === 'open' && <button disabled={busy} onClick={() => void run(`cancel:${order.id}`, key => api.cancelOrder(order.id,key), 'Emir iptal edildi; ürünler serbest bırakıldı.')}>İptal et</button>}</td></tr>)}</tbody></table></div>}<p className="table-note">Son 50 satış emrin.</p></section>
    </>}
    {confirm && <Modal title="Alışverişi onayla" close={() => { if (!busy) setConfirm(null); }}><p className="dialog-intro">{confirm.sellerName} adlı satıcıdan {units(confirm.quantity)} adet {confirm.itemName.toLocaleLowerCase('tr')} alacaksın. Toplam <strong>{units(confirm.totalPrice)} birim</strong> bakiyenden düşülecek; ürünler bu yerleşimdeki stoklarına eklenecek.</p>{!!market.taxRateBps&&<p>Kamu payı: {units((BigInt(confirm.totalPrice)*BigInt(market.taxRateBps)/10000n).toString())} birim. Satıcının net payı: {units((BigInt(confirm.totalPrice)-BigInt(confirm.totalPrice)*BigInt(market.taxRateBps)/10000n).toString())} birim.</p>}{error && <p className="error" role="alert">{error}</p>}<button className="primary full" disabled={busy} onClick={async () => { const ok = await run(`buy:${confirm.id}`, key => api.buy(confirm.id,key), 'Alışveriş tamamlandı; para ve stok kayıtları güncellendi.'); if (ok) setConfirm(null); }}>{busy ? 'Kaydediliyor…' : 'Satın almayı onayla'}</button></Modal>}
  </div>;
}
export function EconomyView({ me, world, openAuth, openCreate,initialTab='assets' }: { me: MeDto | null; world: WorldDto; openAuth: () => void; openCreate: () => void;initialTab?:EconomyTab }) {
  if (!me) return <div className="empty-state"><p className="eyebrow">KARAKTERİNİN VARLIKLARI</p><h1>Hazine ve pazar</h1><p>Bakiyeni ve stoklarını görmek için giriş yap.</p><button className="primary" onClick={openAuth}>Giriş yap veya kayıt ol</button></div>;
  if (!me.character) return <div className="empty-state"><h1>Önce karakterini oluştur</h1><p>Hazine ve stoklar aktif karakterine bağlıdır.</p><button className="primary" onClick={openCreate}>Karakter oluştur</button></div>;
  return <EconomyWorkspace key={`${me.character.id}:${me.character.settlementId}:${initialTab}`} initialTab={initialTab} characterId={me.character.id} characterName={me.character.name} world={world}/>;
}
