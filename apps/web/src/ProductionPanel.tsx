import {useCallback,useEffect,useId,useRef,useState,type FormEvent} from 'react';
import type {EconomyDto} from '@aether/shared/economy';
import type {Material,ProductionDto} from '@aether/shared/production';
import {api} from './api';
import type {RunCommand} from './EconomyView';
const units=(value:string)=>BigInt(value).toLocaleString('tr-TR');
const message=(error:unknown)=>error instanceof Error?error.message:'Üretim bilgileri okunamadı.';
function duration(seconds:number){const total=Math.max(0,Math.ceil(seconds));const hours=Math.floor(total/3600),minutes=Math.floor(total%3600/60),rest=total%60;return [hours?`${hours} sa`:null,minutes?`${minutes} dk`:null,rest||!hours&&!minutes?`${rest} sn`:null].filter(Boolean).join(' ');}
const labels={running:'Devam ediyor',completed:'Tamamlandı',cancelled:'İptal edildi',failed:'Başarısız; ayrılanlar serbest bırakıldı'};
export function ProductionPanel({economy,busy,run,onChanged}:{economy:EconomyDto;busy:boolean;run:RunCommand;onChanged:()=>Promise<void>}){
  const batchesId=useId();
  const [data,setData]=useState<ProductionDto|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[selected,setSelected]=useState(''),[batches,setBatches]=useState('1'),[elapsed,setElapsed]=useState(0);
  const received=useRef(0),sequence=useRef(0),isBusy=useRef(false);
  useEffect(()=>{isBusy.current=busy;},[busy]);
  const apply=useCallback((next:ProductionDto)=>{setData(next);received.current=performance.now();setElapsed(0);setSelected(previous=>next.recipes.some(r=>r.id===previous)?previous:next.recipes.find(r=>r.canStart)?.id??next.recipes[0]?.id??'');setError('');},[]);
  const reload=useCallback(async()=>{const request=++sequence.current,next=await api.production();if(request===sequence.current)apply(next);},[apply]);
  const invalidate=useCallback(()=>{sequence.current++;},[]);
  useEffect(()=>{
    let active=true;const request=++sequence.current;
    api.production().then(next=>{if(active&&request===sequence.current)apply(next);}).catch(error=>{if(active)setError(message(error));}).finally(()=>{if(active)setLoading(false);});
    const poll=setInterval(()=>{if(document.visibilityState==='visible'&&!isBusy.current)void reload().then(onChanged).catch(error=>{if(active)setError(message(error));});},15000);
    const clock=setInterval(()=>setElapsed(performance.now()-received.current),1000);
    return()=>{active=false;invalidate();clearInterval(poll);clearInterval(clock);};
  },[apply,reload,onChanged,invalidate]);
  const materialList=(materials:Material[],count=1n)=>materials.map(m=>`${units((BigInt(m.quantity)*count).toString())} ${economy.inventory.find(i=>i.itemId===m.itemId)?.name??'ürün'}`).join(', ');
  const recipe=data?.recipes.find(r=>r.id===selected),validBatches=/^[1-9][0-9]{0,2}$/.test(batches)&&BigInt(batches)<=100n,count=validBatches?BigInt(batches):0n;
  let unavailable=recipe?.unavailableReason??null;
  if(recipe&&validBatches&&!unavailable){
    if(recipe.source&&BigInt(recipe.sourceAvailable??'0')<BigInt(recipe.source.quantity)*count)unavailable='Bu parti sayısı için yeterli yerel kaynak yok.';
    else if(recipe.inputs.some(m=>BigInt(economy.inventory.find(i=>i.itemId===m.itemId)?.available??'0')<BigInt(m.quantity)*count))unavailable='Bu parti sayısı için girdi stokların yetersiz.';
    else if(recipe.outputs.some(m=>{const i=economy.inventory.find(i=>i.itemId===m.itemId);return !i||BigInt(i.quantity)+BigInt(i.incoming)+BigInt(m.quantity)*count>9223372036854775807n;}))unavailable='Çıktı için stok alanı yetersiz.';
  }
  async function start(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(!data||!recipe||!validBatches)return;
    const input={siteId:data.site.id,recipeId:recipe.id,batches};
    await run(`production-start:${JSON.stringify(input)}`,async key=>{await api.startProduction(input,key);await reload();},'Üretim başladı; girdiler ve çıktı alanı ayrıldı.');
  }
  if(loading)return <section className="economy-section" role="status">Üretim kayıtları okunuyor…</section>;
  if(!data)return <section className="economy-section"><h2>Üretim alanı açılamadı</h2><p className="error" role="alert">{error}</p><button onClick={()=>void reload().catch(e=>setError(message(e)))}>Tekrar dene</button></section>;
  const serverNow=new Date(data.serverNow).getTime()+elapsed;
  return <>
    <section className="economy-section"><h2>Ortak üretim alanı</h2><p>{data.site.name}</p><button disabled={busy} onClick={()=>void reload().then(onChanged).catch(e=>setError(message(e)))}>Üretim kayıtlarını yenile</button><p className="production-capacity">Boş çalışma yeri: <strong>{Math.max(0,data.site.capacity-data.site.occupied)} / {data.site.capacity}</strong></p><p className="muted">Bir karakter aynı anda bir işte çalışabilir. Malzemeler başlarken ayrılır, iş tamamlandığında tüketilir.</p>{error&&<p className="error" role="alert">{error}</p>}
      <form onSubmit={start}><fieldset disabled={busy}><legend className="sr-only">Üretim emri</legend>
        <label>Üretim tarifi<select value={selected} onChange={e=>setSelected(e.target.value)}>{data.recipes.map(r=><option key={`${r.id}:${r.version}`} value={r.id}>{r.name}</option>)}</select></label>
        <label htmlFor={batchesId}>Parti sayısı</label><input id={batchesId} aria-describedby={`${batchesId}-help`} inputMode="numeric" pattern="[1-9][0-9]{0,2}" maxLength={3} required value={batches} onChange={e=>setBatches(e.target.value)}/><small id={`${batchesId}-help`}>Bir işte 1–100 parti.</small>
        {recipe&&<dl className="production-recipe"><div><dt>Girdiler</dt><dd>{recipe.inputs.length?materialList(recipe.inputs,count||1n):'Hammadde toplama; girdi malzemesi gerektirmez.'}</dd></div><div><dt>Çıktılar</dt><dd>{materialList(recipe.outputs,count||1n)}</dd></div><div><dt>Süre</dt><dd>{validBatches?`${duration(recipe.durationGameSeconds*Number(count)/data.speed)} gerçek zaman`:'Geçerli parti sayısı gir.'}</dd></div>{recipe.source&&<div><dt>Yerel kaynak</dt><dd>{units(recipe.sourceAvailable??'0')} adet ayrılabilir</dd></div>}</dl>}
        {unavailable&&<p className="field-note">{unavailable}</p>}<button className="primary" disabled={busy||!recipe||!validBatches||!!unavailable}>{busy?'Kaydediliyor…':'Üretimi başlat'}</button>
      </fieldset></form>
    </section>
    <section className="economy-section"><h2>Üretim işlerin</h2>{!data.jobs.length?<p className="muted">Henüz üretim işi başlatmadın.</p>:<div className="production-jobs">{data.jobs.map(job=>{
      const remaining=Math.max(0,new Date(job.dueAt).getTime()-serverNow);
      return <article className="production-job" key={job.id}><div className="production-job-heading"><h3>{job.name} · {job.batches} parti</h3><span>{labels[job.status]}</span></div>
        <p className="muted">Çıktı: {materialList(job.outputs)}</p>
        {job.organizationId&&<p>Şirket üretimi; şirket ekranından yönetilir.</p>}{job.status==='running'&&<><p className="production-clock">{job.attempts>0?`Sunucu yeniden deneyecek (${job.attempts}/5).`:remaining>0?`Kalan süre: ${duration(remaining/1000)}`:'Süre doldu; sunucunun tamamlaması bekleniyor.'}</p><button disabled={busy||!!job.organizationId} onClick={()=>void run(`production-cancel:${job.id}`,async key=>{await api.cancelProduction(job.id,key);await reload();},'Üretim iptal edildi; tüm rezervasyonlar çözüldü.')}>İşi iptal et</button></>}
        {job.finishedAt&&<small>{new Date(job.finishedAt).toLocaleString('tr-TR')}</small>}
      </article>;
    })}</div>}<p className="table-note">Son 30 iş. Sayaç yalnızca kalan süreyi gösterir; çıktı sunucu işlemi tamamlandığında stoklarına eklenir. İptal, henüz tüketilmeyen girdileri ve ayrılan kapasiteyi serbest bırakır.</p></section>
  </>;
}
