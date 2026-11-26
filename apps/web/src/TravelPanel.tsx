import {useCallback,useEffect,useRef,useState} from 'react';
import type {MeDto,WorldDto} from '@aether/shared';
import type {TravelDto} from '@aether/shared/travel';
import {api} from './api';
const units=(v:string)=>BigInt(v).toLocaleString('tr-TR');
const message=(e:unknown)=>e instanceof Error?e.message:'Yolculuk kaydı okunamadı.';
const duration=(seconds:number)=>`${Math.floor(Math.max(0,seconds)/60)} dk ${Math.ceil(Math.max(0,seconds)%60)} sn`;
export function TravelPanel({me,world,selected,onChanged,onSelect}:{me:MeDto;world:WorldDto;selected:string|null;onChanged:(data:TravelDto)=>void;onSelect:(provinceId:string)=>void}){
  const [data,setData]=useState<TravelDto|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[elapsed,setElapsed]=useState(0);
  const [choice,setChoice]=useState<{province:string|null;route:string}|null>(null),[cargo,setCargo]=useState<Record<string,string>>({});
  const sequence=useRef(0),received=useRef(0),sending=useRef(false),command=useRef<{fingerprint:string;key:string}|null>(null);
  const apply=useCallback((next:TravelDto)=>{setData(next);received.current=performance.now();setElapsed(0);setError('');onChanged(next);},[onChanged]);
  const reload=useCallback(async()=>{const request=++sequence.current,next=await api.travel();if(request===sequence.current)apply(next);},[apply]);
  const invalidate=useCallback(()=>{sequence.current++;},[]);
  useEffect(()=>{
    let active=true;const request=++sequence.current;
    api.travel().then(next=>{if(active&&request===sequence.current)apply(next);}).catch(e=>{if(active)setError(message(e));});
    const poll=setInterval(()=>{if(!sending.current&&document.visibilityState==='visible')void reload().catch(e=>{if(active)setError(message(e));});},10000);
    const clock=setInterval(()=>setElapsed(performance.now()-received.current),1000);
    return()=>{active=false;invalidate();clearInterval(poll);clearInterval(clock);};
  },[apply,reload,invalidate,me.character?.id]);
  async function run(fingerprint:string,send:(key:string)=>Promise<unknown>,success:string){
    if(sending.current)return; sending.current=true;setBusy(true);setError('');setNotice('');
    if(command.current?.fingerprint!==fingerprint)command.current={fingerprint,key:crypto.randomUUID()};
    try{await send(command.current.key);await reload();command.current=null;setNotice(success);setCargo({});}
    catch(error){setError(message(error));}finally{sending.current=false;setBusy(false);}
  }
  if(!data)return <section className="travel-panel"><h3>Seyahat ve yük</h3>{error?<><p className="error" role="alert">{error}</p><button onClick={()=>void reload().catch(e=>setError(message(e)))}>Yolculuğu tekrar oku</button></>:<p role="status">Rotalar okunuyor…</p>}</section>;
  const town=world.settlements.find(t=>t.id===data.locationId),home=world.settlements.find(t=>t.id===data.homeId);
  const route=choice?.province===selected?data.routes.find(r=>r.id===choice.route):data.routes.find(r=>r.provinceId===selected);
  const local=data.stores.filter(s=>s.settlementId===data.locationId&&BigInt(s.available)>0n);
  const valid=local.every(s=>/^(0|[1-9][0-9]?)$/.test(cargo[s.itemId]||'0')&&BigInt(cargo[s.itemId]||'0')<=BigInt(s.available));
  const count=valid?local.reduce((n,s)=>n+BigInt(cargo[s.itemId]||'0'),0n):21n;
  const now=new Date(data.serverNow).getTime()+elapsed,trip=data.active;
  return <section className="travel-panel" aria-label="Seyahat ve yük"><div className="travel-heading"><h3>Seyahat ve yük</h3><button className="text-button" disabled={busy} onClick={()=>void reload().catch(e=>setError(message(e)))}>Yenile</button></div>
    <p className="travel-location"><span>Konum</span><button className="text-button" onClick={()=>{if(town)onSelect(town.provinceId);}}>{town?.name}</button></p><small>İkamet: {home?.name}</small>
    {error&&<p className="error" role="alert">{error}</p>}{notice&&<p className="economy-notice" role="status">{notice}</p>}
    {trip?<div className="journey-active"><strong>{trip.fromName} – {trip.toName}</strong><p>{new Date(trip.dueAt).getTime()>now?`Varışa ${duration((new Date(trip.dueAt).getTime()-now)/1000)}`:'Süre doldu; sunucu varışı kaydediyor.'}</p><progress aria-label="Tahmini yolculuk ilerlemesi" max={1} value={Math.min(.99,Math.max(0,(now-new Date(trip.startedAt).getTime())/(new Date(trip.dueAt).getTime()-new Date(trip.startedAt).getTime())))}/>
      <p className="muted">{trip.cargo.length?trip.cargo.map(c=>`${units(c.quantity)} ${c.itemName}`).join(', '):'Yüksüz yolculuk'}</p>{trip.attempts>0&&<small>Sunucu yeniden deneyecek ({trip.attempts}/5).</small>}
      <button disabled={busy} onClick={()=>void run(`cancel:${trip.id}`,key=>api.cancelTravel(trip.id,key),'Yolculuk iptal edildi; yük çıkış deposunda kullanılabilir.')}>Yolculuğu iptal et</button>
    </div>:<form onSubmit={event=>{event.preventDefault();if(!route||!valid||count>20n)return;const input={routeId:route.id,cargo:local.filter(s=>BigInt(cargo[s.itemId]||'0')>0n).map(s=>({itemId:s.itemId,quantity:cargo[s.itemId]}))};void run(`start:${JSON.stringify(input)}`,key=>api.startTravel(input,key),'Yolculuk başladı. Varış sunucuda tamamlanacak.');}}><fieldset disabled={busy}>
      <label>Hedef yerleşim<select value={route?.id??''} onChange={e=>{const picked=data.routes.find(r=>r.id===e.target.value);setChoice({province:picked?.provinceId??selected,route:e.target.value});if(picked)onSelect(picked.provinceId);}}><option value="">Bağlantılı yerleşim seç</option>{data.routes.map(r=><option key={r.id} value={r.id}>{r.destinationName}{r.kind==='sea'?' · Tekne':' · Kara yolu'}</option>)}</select></label>
      {!route&&<small>Haritada komşu bölge seç veya listeden bir sonraki durağını belirle.</small>}
      {!!local.length&&<div className="cargo-fields"><p>Yanına alacağın yük</p>{local.map(s=><label key={s.itemId}>{s.itemName}<small>{units(s.available)} adet kullanılabilir</small><input aria-label={`Yük: ${s.itemName}`} inputMode="numeric" pattern="[0-9]{1,2}" maxLength={2} value={cargo[s.itemId]??'0'} onChange={e=>setCargo({...cargo,[s.itemId]:e.target.value})}/></label>)}</div>}
      <p className="cargo-limit">Yük: {count<=20n?count.toString():'Sınır aşıldı'} / 20 adet</p>
      {route&&<p className="travel-estimate">{route.kind==='sea'?'Tekne geçişi':'Kara yolculuğu'} · {duration((route.durationGameSeconds+Number(count<=20n?count:0n)*15)/data.speed)}</p>}
      {!data.canDepart&&<p className="field-note">{data.unavailableReason}</p>}
      <small>Götürmediğin mallar burada kalır. Yola çıkarken açık satışların iptal edilir. Yolculuk sürerken üretim ve ticaret yapamazsın.</small>
      <button className="primary full" disabled={busy||!route||!valid||count>20n||!data.canDepart}>{busy?'Kaydediliyor…':'Yola çık'}</button>
    </fieldset></form>}
    {!!data.stores.filter(s=>s.settlementId!==data.locationId).length&&<details className="remote-stores"><summary>Diğer yerleşimlerdeki malların</summary>{data.stores.filter(s=>s.settlementId!==data.locationId).map(s=><p key={`${s.settlementId}:${s.itemId}`}><strong>{s.settlementName}</strong><span>{units(s.quantity)} {s.itemName}</span></p>)}</details>}
    {!!data.history.length&&<details className="travel-history"><summary>Son yolculuklar</summary>{data.history.slice(0,5).map(j=><p key={j.id}>{j.fromName} – {j.toName}<small>{j.status==='arrived'?'Varış tamamlandı':j.status==='cancelled'?'İptal edildi':'Sonuçlanamadı; yük serbest'}</small></p>)}</details>}
  </section>;
}
