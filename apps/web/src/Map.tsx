import { useEffect,useId, useRef, useState, type PointerEvent } from 'react';
import type {TravelDto} from '@aether/shared/travel';
import type {WorldActivityDto} from '@aether/shared/civic';
import type { MapGeometry, MapPoint, WorldDto, WorldMap } from '@aether/shared';
import mapData from '../../../packages/shared/src/world-map.json';
const map = mapData as WorldMap;
const terrainColors = { ova: '#a6ad7b', orman: '#71876a', dağ: '#9a998a', bozkır: '#b4a178', kıyı: '#b3b38f', vadi: '#8eaa80' };
const ringPath=(ring:MapPoint[])=>`M${ring.map(p=>p.join(',')).join('L')}Z`;
const geometryPath=(geometry:MapGeometry)=>geometry.coordinates.map(p=>p.map(ringPath).join('')).join('');
const paths=new Map(map.features.map(f=>[f.properties.id,geometryPath(f.geometry)]));
function pointAlong(points:MapPoint[],progress:number):MapPoint{
  const lengths=points.slice(1).map((p,i)=>Math.hypot(p[0]-points[i][0],p[1]-points[i][1]));let left=lengths.reduce((a,b)=>a+b,0)*progress;
  for(let i=0;i<lengths.length;i++){if(left<=lengths[i]){const t=lengths[i]?left/lengths[i]:0;return [points[i][0]+(points[i+1][0]-points[i][0])*t,points[i][1]+(points[i+1][1]-points[i][1])*t];}left-=lengths[i];}return points.at(-1)!;
}
function riverPath(points:MapPoint[]){
  let path=`M${points[0].join(',')}`;
  for(let i=0;i<points.length-1;i++){
    const a=points[Math.max(0,i-1)],b=points[i],c=points[i+1],d=points[Math.min(points.length-1,i+2)];
    path+=`C${b[0]+(c[0]-a[0])/6},${b[1]+(c[1]-a[1])/6} ${c[0]-(d[0]-b[0])/6},${c[1]-(d[1]-b[1])/6} ${c.join(',')}`;
  }return path;
}
type Props = { world: WorldDto; selected: string | null; onSelect: (id: string) => void; layer: 'political' | 'terrain'|'economy'; highlightedState: string | null;travel?:TravelDto|null;activity?:WorldActivityDto|null };
export function WorldMapView({ world, selected, onSelect, layer, highlightedState,travel,activity }: Props) {
  const [roads,setRoads]=useState(true);
  const [estimate,setEstimate]=useState<{snapshot:string|undefined;elapsed:number}>({snapshot:undefined,elapsed:0});
  const snapshot=travel?.serverNow,journeyId=travel?.active?.id;
  useEffect(()=>{if(!journeyId)return;const received=performance.now();const timer=setInterval(()=>setEstimate({snapshot,elapsed:performance.now()-received}),1000);return()=>clearInterval(timer);},[snapshot,journeyId]);
  const travelElapsed=estimate.snapshot===snapshot?estimate.elapsed:0;
  const preview=travel?.routes.find(r=>r.provinceId===selected),journey=travel?.active;
  const journeyPath=journey?.path??preview?.path;
  const progress=journey?Math.min(.99,Math.max(0,(new Date(travel!.serverNow).getTime()+travelElapsed-new Date(journey.startedAt).getTime())/(new Date(journey.dueAt).getTime()-new Date(journey.startedAt).getTime()))):0;
  const movingPoint=journeyPath?pointAlong(journeyPath,progress):null;
  const locationProvince=world.settlements.find(s=>s.id===travel?.locationId)?.provinceId,location=map.features.find(f=>f.properties.id===locationProvince)?.properties.label;
  const [view, setView] = useState({ x: 0, y: 0, zoom: 1 });
  const [hover, setHover] = useState<string | null>(null);
  const [names,setNames]=useState(true);
  const svgRef = useRef<SVGSVGElement>(null);
  const dialogRef=useRef<HTMLDialogElement>(null);
  const id=useId();
  const drag = useRef<{ x: number; y: number; viewX: number; viewY: number; moved: boolean; pointer: number } | null>(null);
  const zoom = (amount: number) => setView(v => ({ ...v, zoom: Math.min(3.6, Math.max(0.8, v.zoom + amount)) }));
  function pointerDown(e: PointerEvent<SVGSVGElement>) {
    if (e.button !== 0) return;
    drag.current = { x: e.clientX, y: e.clientY, viewX: view.x, viewY: view.y, moved: false, pointer: e.pointerId };
  }
  function pointerMove(e: PointerEvent<SVGSVGElement>) {
    if (!drag.current) return;
    const dx = e.clientX - drag.current.x, dy = e.clientY - drag.current.y;
    if (Math.hypot(dx, dy) < 5 && !drag.current.moved) return;
    drag.current.moved = true;
    svgRef.current?.setPointerCapture(e.pointerId);
    const scale = 1 / (svgRef.current?.getScreenCTM()?.a ?? 1);
    setView(v => ({ ...v, x: Math.min(700, Math.max(-700, drag.current!.viewX + dx * scale)), y: Math.min(550, Math.max(-550, drag.current!.viewY + dy * scale)) }));
  }
  // The same map is moved into a native modal for a larger view; native dialog handles focus/Escape.
  const atlas=<div className={`map-surface layer-${layer}`}>
    <div className="map-note">AETHER DÜNYASI <span>Batı Anakarası · Sedef · Miren</span></div>
    <svg ref={svgRef} className="world-map" viewBox="0 0 940 740" role="group" aria-label="36 bölgeli Aether dünya haritası. Üç kara parçası, denizler, göller, nehirler ve arazi şekilleri. Bölgelere Tab ile ulaşabilir, Enter ile seçebilirsiniz." onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={() => { if (drag.current?.moved) setTimeout(() => { drag.current = null; }, 0); else drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
      <defs>
        <clipPath id={`${id}-land`}>{map.geography.landmasses.map(m=><path key={m.id} d={geometryPath(m.geometry)} fillRule="evenodd" clipRule="evenodd"/>)}</clipPath>
        <pattern id={`${id}-sea`} width="62" height="52" patternUnits="userSpaceOnUse"><path d="M8 16h10m28 26h8" stroke="#829b99" strokeWidth=".5" opacity=".16"/></pattern>
        <g id={`${id}-mountain`}><path d="M-1-1L-5 5L-12 7L-2-11L3-6L11 7L4 5Z" fill="#bebda5" stroke="#555f53" strokeWidth=".7"/><path d="M-2-11L-1-1L4 5L11 7L3-6Z" fill="#737d6d"/><path d="M-5-6L-2-11L1-7L-1-5L-2-7L-4-4Z" fill="#e3dfca"/><path d="M-7 3L-5 1M4 1L6 5M-5 6L-2 2" stroke="#626d59" strokeWidth=".65"/></g>
        <g id={`${id}-hill`}><path d="M-8 4Q-3-6 2-2Q5 0 8 4M-4 4Q-1-2 2-2" fill="none" stroke="#64775b" strokeWidth="1"/></g>
        <g id={`${id}-forest`}><path d="M0 5V-1M-4 2L0-6L4 2ZM-3-1L0-8L3-1Z" fill="#3e644e" stroke="#42614c" strokeWidth=".65"/><path d="M0-7L0 1L-3 1" fill="none" stroke="#86a276" strokeWidth=".7"/></g>
        <g id={`${id}-plain`}><path d="M-7 2L-1 0M-3 5L4 3M3-1L8-2" fill="none" stroke="#798b55" strokeWidth=".8"/></g>
        <g id={`${id}-steppe`}><path d="M-6 3L-5 0L-3 3M2 0L4-3L5 0M-1 6h7" fill="none" stroke="#8d7b53" strokeWidth=".8"/></g>
      </defs>
      <rect width="940" height="740" fill={`url(#${id}-sea)`}/>
      <g transform={`translate(${470 + view.x} ${370 + view.y}) scale(${view.zoom}) translate(-470 -370)`}>
        <g className="coastal-shelf" aria-hidden="true">{map.geography.landmasses.map(m=><path key={m.id} d={geometryPath(m.geometry)} fillRule="evenodd"/>)}</g>
        <g className="coastline" aria-hidden="true">{map.geography.landmasses.map(m=><path key={m.id} d={geometryPath(m.geometry)} fillRule="evenodd"/>)}</g>
        {map.features.map(feature => {
          const p = world.provinces.find(p => p.id === feature.properties.id);
          if (!p) return null;
          const state = world.states.find(s => s.id === p.controllerId);
          const selectedHere = selected === p.id;
          const fill = layer !== 'political' ? terrainColors[p.terrain] : state?.color ?? '#91967c';
          return <path key={p.id} d={paths.get(p.id)} fill={fill} fillRule="evenodd" className={`province ${selectedHere ? 'selected' : ''} ${highlightedState&&p.controllerId!==highlightedState?'province-muted':''}`} tabIndex={0} role="button" aria-label={`${p.name}, ${state?.name ?? 'Yerel topluluk'}, ${p.terrain}`} aria-pressed={selectedHere} onClick={() => { if (!drag.current?.moved) onSelect(p.id); }} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(p.id); } }} onMouseEnter={() => setHover(p.id)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(p.id)} onBlur={() => setHover(null)}><title>{`${p.name} · ${state?.name ?? 'Yerel topluluk'}`}</title></path>;
        })}
        {roads&&activity&&<g className="public-roads" aria-label="Kara yolları ve tekne geçişleri">{activity.routes.map(r=><polyline key={r.id} className={`public-road road-${r.kind}`} points={r.path.map(p=>p.join(',')).join(' ')}><title>{r.kind==='land'?'Kara yolu':'Tekne geçişi'}</title></polyline>)}</g>}
        <g className="terrain-relief" clipPath={`url(#${id}-land)`} aria-hidden="true">{map.geography.relief.map((mark,i)=><use key={i} href={`#${id}-${mark.kind}`} transform={`translate(${mark.at.join(' ')}) scale(${mark.size/(mark.kind==='mountain'?10:mark.kind==='forest'?4:6)})`}/>)}</g>
        <g className="river-network" clipPath={`url(#${id}-land)`} aria-hidden="true">{map.geography.rivers.map(r=><g key={r.id}><path className="river-bank" d={riverPath(r.points)} strokeWidth={r.width+1.8}/><path className="river-water" d={riverPath(r.points)} strokeWidth={r.width}/></g>)}</g>
        <g className="lake-network" aria-label="Göller">{map.geography.lakes.map(lake=><path key={lake.id} d={ringPath(lake.ring)} className="lake" role="img" aria-label={lake.name}><title>{lake.name}</title></path>)}</g>
        {map.geography.labels.map(label=><text key={label.name} x={label.at[0]} y={label.at[1]} transform={`rotate(${label.angle} ${label.at.join(' ')})`} className={`geographic-label geographic-${label.kind}`} aria-hidden="true">{label.name}</text>)}
        {(hover||selected)&&<path d={paths.get(hover??selected!)} className="selection-outline" aria-hidden="true"/>}
        {journeyPath&&<polyline className="journey-route" points={journeyPath.map(p=>p.join(',')).join(' ')} aria-hidden="true"/>}
        {journey&&movingPoint?<g transform={`translate(${movingPoint.join(' ')})`} className="traveller-mark" role="img" aria-label="Yolculuktaki tahmini konumun"><path d="M0-7L6 0L0 7L-6 0Z"/><title>Yolculuktaki tahmini konumun</title></g>:location?<g transform={`translate(${location[0]} ${location[1]-14})`} className="traveller-mark" role="img" aria-label="Bulunduğun yer"><circle r="7" fill="none"/><path d="M-2-2h4v4h-4Z"/><title>Bulunduğun yer</title></g>:null}
        {names&&<g className="map-place-names" aria-hidden="true">{map.features.map(feature=>{
          const p=world.provinces.find(p=>p.id===feature.properties.id);if(!p)return null;
          const capital=world.states.some(s=>s.capitalId===p.id),[x,y]=feature.properties.label;
          return <g key={p.id} className={highlightedState&&p.controllerId!==highlightedState?'province-muted':''}>
            <g transform={`translate(${x} ${y-18})`} className="settlement-building">{capital?<path d="M-8 7V-4h3v3h3v-5h4v5h3v-3h3V7ZM-2 7V2h4v5"/>:<path d="M-7 7V-1L0-7L7-1V7ZM-9-1L0-9L9-1M-2 7V2h4v5"/>}</g>
            <text x={x} y={y+4} className={`province-label ${selected===p.id?'is-selected':''}`}>{p.name}</text>
          </g>;
        })}</g>}
        {layer==='political'&&world.states.map(s=>{const p=map.features.find(f=>f.properties.id===s.capitalId)!;return <text className="state-map-label" key={s.id} x={p.properties.label[0]} y={p.properties.label[1]-36} aria-hidden="true">{s.name}</text>;})}
        {activity&&map.features.map(f=>{const r=activity.regions.find(r=>r.provinceId===f.properties.id);if(!r)return null;const [x,y]=f.properties.label;return <g key={r.provinceId} className="economic-map-marks">
          {layer==='economy'&&r.resources.map((resource,i)=><g key={resource} transform={`translate(${x-10+i*20} ${y+20})`} className="resource-map-mark" role="img" aria-label={`${resource} kaynağı`}><title>{resource}</title>{resource==='Tahıl'?<path d="M0 7V-7M0-3L-4-6M0 0L4-4M0 3L-4 0M0 6L4 2"/>:resource==='Odun'?<path d="M0 7V2M-6 2L0-8L6 2ZM-4-2L0-9L4-2"/>:resource==='Hayvan'?<path d="M-6 2V-4H2L6-8L8-6L5-2V3M-6 0H5M-4 2V7M3 2V7"/>:resource==='Araç'?<path d="M-6 7L4-5M-3-8L7 1L9-2L0-10"/>:<path d="M-7 5L-4-4L1-7L6-2L8 5ZM-4-4L0 3L6-2M0 3V5"/>}</g>)}
          {(r.offers>0||r.working>0)&&<text x={x+12} y={y-12} className="market-map-label" aria-hidden="true">{r.offers>0?`${r.offers} satış`:''}{r.working>0?` · ${r.working}/${r.capacity} iş`:''}</text>}
          {r.openProposalId&&<g transform={`translate(${x-17} ${y-18})`} className="council-map-mark" role="img" aria-label="Yerel mecliste açık oylama"><path d="M-5-7H5V7H-5ZM-2-3H2M-2 0H2M-2 3H1"/><title>Açık meclis oylaması</title></g>}
        </g>;})}
        {view.zoom>1.3&&names&&map.geography.lakes.map(lake=><text key={lake.id} x={lake.label[0]} y={lake.label[1]} className="lake-label" aria-hidden="true">{lake.name}</text>)}
      </g>
      <g className="compass" transform="translate(884 87)" aria-hidden="true"><path d="M0-23V23M-15 0H15M0-23l-5 13h10Z"/><text y="-31" textAnchor="middle">K</text><circle r="18" fill="none" opacity=".5"/></g>
    </svg>
    <div className="map-legend" aria-label="Arazi işaretleri"><span>△ Dağ</span><span>⌒ Tepe</span><span>♧ Orman</span><span>≋ Ova</span><span className="water-legend">Su</span></div>
    <div className="map-hint" aria-live="polite">{hover ? world.provinces.find(p => p.id === hover)?.name : 'Bölge seç · Sürükleyerek gez'}</div>
    <div className="map-controls" aria-label="Harita kontrolleri"><button type="button" aria-label="Haritayı yakınlaştır" onClick={() => zoom(0.3)}>+</button><button type="button" aria-label="Haritayı uzaklaştır" onClick={() => zoom(-0.3)}>−</button><button type="button" aria-pressed={names} onClick={()=>setNames(!names)}>Adlar</button><button type="button" aria-label="Harita görünümünü sıfırla" onClick={() => setView({ x: 0, y: 0, zoom: 1 })}>Sıfırla</button></div>
  </div>;
  const [expanded,setExpanded]=useState(false);
  return <>
    <div className="map-view-actions"><span>{layer==='economy'?'Kaynaklar · Pazar ve üretim hareketliliği':layer==='terrain'?'Fiziki coğrafya · Arazi renkleri':'Devletler · Yerel meclisler'}</span><button aria-pressed={roads} onClick={()=>setRoads(!roads)}>Yollar</button><button onClick={()=>{setExpanded(true);dialogRef.current?.showModal();}}>Haritayı büyüt</button></div>
    {!expanded&&atlas}
    <dialog ref={dialogRef} className="atlas-dialog" aria-label="Geniş dünya haritası" onCancel={()=>setExpanded(false)} onClose={()=>setExpanded(false)}><div className="atlas-dialog-bar"><span>Aether dünya atlası</span><button onClick={()=>{dialogRef.current?.close();setExpanded(false);}}>Haritayı kapat</button></div>{expanded&&atlas}</dialog>
  </>;
}
