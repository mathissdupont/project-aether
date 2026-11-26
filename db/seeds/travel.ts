import {travelRoutes,type Transaction} from '@aether/db';
import type {MapPoint,MapFeature,WorldMap} from '@aether/shared';
import mapData from '../../packages/shared/src/world-map.json';
import {WORLD_ID} from '@aether/shared';
import {seedProvinces,seedSettlements,stableId} from './content';
const map=mapData as WorldMap;
const inRing=([x,y]:MapPoint,ring:MapPoint[])=>{let inside=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i],b=ring[j];if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])inside=!inside;}return inside;};
const inside=(f:MapFeature,p:MapPoint)=>f.geometry.coordinates.some(poly=>inRing(p,poly[0])&&!poly.slice(1).some(r=>inRing(p,r)));
/** A bounded grid route on the shared landmass, avoiding lake interiors and sea. */
function landPath(a:MapFeature,b:MapFeature,step=8):MapPoint[]{
  const land={...a,geometry:map.geography.landmasses.find(m=>m.id===a.properties.landmass)!.geometry};
  const onLand=(p:MapPoint)=>inside(land,p)&&!map.geography.lakes.some(l=>inRing(p,l.ring));
  const boundaries=[...land.geometry.coordinates.flat(),...map.geography.lakes.map(l=>l.ring)].flatMap(r=>r.slice(1).map((p,i)=>[r[i],p] as const));
  const cross=(a:MapPoint,b:MapPoint,c:MapPoint)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
  const clearSegment=(a:MapPoint,b:MapPoint)=>!boundaries.some(([c,d])=>
    Math.max(a[0],b[0])>=Math.min(c[0],d[0])&&Math.min(a[0],b[0])<=Math.max(c[0],d[0])&&
    Math.max(a[1],b[1])>=Math.min(c[1],d[1])&&Math.min(a[1],b[1])<=Math.max(c[1],d[1])&&
    cross(a,b,c)*cross(a,b,d)<=0&&cross(c,d,a)*cross(c,d,b)<=0);
  const coordinates=land.geometry.coordinates.flat(2);
  const minX=Math.floor(Math.min(...coordinates.map(p=>p[0]))/step)*step,minY=Math.floor(Math.min(...coordinates.map(p=>p[1]))/step)*step;
  const cols=Math.ceil((Math.max(...coordinates.map(p=>p[0]))-minX)/step)+1,rows=Math.ceil((Math.max(...coordinates.map(p=>p[1]))-minY)/step)+1;
  const point=(id:number):MapPoint=>[minX+(id%cols)*step,minY+Math.floor(id/cols)*step];
  const walk=Array.from({length:cols*rows},(_,id)=>onLand(point(id)));
  const nearest=(f:MapFeature)=>walk.reduce((best,yes,id)=>yes&&inside(f,point(id))&&(best<0||Math.hypot(point(id)[0]-f.properties.label[0],point(id)[1]-f.properties.label[1])<Math.hypot(point(best)[0]-f.properties.label[0],point(best)[1]-f.properties.label[1]))?id:best,-1);
  const start=nearest(a),end=nearest(b);if(start<0||end<0)throw new Error('Route has no land anchor');
  const distance=new Map([[start,0]]),previous=new Map<number,number>(),open=new Set([start]),closed=new Set<number>();
  while(open.size){let current=-1,best=Infinity;for(const id of open){const p=point(id),goal=point(end),score=distance.get(id)!+Math.hypot(p[0]-goal[0],p[1]-goal[1]);if(score<best){best=score;current=id;}}
    if(current===end){const path=[point(end)];let id=end;while(previous.has(id)){id=previous.get(id)!;path.push(point(id));}path.reverse();return path.filter((p,i)=>i===0||i===path.length-1||(p[0]-path[i-1][0])*(path[i+1][1]-p[1])!==(p[1]-path[i-1][1])*(path[i+1][0]-p[0]));}
    open.delete(current);closed.add(current);const x=current%cols,y=Math.floor(current/cols);
    for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){if(!dx&&!dy)continue;const nx=x+dx,ny=y+dy,id=ny*cols+nx;if(nx<0||ny<0||nx>=cols||ny>=rows||!walk[id]||closed.has(id))continue;if(dx&&dy&&(!walk[y*cols+nx]||!walk[ny*cols+x]))continue;if(!clearSegment(point(current),point(id)))continue;const next=distance.get(current)!+Math.hypot(dx,dy)*step;if(next<(distance.get(id)??Infinity)){distance.set(id,next);previous.set(id,current);open.add(id);}}
  }
  if(step===8)return landPath(a,b,4);throw new Error(`Disconnected land route ${a.properties.id}:${b.properties.id}`);
}
let definitions:typeof travelRoutes.$inferInsert[]|null=null;
export function travelDefinitions(){
  if(definitions)return definitions;
  definitions=map.edges.map(([a,b])=>{
    const from=seedSettlements.find(s=>s.provinceId===a)!,to=seedSettlements.find(s=>s.provinceId===b)!,first=map.features.find(f=>f.properties.id===a)!,second=map.features.find(f=>f.properties.id===b)!;
    let path=landPath(first,second);const [fromId,toId]=[from.id,to.id].sort();if(fromId!==from.id)path=path.reverse();
    const difficulty=Math.max(...[a,b].map(id=>{const t=seedProvinces.find(p=>p.id===id)!.terrain;return t==='dağ'?1.6:t==='orman'?1.3:1;}));
    const length=path.slice(1).reduce((sum,p,i)=>sum+Math.hypot(p[0]-path[i][0],p[1]-path[i][1]),0);
    return {id:stableId(`m6-road-v2:${fromId}:${toId}`),worldId:WORLD_ID,fromId,toId,kind:'land' as const,durationGameSeconds:Math.max(240,Math.ceil(length*6*difficulty/30)*30),version:2,path};
  });
  for(const [a,b,via] of [[5,17,[[610,227],[650,224],[674,231]]],[21,27,[[575,455],[633,515],[647,563],[606,594]]]] as [number,number,MapPoint[]][]){
    let path=[map.features[a].properties.label,...via,map.features[b].properties.label];const [fromId,toId]=[seedSettlements[a].id,seedSettlements[b].id].sort();if(fromId!==seedSettlements[a].id)path=path.reverse();
    definitions.push({id:stableId(`m6-boat-v2:${fromId}:${toId}`),worldId:WORLD_ID,fromId,toId,kind:'sea',durationGameSeconds:1440,version:2,path});
  }return definitions;
}
export async function seedTravel(tx:Transaction){await tx.insert(travelRoutes).values(travelDefinitions()).onConflictDoNothing();}
