import {AtlasEconomy} from './AtlasEconomy';
import type {WorldActivityDto} from '@aether/shared/civic';
import {lazy,Suspense,useCallback,useEffect,useRef,useState} from 'react';
import type { EventDto, MeDto, ProvinceDetailDto, WorldDto } from '@aether/shared';
import { formatCalendar } from '@aether/shared/clock';
import map from '../../../packages/shared/src/world-map.json';
import { api } from './api';
import { AuthDialog, CharacterDialog, RetireDialog } from './Dialogs';
import { WorldMapView } from './Map';
import { EconomyView,type EconomyTab } from './EconomyView';
import { LocalActivity } from './LocalActivity';
import { PlayerActions } from './PlayerActions';
import {TravelPanel} from './TravelPanel';
import type {TravelDto} from '@aether/shared/travel';

const StatePoliticsView=lazy(()=>import('./StatePoliticsView').then(module=>({default:module.StatePoliticsView})));
const CivicView=lazy(()=>import('./CivicView').then(module=>({default:module.CivicView})));
const OrganizationsView=lazy(()=>import('./OrganizationsView').then(module=>({default:module.OrganizationsView})));
const number = (n: number) => n.toLocaleString('tr-TR');
const message = (e: unknown) => e instanceof Error ? e.message : 'İşlem tamamlanamadı.';
const kindLabels = { city: 'Şehir', town: 'Kasaba', village: 'Köy' };
function Chronicle({ onSelect }: { onSelect: (id: string) => void }) {
  const [events, setEvents] = useState<EventDto[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = useCallback(async (before?: string) => {
    setLoading(true); setError('');
    try { const result = await api.events(before); setEvents(prev => before ? [...prev, ...result.items.filter(n => !prev.some(e => e.id === n.id))] : result.items); setCursor(result.nextCursor); }
    catch (e) { setError(message(e)); } finally { setLoading(false); }
  }, []);
  useEffect(() => {
    let active = true;
    api.events().then(result => { if (active) { setEvents(result.items); setCursor(result.nextCursor); } }).catch(e => { if (active) setError(message(e)); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  return <section className="chronicle-view"><div className="view-heading"><div><p className="eyebrow">DÜNYANIN HAFIZASI</p><h1>Dünya kroniği</h1></div><button type="button" onClick={() => void load()} disabled={loading}>Yenile</button></div><p className="intro">Sunucu tarafından doğrulanan olaylar. Her kayıt bu dünyanın kalıcı tarihinin bir parçasıdır.</p>
    {error && <p role="alert" className="error">{error}</p>}
    <ol className="chronicle-list">{events.map(event => <li key={event.id}><time>{formatCalendar(event.gameSeconds)}</time><div><span className="event-kind">{event.type.startsWith('npc.') ? 'NPC ekonomisi' : event.type.startsWith('character') ? 'Karakter' : (event.type.startsWith('state')||event.type.startsWith('civic.')) ? 'Siyaset' : 'Dünya'}</span><p>{event.title}</p>{event.correctionEventId && <small>Önceki bir kaydı düzelten olay.</small>}{event.provinceId && <button className="text-button" onClick={() => onSelect(event.provinceId!)}>Bölgeyi göster</button>}</div></li>)}</ol>
    {!loading && !events.length && !error && <p>Henüz kayıtlı olay yok.</p>}{loading && <p role="status">Kayıtlar okunuyor…</p>}{cursor && <button type="button" disabled={loading} onClick={() => void load(cursor)}>Daha eski kayıtlar</button>}
  </section>;
}
function ProvincePanel({ province, world, loading, error, onSelect, retry,openState }: { province: ProvinceDetailDto | null; world: WorldDto; loading: boolean; error: string; onSelect: (id: string) => void; retry: () => void;openState:(id:string)=>void }) {
  if (loading) return <div className="panel-body" role="status">Bölge kaydı okunuyor…</div>;
  if (error) return <div className="panel-body"><p className="error" role="alert">{error}</p><button onClick={retry}>Tekrar dene</button></div>;
  if (!province) return <div className="panel-body"><h2>Bir bölge seç</h2><p>Yerleşimleri, coğrafyayı ve bölgenin sakinlerini haritadan keşfet.</p></div>;
  const sovereign = world.states.find(s => s.id === province.sovereignId);
  const controller = world.states.find(s => s.id === province.controllerId);
  return <div className="panel-body"><p className="eyebrow">{province.terrain} BÖLGESİ</p><h2>{province.name}</h2><p className="region-affiliation"><span className="state-swatch" style={{ background: sovereign?.color ?? '#626c64' }}/>{sovereign?.name ?? 'Yerel topluluk'}</p>
    <dl className="facts"><div><dt>Nüfus</dt><dd>{number(province.population)}</dd></div><div><dt>Egemenlik</dt><dd>{sovereign?.name ?? 'Devlet egemenliği yok'}</dd></div><div><dt>Fiilî kontrol</dt><dd>{controller?.name ?? 'Yerel topluluk'}</dd></div><div><dt>Hak iddiası</dt><dd>{province.claims.length ? province.claims.map(c => c.name).join(', ') : 'Kayıtlı iddia yok'}</dd></div></dl>
    {sovereign&&<button onClick={()=>openState(sovereign.id)}>Devlet siyasetini aç</button>}
    <section className="panel-section"><h3>Yerleşimler</h3>{province.settlements.map(s => <div key={s.id} className="settlement-row"><span className="settlement-glyph" aria-hidden="true">⌂</span><div><strong>{s.name}</strong><small>{kindLabels[s.kind]}</small></div></div>)}</section>
    <section className="panel-section"><h3>Doğal ve yerel kaynaklar</h3><div className="resource-list">{province.resources.map(r => <span key={r}>{r}</span>)}</div></section>
    <section className="panel-section"><h3>Bölgedeki karakterler</h3>{province.npcs.length ? province.npcs.map(n => <div className="npc-row" key={n.id}><div><strong>{n.name}</strong><small>{n.role}</small></div><span className="npc-badge">NPC</span></div>) : <p className="muted">Kayıtlı önemli NPC yok.</p>}</section>
    <LocalActivity key={province.id} provinceId={province.id}/>
    <section className="panel-section"><h3>Komşu bölgeler</h3><div className="neighbor-list">{province.neighbors.map(n => <button key={n.id} onClick={() => onSelect(n.id)}>{n.name}</button>)}</div></section>
  </div>;
}
function CharacterPanel({ me, world, gameSeconds, openAuth, openCreate, openRetire, onSelect }: { me: MeDto | null; world: WorldDto; gameSeconds: number; openAuth: () => void; openCreate: () => void; openRetire: () => void; onSelect: (id: string) => void }) {
  const [history, setHistory] = useState<{ id: string; name: string; status: string }[]>([]);
  const [error, setError] = useState('');
  useEffect(() => { let current = true; if (me) api.history().then(result => { if (current) { setHistory(result.characters); setError(''); } }).catch(e => { if (current) setError(message(e)); }); return () => { current = false; }; }, [me]);
  if (!me) return <div className="panel-body welcome-panel"><div className="character-seal" aria-hidden="true">A</div><p className="eyebrow">HİKÂYEN HENÜZ YAZILMADI</p><h2>Dünyada yerini al.</h2><p>Bir yerleşim seç, karakterini oluştur ve İlk Çağ’ın sakinlerine katıl.</p><button className="primary full" onClick={openAuth}>Kayıt ol veya giriş yap</button></div>;
  const c = me.character;
  const settlement = world.settlements.find(s => s.id === c?.settlementId);
  const state = world.states.find(s => s.id === c?.citizenshipId);
  return <div className="panel-body"><p className="eyebrow">{me.player.name} · HESAP</p>{c ? <><h2>{c.name}</h2><p className="muted">{Math.floor((gameSeconds - c.birthGameSeconds) / (365 * 86400))} yaşında · Aktif karakter</p><dl className="facts"><div><dt>Konum</dt><dd>{settlement && <button className="text-button" onClick={() => onSelect(settlement.provinceId)}>{settlement.name}</button>}</dd></div><div><dt>İkamet</dt><dd>{world.settlements.find(s=>s.id===(c.homeSettlementId??c.settlementId))?.name}</dd></div><div><dt>Vatandaşlık</dt><dd>{state?.name ?? 'Vatandaşlık yok'}</dd></div><div><dt>Başlangıç</dt><dd>{c.startPath === 'citizen' ? 'Devlet vatandaşı' : c.startPath === 'independent' ? 'Bağımsız yerleşim sakini' : 'Vatansız gezgin'}</dd></div></dl><section className="panel-section"><h3>Temel beceriler</h3>{c.skills.map(s => <div className="skill-row" key={s.name}><span>{s.name}</span><span>Seviye {s.level}</span></div>)}</section><section className="panel-section"><h3>Yaşam döngüsü</h3><p className="muted">Karakterinin geçmişi hesabında ve dünya kroniğinde korunur.</p><button className="subtle-danger" onClick={openRetire}>Emekliye ayrıl</button></section></> : <><h2>Yeni bir başlangıç</h2><p className="muted">Şu anda aktif karakterin yok.</p><button className="primary full" onClick={openCreate}>Karakter oluştur</button></>}
    {error && <p className="error" role="alert">{error}</p>}{history.some(c => c.status !== 'active') && <section className="panel-section"><h3>Geçmiş karakterler</h3>{history.filter(c => c.status !== 'active').map(c => <div className="history-row" key={c.id}><strong>{c.name}</strong><small>{c.status === 'retired' ? 'Emekli' : 'Vefat etti'}</small></div>)}</section>}
  </div>;
}
export function App() {
  const [world, setWorld] = useState<WorldDto | null>(null);
  const [events, setEvents] = useState<EventDto[]>([]);
  const [me, setMe] = useState<MeDto | null>(null);
  const [activity,setActivity]=useState<WorldActivityDto|null>(null),[activityError,setActivityError]=useState('');
  const [travel,setTravel]=useState<TravelDto|null>(null);
  const updateTravel=useCallback((next:TravelDto)=>{setTravel(next);setMe(current=>current?.character?.id===next.characterId&&current.character.settlementId!==next.locationId?{...current,character:{...current.character,settlementId:next.locationId,homeSettlementId:next.homeId}}:current);},[]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [sessionError, setSessionError] = useState('');
  const [selected, setSelected] = useState<string | null>(map.features[7].properties.id);
  const [province, setProvince] = useState<ProvinceDetailDto | null>(null);
  const [provinceLoading, setProvinceLoading] = useState(true);
  const [provinceError, setProvinceError] = useState('');
  const [provinceRevision, setProvinceRevision] = useState(0);
  const [screen, setScreen] = useState<'atlas' | 'chronicle' | 'economy' | 'organizations' | 'civic' | 'politics'>('atlas');
  const [politicalState,setPoliticalState]=useState<string|null>(null);
  const [civicSettlement,setCivicSettlement]=useState<string|null>(null);
  const [economyTab,setEconomyTab]=useState<EconomyTab>('work');
  const [panel, setPanel] = useState<'province' | 'character'>('province');
  const [layer, setLayer] = useState<'political' | 'terrain' | 'economy'>('terrain');
  const [highlightedState, setHighlightedState] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [modal, setModal] = useState<'auth' | 'create' | 'retire' | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const received = useRef(0);
  const [elapsed, setElapsed] = useState(0);
  const refresh = useCallback(async () => {
    try {
      const [nextWorld, nextEvents] = await Promise.all([api.world(), api.events()]);
      received.current = performance.now(); setElapsed(0); setWorld(nextWorld); setEvents(nextEvents.items); setError('');
    } catch (e) { setError(message(e)); } finally { setLoading(false); }
  }, []);
  useEffect(() => {
    let active = true;
    Promise.all([api.world(), api.events()]).then(([nextWorld, nextEvents]) => { if (active) { received.current = performance.now(); setElapsed(0); setWorld(nextWorld); setEvents(nextEvents.items); setError(''); } }).catch(e => { if (active) setError(message(e)); }).finally(() => { if (active) setLoading(false); });
    api.restoreSession().then(result => { if (active) setMe(result); }).catch(e => { if (active) setSessionError(message(e)); });
    const poll = setInterval(() => { if (document.visibilityState === 'visible') void refresh(); }, 30000);
    return () => { active = false; clearInterval(poll); };
  }, [refresh]);
  useEffect(()=>{let active=true;const reload=()=>api.activity().then(next=>{if(active){setActivity(next);setActivityError('');}}).catch(()=>{if(active)setActivityError('Ekonomik harita verisi okunamadı.');});void reload();const timer=setInterval(()=>{if(document.visibilityState==='visible')void reload();},15000);return()=>{active=false;clearInterval(timer);};},[]);
  useEffect(() => { const timer = setInterval(() => setElapsed(performance.now() - received.current), 1000); return () => clearInterval(timer); }, []);
  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();
    api.province(selected, controller.signal).then(p => { if (!controller.signal.aborted) { setProvince(p); setProvinceError(''); } }).catch(e => { if (!controller.signal.aborted) setProvinceError(message(e)); }).finally(() => { if (!controller.signal.aborted) setProvinceLoading(false); });
    return () => controller.abort();
  }, [selected, provinceRevision]);
  function selectProvince(id: string) { setSelected(id); setPanel('province'); setScreen('atlas'); setProvinceLoading(true); setProvinceError(''); setQuery(''); setSidebarOpen(false); setProvinceRevision(n => n + 1); }
  function openCouncil(id:string){setCivicSettlement(id);setScreen('civic');setSidebarOpen(false);}
  function openEconomy(tab:EconomyTab){setEconomyTab(tab);setScreen('economy');setSidebarOpen(false);}
  async function afterCommand() { const next=await api.me();setMe(next);await refresh();setModal(null);setPanel('character');if(next.character)openEconomy('work'); }
  const refreshCharacter=useCallback(async()=>{setMe(await api.me());},[]);
  const gameSeconds = (world?.clock.gameSeconds ?? 0) + Math.floor(elapsed * (world?.clock.speed ?? 4) / 1000);
  const matches = world && query.trim() ? world.provinces.filter(p => p.name.toLocaleLowerCase('tr').includes(query.trim().toLocaleLowerCase('tr'))).slice(0, 7) : [];
  return <div className="game-shell">
    <header className="topbar"><div className="brand"><span className="brand-mark" aria-hidden="true">A</span><div>AETHER<small>KALICI DÜNYA</small></div></div><div className="world-date"><span>İLK ÇAĞ</span><strong>{world ? formatCalendar(gameSeconds) : 'Dünya atlası'}</strong><small>1 gerçek gün = 4 oyun günü</small></div><div className="account-actions"><button className="mobile-menu" aria-label="Dünya menüsünü aç" aria-expanded={sidebarOpen} onClick={() => setSidebarOpen(!sidebarOpen)}>Menü</button>{me ? <><button onClick={() => setPanel('character')}>{me.character?.name ?? me.player.name}</button><button className="logout" onClick={async () => { try { await api.signOut(); setMe(null); setPanel('character'); setSessionError(''); } catch (e) { setSessionError(message(e)); } }}>Çıkış</button></> : <button onClick={() => setModal('auth')}>Giriş yap</button>}</div></header>
    {sessionError && <div className="status-banner" role="alert">{sessionError}<button onClick={() => { setSessionError(''); api.restoreSession().then(setMe).catch(e => setSessionError(message(e))); }}>Oturumu tekrar kontrol et</button></div>}
    {error && world && <div className="status-banner" role="alert">{error} Son alınan dünya verisi gösteriliyor.<button onClick={() => void refresh()}>Tekrar dene</button></div>}
    <div className="workspace">
      <aside className={`sidebar ${sidebarOpen ? 'mobile-open' : ''}`} aria-label="Dünya menüsü"><nav aria-label="Ana gezinme">
        <button className={screen === 'atlas' ? 'nav-item active' : 'nav-item'} onClick={() => { setScreen('atlas'); setSidebarOpen(false); }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 5 6-2 6 2 6-2v16l-6 2-6-2-6 2Zm6-2v16m6-14v16"/></svg>Dünya atlası</button>
        <button className={screen === 'chronicle' ? 'nav-item active' : 'nav-item'} onClick={() => { setScreen('chronicle'); setSidebarOpen(false); }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h14v18H5Zm4 5h6m-6 4h6m-6 4h4"/></svg>Dünya kroniği</button>
        <button className={screen === 'economy' ? 'nav-item active' : 'nav-item'} onClick={() => { setScreen('economy'); setSidebarOpen(false); }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h16v12H4ZM3 8l9-5 9 5M8 12v5m4-5v5m4-5v5"/></svg>Hazine ve pazar</button>
        <button className={screen === 'organizations' ? 'nav-item active' : 'nav-item'} onClick={()=>{setScreen('organizations');setSidebarOpen(false);}}><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="7" r="3"/><path d="M3 20v-3a6 6 0 0 1 12 0v3M17 4a3 3 0 0 1 0 6m1 3a5 5 0 0 1 3 5v2"/></svg>Kuruluşlar</button>
<button className={screen==='civic'?'nav-item active':'nav-item'} onClick={()=>{setCivicSettlement(null);setScreen('civic');setSidebarOpen(false);}}>Yerel siyaset</button><button className={screen==='politics'?'nav-item active':'nav-item'} onClick={()=>{setPoliticalState(null);setScreen('politics');setSidebarOpen(false);}}>Devlet siyaseti</button>      </nav>
      <section className="state-directory"><div className="directory-title"><h2>Devletler</h2>{highlightedState && <button className="text-button" onClick={() => setHighlightedState(null)}>Tümü</button>}</div><p className="eyebrow">KÖKLÜ DEVLETLER</p>{world?.states.filter(s => s.kind === 'established').map(s => <button className={`state-item ${highlightedState === s.id ? 'chosen' : ''}`} key={s.id} aria-pressed={highlightedState === s.id} onClick={() => { setHighlightedState(highlightedState === s.id ? null : s.id); selectProvince(s.capitalId); }}><span className="state-swatch" style={{ background: s.color }}/><span>{s.name}<small>{s.government}</small>{s.representative&&<small>Temsilci: {s.representative.name}{s.representative.isNpc?' (NPC)':''}</small>}</span><span className="territory-count">{world.provinces.filter(p => p.sovereignId === s.id).length}</span></button>)}<p className="eyebrow city-heading">BAĞIMSIZ ŞEHİRLER</p>{world?.states.filter(s => s.kind === 'city').map(s => <button className={`state-item city-item ${highlightedState === s.id ? 'chosen' : ''}`} key={s.id} aria-pressed={highlightedState === s.id} onClick={() => { setHighlightedState(highlightedState === s.id ? null : s.id); selectProvince(s.capitalId); }}><span className="state-swatch" style={{ background: s.color }}/><span>{s.name}</span></button>)}<div className="local-legend"><span className="state-swatch" style={{ background: '#626c64' }}/><span>Yerel topluluklar<small>12 bölge · Devlet egemenliği yok</small></span></div></section>
      <div className="sidebar-footer"><span>36 bölge · 8 devlet</span><small>Tek dünya, kesintisiz tarih.</small></div></aside>
      <main className="main-content">{loading && !world ? <div className="empty-state" role="status"><h1>Dünya atlası açılıyor</h1><p>Yerleşim ve devlet kayıtları okunuyor…</p></div> : !world ? <div className="empty-state"><h1>Dünyaya ulaşılamadı</h1><p className="error" role="alert">{error}</p><button onClick={() => void refresh()}>Tekrar dene</button></div> : screen === 'politics' ? <Suspense fallback={<p role="status">Devlet kurumları açılıyor…</p>}><StatePoliticsView onCharacterChanged={refreshCharacter} key={politicalState} initialStateId={politicalState} me={me} world={world} openAuth={()=>setModal('auth')} openCouncil={openCouncil}/></Suspense> : screen === 'civic' ? <Suspense fallback={<p role="status">Meclis açılıyor…</p>}><CivicView me={me} world={world} initialSettlementId={civicSettlement??me?.character?.homeSettlementId??me?.character?.settlementId??null} openAuth={()=>setModal('auth')}/></Suspense> : screen === 'organizations' ? <Suspense fallback={<div className="empty-state" role="status">Kuruluşlar yükleniyor…</div>}><OrganizationsView me={me} world={world} openAuth={()=>setModal('auth')} openCreate={()=>setModal('create')}/></Suspense> : screen === 'chronicle' ? <Chronicle onSelect={selectProvince}/> : screen === 'economy' && travel?.characterId===me?.character?.id && travel?.active ? <div className="empty-state"><h1>Yolculuktasın</h1><p>Varıştan sonra yeni yerleşimde üretim ve ticaret yapabilirsin.</p><button onClick={()=>setScreen('atlas')}>Yolculuğu haritada göster</button></div> : screen === 'economy' ? <EconomyView initialTab={economyTab} me={me} world={world} openAuth={() => setModal('auth')} openCreate={() => setModal('create')}/> : <>
        <div className="atlas-toolbar"><div><p className="eyebrow">DÜNYA ATLASI</p><h1>Aether dünyası</h1></div><div className="atlas-tools"><div className="segments" aria-label="Harita katmanı"><button aria-pressed={layer === 'political'} onClick={() => setLayer('political')}>Siyasi</button><button aria-pressed={layer === 'terrain'} onClick={() => setLayer('terrain')}>Arazi</button><button aria-pressed={layer==='economy'} onClick={()=>setLayer('economy')}>Ekonomi</button></div><div className="search-wrap"><label className="sr-only" htmlFor="province-search">Bölge ara</label><input id="province-search" type="search" placeholder="Bölge ara…" value={query} onChange={e => setQuery(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') setQuery(''); if (e.key === 'Enter' && matches[0]) selectProvince(matches[0].id); }}/>{query.trim() && <div className="search-results">{matches.length ? matches.map(p => <button key={p.id} onClick={() => selectProvince(p.id)}>{p.name}<small>{world.states.find(s => s.id === p.sovereignId)?.name ?? 'Yerel topluluk'}</small></button>) : <p>Bölge bulunamadı.</p>}</div>}</div></div></div>
        {activityError&&<p className="error atlas-data-error" role="alert">{activityError}</p>}<PlayerActions me={me} world={world} openAuth={()=>setModal('auth')} openCreate={()=>setModal('create')} openEconomy={openEconomy}/>
        <WorldMapView activity={activity} travel={travel?.characterId===me?.character?.id?travel:null} world={world} selected={selected} onSelect={selectProvince} layer={layer} highlightedState={highlightedState}/>
        {activity&&<AtlasEconomy world={world} activity={activity} selected={selected} me={me} onSelect={selectProvince} onCouncil={openCouncil} onWork={()=>openEconomy('work')}/>}<section className="recent-events"><div className="recent-title"><h2>Son kayıtlar</h2><button className="text-button" onClick={() => setScreen('chronicle')}>Kroniği aç</button></div>{events.slice(0, 3).map(e => <div className="recent-event" key={e.id}><time>{formatCalendar(e.gameSeconds)}</time><p>{e.title}</p></div>)}{!events.length && <p className="muted">Henüz olay kaydı yok.</p>}</section>
      </>}</main>
      <aside className="detail-panel" aria-label="Oyun bilgi paneli">{world&&me?.character&&<TravelPanel key={me.character.id} me={me} world={world} selected={selected} onChanged={updateTravel} onSelect={selectProvince}/>}<div className="panel-tabs"><button aria-pressed={panel === 'province'} onClick={() => setPanel('province')}>Bölge</button><button aria-pressed={panel === 'character'} onClick={() => setPanel('character')}>Karakterim</button></div>{world && (panel === 'province' ? <ProvincePanel openState={id=>{setPoliticalState(id);setScreen('politics');setSidebarOpen(false);}} province={province?.id === selected ? province : null} world={world} loading={provinceLoading} error={provinceError} onSelect={selectProvince} retry={() => { setProvinceLoading(true); setProvinceRevision(v => v + 1); }}/> : <CharacterPanel me={me} world={world} gameSeconds={gameSeconds} openAuth={() => setModal('auth')} openCreate={() => setModal('create')} openRetire={() => setModal('retire')} onSelect={selectProvince}/>)}{world && panel === 'province' && !me && <div className="join-note"><h3>Bu dünyanın bir parçası ol.</h3><p>İlk karakterinle kendi hikâyeni başlat.</p><button className="primary full" onClick={() => setModal('auth')}>Dünyaya katıl</button></div>}</aside>
    </div><footer className="game-footer"><span>PROJECT AETHER</span><span>İlk Çağ · Dünya kuruluşu</span><span>Milestone 10</span></footer>
    {modal === 'auth' && <AuthDialog close={() => setModal(null)} onDone={next => { setMe(next); if(next.character)openEconomy('work'); setModal(next.character ? null : 'create'); setPanel('character'); setSessionError(''); }}/>}
    {modal === 'create' && world && me && <CharacterDialog world={world} close={() => setModal(null)} onDone={afterCommand}/>}
    {modal === 'retire' && me?.character && <RetireDialog name={me.character.name} characterId={me.character.id} close={() => setModal(null)} onDone={afterCommand}/>}
  </div>;
}
