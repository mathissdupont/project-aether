import {describe,expect,it} from 'vitest';
import {travelDuration,travelStartInput} from '@aether/shared/travel';
import {travelDefinitions} from '../../db/seeds/travel';
import {seedSettlements,stableId} from '../../db/seeds/content';
import map from '../../packages/shared/src/world-map.json';
import type {MapPoint} from '@aether/shared';
const inRing=([x,y]:MapPoint,ring:number[][])=>{let yes=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i],b=ring[j];if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])yes=!yes;}return yes;};
describe('travel contract and geographic routes',()=>{
  it('bounds total cargo, rejects duplicates and rejects client-owned timing',()=>{
    const routeId=stableId('route'),itemId=stableId('item');expect(travelStartInput.parse({routeId})).toEqual({routeId,cargo:[]});
    expect(travelStartInput.safeParse({routeId,cargo:[{itemId,quantity:'20'}]}).success).toBe(true);
    for(const input of [{routeId,dueAt:'2000-01-01'},{routeId,cargo:[{itemId,quantity:'11'},{itemId:stableId('item2'),quantity:'10'}]},{routeId,cargo:[{itemId,quantity:'1'},{itemId,quantity:'1'}]},{routeId,cargo:[{itemId,quantity:'1'.repeat(200)}]}])expect(travelStartInput.safeParse(input).success).toBe(false);
  });
  it('makes cargo affect duration in world seconds without floating point money or quantities',()=>{expect(travelDuration(240,20n)).toBe(540);expect(travelDuration(240,0n)/4).toBe(60);expect(()=>travelDuration(240,21n)).toThrow();expect(()=>travelDuration(0,0n)).toThrow();});
  it('connects all 36 settlements with versioned routes while keeping land adjacency intact',()=>{
    const routes=travelDefinitions();expect(routes).toHaveLength(73);expect(new Set(routes.map(r=>r.id)).size).toBe(73);expect(routes.filter(r=>r.kind==='land')).toHaveLength(map.edges.length);
    const reached=new Set([seedSettlements[0].id]);let last=0;while(last!==reached.size){last=reached.size;for(const r of routes){if(reached.has(r.fromId))reached.add(r.toId);if(reached.has(r.toId))reached.add(r.fromId);}}expect(reached.size).toBe(36);
  });
  it('keeps every land segment off the sea and real lake interiors',()=>{
    const roads=travelDefinitions().filter(r=>r.kind==='land');
    for(const r of roads){
      const provinceId=seedSettlements.find(s=>s.id===r.fromId)!.provinceId,feature=map.features.find(f=>f.properties.id===provinceId)!,mass=map.geography.landmasses.find(m=>m.id===feature.properties.landmass)!;
      const path=r.path;expect(path.length).toBeGreaterThan(1);
      for(let i=1;i<path.length;i++){const a=path[i-1],b=path[i],steps=Math.ceil(Math.hypot(a[0]-b[0],a[1]-b[1])/2);
        for(let n=0;n<=steps;n++){const p:MapPoint=[a[0]+(b[0]-a[0])*n/steps,a[1]+(b[1]-a[1])*n/steps];expect(mass.geometry.coordinates.some(poly=>inRing(p,poly[0])&&!poly.slice(1).some(hole=>inRing(p,hole))),r.id).toBe(true);for(const lake of map.geography.lakes)expect(inRing(p,lake.ring),lake.name).toBe(false);}
      }
    }
  });
});
