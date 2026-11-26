import {useCallback,useEffect,useRef,useState} from 'react';
import type {EventDto} from '@aether/shared';
import {formatCalendar} from '@aether/shared/clock';
import {api} from './api';

export function LocalActivity({provinceId}:{provinceId:string}){
  const [snapshot,setSnapshot]=useState<{provinceId:string;events:EventDto[]}|null>(null);
  const [error,setError]=useState(''),[busy,setBusy]=useState(true);
  const sequence=useRef(0);
  const refresh=useCallback(async()=>{
    const request=++sequence.current;
    try{const result=await api.events(undefined,provinceId);if(sequence.current===request){setSnapshot({provinceId,events:result.items.slice(0,6)});setError('');}}
    catch(error){if(sequence.current===request)setError(error instanceof Error?error.message:'Yerel kayıtlar okunamadı.');}
    finally{if(sequence.current===request)setBusy(false);}
  },[provinceId]);
  const invalidate=useCallback(()=>{sequence.current++;},[]);
  useEffect(()=>{
    const request=++sequence.current;
    api.events(undefined,provinceId).then(result=>{if(sequence.current===request){setSnapshot({provinceId,events:result.items.slice(0,6)});setError('');}})
      .catch(error=>{if(sequence.current===request)setError(error instanceof Error?error.message:'Yerel kayıtlar okunamadı.');})
      .finally(()=>{if(sequence.current===request)setBusy(false);});
    const poll=setInterval(()=>{if(document.visibilityState==='visible'){setBusy(true);void refresh();}},15000);
    return()=>{invalidate();clearInterval(poll);};
  },[refresh,invalidate,provinceId]);
  const events=snapshot?.provinceId===provinceId?snapshot.events:null;
  return <section className="panel-section local-activity" aria-label="Yerel hareketlilik">
    <div className="local-activity-heading"><h3>Yerel hareketlilik</h3><button className="text-button" disabled={busy} onClick={()=>{setBusy(true);void refresh();}}>Kayıtları yenile</button></div>
    <p className="local-activity-intro">Bu bölgede gerçekleşen, herkese açık son kayıtlar.</p>
    {error&&<p className="error" role="alert">{error}</p>}
    {!events&&!error&&<p className="muted" role="status">Yerel kayıtlar okunuyor…</p>}
    {events?.length===0&&<p className="muted">Bu bölgede henüz herkese açık bir hareket kaydı yok.</p>}
    {!!events?.length&&<ol className="local-activity-list">{events.map(event=><li key={event.id}><div><span>{event.type.startsWith('npc.')?'NPC faaliyeti':'Dünya kaydı'}</span><time dateTime={event.occurredAt}>{formatCalendar(event.gameSeconds)}</time></div><p>{event.title}</p></li>)}</ol>}
  </section>;
}
