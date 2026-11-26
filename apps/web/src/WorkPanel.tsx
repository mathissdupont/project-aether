import {useCallback,useEffect,useRef,useState} from 'react';
import type {EconomyDto} from '@aether/shared/economy';
import type {WorkDto} from '@aether/shared/work';
import type {ProductionDto} from '@aether/shared/production';
import type {RunCommand} from './EconomyView';
import {api} from './api';
const units=(value:string)=>BigInt(value).toLocaleString('tr-TR');
const message=(error:unknown)=>error instanceof Error?error.message:'Çalışma kayıtları okunamadı.';
type Snapshot={work:WorkDto;production:ProductionDto};

export function WorkPanel({economy,busy,run,onChanged,openProduction,openMarket}:{economy:EconomyDto;busy:boolean;run:RunCommand;onChanged:()=>Promise<void>;openProduction:()=>void;openMarket:()=>void}){
  const [data,setData]=useState<Snapshot|null>(null),[error,setError]=useState(''),[elapsed,setElapsed]=useState(0);
  const sequence=useRef(0),received=useRef(0),inFlight=useRef(false);
  useEffect(()=>{inFlight.current=busy;},[busy]);
  const apply=useCallback((work:WorkDto,production:ProductionDto)=>{setData({work,production});received.current=performance.now();setElapsed(0);setError('');},[]);
  const reload=useCallback(async()=>{const request=++sequence.current;const [work,production]=await Promise.all([api.work(),api.production()]);if(request===sequence.current)apply(work,production);},[apply]);
  const invalidate=useCallback(()=>{sequence.current++;},[]);
  useEffect(()=>{
    let active=true;const request=++sequence.current;
    Promise.all([api.work(),api.production()]).then(([work,production])=>{if(active&&request===sequence.current)apply(work,production);}).catch(error=>{if(active)setError(message(error));});
    const poll=setInterval(()=>{if(document.visibilityState==='visible'&&!inFlight.current)void reload().then(onChanged).catch(error=>{if(active)setError(message(error));});},15000);
    const clock=setInterval(()=>setElapsed(performance.now()-received.current),1000);
    return()=>{active=false;invalidate();clearInterval(poll);clearInterval(clock);};
  },[apply,reload,onChanged,invalidate]);
  if(!data)return <section className="economy-section"><h2>İlk kazancın</h2>{error?<><p className="error" role="alert">{error}</p><button onClick={()=>void reload().catch(error=>setError(message(error)))}>Tekrar dene</button></>:<p role="status">Yerel alım siparişleri okunuyor…</p>}</section>;
  const {work,production}=data,active=production.jobs.find(j=>j.status==='running');
  const now=new Date(production.serverNow).getTime()+elapsed,remaining=active?Math.max(0,Math.ceil((new Date(active.dueAt).getTime()-now)/1000)):0;
  const paid=work.deliveries.length>0,hasStock=work.orders.some(o=>BigInt(economy.inventory.find(i=>i.itemId===o.itemId)?.available??'0')>0n&&BigInt(o.remaining)>0n);
  return <>
    <section className="economy-section first-earnings"><p className="eyebrow">İKAMETİNDE ÇALIŞ</p><h2>{paid?'Üretimini gelire çevir':'İlk kazancın'}</h2>
      <p>Yerleşimin istediği ürünü topla, teslim et ve ödemenle pazarda alışveriş yap.</p>
      <ol className="work-steps"><li className={hasStock||paid?'step-complete':''}><strong>Üret</strong><span>Yerel hammaddeyi topla.</span></li><li className={paid?'step-complete':''}><strong>Teslim et</strong><span>Gerçek stoktan ödeme al.</span></li><li><strong>Ticaret yap</strong><span>Mal al veya satışa koy.</span></li></ol>
      {active&&<div className="work-running" role="status"><strong>{active.name} devam ediyor</strong><p>{remaining>0?`${Math.floor(remaining/60)} dk ${remaining%60} sn kaldı.`:'Süre doldu; sunucunun çıktıyı kaydetmesi bekleniyor.'}</p><button disabled={busy} onClick={openProduction}>Üretim ayrıntıları</button></div>}
      <div className="work-budget"><div><span>Kalan yerel alım bütçesi</span><strong>{units(work.remainingBudget)} / {units(work.initialBudget)} birim</strong></div><p>Bu bütçe bütün yerleşim için ortaktır ve otomatik yenilenmez. Alım temsilcisi: {work.buyerName} · NPC.</p></div>
      {error&&<p className="error" role="alert">{error}</p>}
      {BigInt(work.remainingBudget)===0n&&<p>Bu alım programının bütçesi tükendi. Mevcut oyuncu ve NPC emirleriyle pazarda devam edebilirsin.</p>}
      <div className="work-orders">{work.orders.map(order=>{
        const stock=economy.inventory.find(i=>i.itemId===order.itemId),available=BigInt(stock?.available??'0'),recipe=production.recipes.find(r=>r.source&&r.outputs.some(m=>m.itemId===order.itemId));
        const funded=BigInt(work.remainingBudget)>=BigInt(order.unitPrice),open=BigInt(order.remaining)>0n&&funded;
        return <article className="work-order" key={order.id}><div><h3>{order.itemName} tedariki</h3><p><strong>{units(order.unitPrice)} birim / adet</strong> · {units(order.remaining)} adet talep kaldı</p><small>Elindeki kullanılabilir miktar: {units(available.toString())}</small></div>
          <div className="work-order-actions">{available>0n?<button className="primary" disabled={busy||!open} onClick={()=>void run(`work-deliver:${order.id}:1`,async key=>{await api.deliverWork(order.id,{quantity:'1'},key);await reload();},`${order.itemName} teslim edildi; ${units(order.unitPrice)} birim ödeme alındı.`)}>1 adet teslim et</button>:<button className="primary" disabled={busy||!open||!recipe?.canStart} onClick={()=>{if(!recipe)return;const input={siteId:production.site.id,recipeId:recipe.id,batches:'1'};void run(`work-produce:${JSON.stringify(input)}`,async key=>{await api.startProduction(input,key);await reload();},'Toplama başladı. Ürün sunucu tamamladığında teslim edilebilir.');}}>Toplamaya başla: {order.itemName}</button>}
          {!open?<small>Bu sipariş için açık alım kalmadı.</small>:available===0n&&recipe&&!recipe.canStart?<small>{recipe.unavailableReason}</small>:available===0n&&recipe?<small>1 adet yaklaşık {Math.ceil(recipe.durationGameSeconds/production.speed/60)} gerçek dakikada üretilir.</small>:null}</div>
        </article>;
      })}</div>
      <div className="work-links"><button disabled={busy} onClick={openProduction}>Tüm üretim tarifleri</button><button disabled={busy} onClick={openMarket}>Pazarı aç</button><button disabled={busy} onClick={()=>void reload().then(onChanged).catch(error=>setError(message(error)))}>Çalışma kayıtlarını yenile</button></div>
    </section>
    {!!work.deliveries.length&&<section className="economy-section"><h2>Teslimatların</h2><div className="table-scroll"><table className="economy-table"><thead><tr><th>Ürün</th><th>Adet</th><th>Ödeme</th></tr></thead><tbody>{work.deliveries.map(d=><tr key={d.id}><th scope="row">{d.itemName}<small>{new Date(d.createdAt).toLocaleString('tr-TR')}</small></th><td>{units(d.quantity)}</td><td>+{units(d.payment)} birim</td></tr>)}</tbody></table></div></section>}
  </>;
}
