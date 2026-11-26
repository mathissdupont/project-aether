import { writeFileSync } from 'node:fs';
import { Delaunay } from 'd3-delaunay';
import clipping, { type MultiPolygon, type Pair } from 'polygon-clipping';
import { seedProvinces } from '../db/seeds/content';
import type { MapGeometry, MapPoint, WorldMap } from '@aether/shared';
import { centers, geographicLabels, lakes, landmasses, rivers } from './map-geography';

const round=(value:number)=>Math.round(value*10000)/10000;
const random=(seed:number)=>{const n=Math.sin(seed*127.1+311.7)*43758.5453;return n-Math.floor(n);};
const closed=(ring:MapPoint[])=>[...ring,ring[0]];
// Authored, non-convex coasts are deterministically subdivided into coves and headlands.
function rugged(ring:MapPoint[],seed:number):MapPoint[]{
  const points:MapPoint[]=[];
  ring.forEach((a,i)=>{
    const b=ring[(i+1)%ring.length],dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy),count=Math.ceil(length/4);
    for(let j=0;j<count;j++){const t=j/count,offset=j?Math.sin(Math.PI*t)*(random(seed+i*19+j*7)-.5)*5:0;points.push([round(a[0]+dx*t-dy/length*offset),round(a[1]+dy*t+dx/length*offset)]);}
  });return closed(points);
}
// The same field on both sides keeps political boundaries coincident.
function warp([x,y]:Pair):MapPoint{return [round(x+2.6*Math.sin(y/15)+1.2*Math.sin(x/11+y/9)),round(y+2.8*Math.sin(x/17)+1.1*Math.sin(y/10-x/8))];}
function deform(ring:Pair[]):MapPoint[]{
  const points:MapPoint[]=[];
  for(let i=0;i<ring.length-1;i++){
    const a=ring[i],b=ring[i+1],count=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/4));
    for(let j=0;j<count;j++){const t=j/count;points.push(warp([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]));}
  }return closed(points);
}
const transform=(polygons:MultiPolygon):MapGeometry=>({type:'MultiPolygon',coordinates:polygons.map(p=>p.map(deform))});
const inRing=([x,y]:MapPoint,ring:Pair[])=>{let inside=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i],b=ring[j];if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])inside=!inside;}return inside;};
const inLand=(point:MapPoint,polygons:MultiPolygon)=>polygons.some(p=>inRing(point,p[0])&&!p.slice(1).some(r=>inRing(point,r)));

const lakeRings=lakes.map((lake,i)=>rugged(lake.ring,700+i));
const features:WorldMap['features']=[],land:WorldMap['geography']['landmasses']=[];
const raw=new Map<string,MultiPolygon>();
const labelPositions:Record<number,MapPoint>={20:[192,504],24:[247,536],28:[708,437],30:[290,585],31:[327,519]};
for(const [index,mass] of landmasses.entries()){
  const coast=rugged(mass.coast,100+index),shape=clipping.difference([coast],...lakeRings.map(r=>[r]));
  const delaunay=Delaunay.from(mass.members.map(i=>centers[i])),voronoi=delaunay.voronoi([0,0,940,740]);
  for(const [local,provinceIndex] of mass.members.entries()){
    const id=seedProvinces[provinceIndex].id,cell=voronoi.cellPolygon(local)!,polygons=clipping.intersection([cell as Pair[]],shape);
    if(!polygons.length||!inLand(centers[provinceIndex],polygons))throw new Error(`Invalid province center: ${seedProvinces[provinceIndex].name}`);
    raw.set(id,polygons);
    features.push({type:'Feature',properties:{id,label:warp(labelPositions[provinceIndex]??centers[provinceIndex]),landmass:mass.id},geometry:transform(polygons)});
  }
  land.push({id:mass.id,name:mass.name,provinceIds:mass.members.map(i=>seedProvinces[i].id),geometry:transform(shape)});
}
features.sort((a,b)=>seedProvinces.findIndex(p=>p.id===a.properties.id)-seedProvinces.findIndex(p=>p.id===b.properties.id));

// Compare clipped boundary segments: corner contact and opposite shores are not land adjacency.
function sharedBoundary(a:MultiPolygon,b:MultiPolygon){
  for(const pa of a)for(const ra of pa)for(let i=0;i<ra.length-1;i++){
    const p=ra[i],q=ra[i+1],dx=q[0]-p[0],dy=q[1]-p[1],length=Math.hypot(dx,dy);if(length<.01)continue;
    for(const pb of b)for(const rb of pb)for(let j=0;j<rb.length-1;j++){
      const u=rb[j],v=rb[j+1],cross=(r:Pair)=>Math.abs(dx*(r[1]-p[1])-dy*(r[0]-p[0]))/length;
      if(cross(u)>.001||cross(v)>.001)continue;
      const along=(r:Pair)=>((r[0]-p[0])*dx+(r[1]-p[1])*dy)/length;
      if(Math.min(length,Math.max(along(u),along(v)))-Math.max(0,Math.min(along(u),along(v)))>.1)return true;
    }
  }return false;
}
const edges:WorldMap['edges']=[];
for(let i=0;i<features.length;i++)for(let j=i+1;j<features.length;j++){
  const a=features[i],b=features[j];
  if(a.properties.landmass===b.properties.landmass&&sharedBoundary(raw.get(a.properties.id)!,raw.get(b.properties.id)!))edges.push([a.properties.id,b.properties.id].sort() as [string,string]);
}
const relief:WorldMap['geography']['relief']=[];
// Marks are clipped to the existing province terrain, never scattered over water.
for(let i=0;i<seedProvinces.length;i++){
  const province=seedProvinces[i],shape=raw.get(province.id)!,center=centers[i];
  const kind=province.terrain==='dağ'?'mountain':province.terrain==='orman'?'forest':province.terrain==='bozkır'?'steppe':province.terrain==='ova'?'plain':'hill';
  const spacing=kind==='forest'?10:kind==='mountain'?16:23;
  for(let y=center[1]-72;y<center[1]+76;y+=spacing)for(let x=center[0]-72;x<center[0]+76;x+=spacing){
    const seed=i*10000+x*7+y*19,at:MapPoint=[x+(random(seed)-.5)*spacing*.65,y+(random(seed+1)-.5)*spacing*.65];
    if(Math.hypot(at[0]-center[0],at[1]-center[1])<22||!inLand(at,shape))continue;
    if(kind==='plain'&&random(seed+2)>.55)continue;
    relief.push({kind,at:warp(at),size:round((kind==='mountain'?9:kind==='forest'?4:5)*(0.7+random(seed+3)*.6))});
  }
}
const map:WorldMap={type:'FeatureCollection',version:'aether-map-v2',features,edges,geography:{landmasses:land,lakes:lakes.map((lake,i)=>({...lake,ring:deform(lakeRings[i]),label:warp(lake.label)})),rivers:rivers.map(r=>({...r,points:r.points.map(warp)})),relief,labels:geographicLabels.map(l=>({...l,at:warp(l.at)}))}};
writeFileSync('packages/shared/src/world-map.json',JSON.stringify(map,null,2)+'\n');
console.log(`${features.length} bölge, ${edges.length} kara bağlantısı, ${land.length} kara parçası, ${lakes.length} göl, ${rivers.length} akarsu, ${relief.length} arazi işareti.`);
