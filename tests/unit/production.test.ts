import { describe,expect,it } from 'vitest';
import { PRODUCTION_RECIPES,productionDueAt,productionStartInput,scaleMaterials } from '@aether/shared/production';
import { ITEM_CATALOG } from '@aether/shared/economy';
describe('versioned production rules',()=>{
  it('defines seven early-civilization recipes with positive exact material quantities',()=>{
    expect(PRODUCTION_RECIPES).toHaveLength(7);
    for(const r of PRODUCTION_RECIPES){expect(r.version).toBe(1);expect(r.durationGameSeconds).toBeGreaterThan(0);expect(r.outputs.length).toBeGreaterThan(0);for(const m of [...r.inputs,...r.outputs,...(r.source?[r.source]:[])]){expect(BigInt(m.quantity)).toBeGreaterThan(0n);expect(ITEM_CATALOG.some(i=>i.id===m.itemId)).toBe(true);}expect(r.inputs.every(i=>!r.outputs.some(o=>o.itemId===i.itemId))).toBe(true);}
  });
  it('resolves ten game minutes as two and a half real minutes at 4x',()=>expect(productionDueAt(new Date('2026-11-24T00:00:00Z'),600,1n,4).toISOString()).toBe('2026-11-24T00:02:30.000Z'));
  it('scales duration and inputs by the number of batches',()=>{expect(scaleMaterials([{itemId:'wood',quantity:'2'}],100n)).toEqual([{itemId:'wood',quantity:'200'}]);expect(productionDueAt(new Date(0),600,100n,4).getTime()).toBe(15000000);});
  for(const batches of ['0','101','1.5','abc','9999999999999999999',1])it(`rejects invalid batch count ${batches}`,()=>expect(productionStartInput.safeParse({siteId:ITEM_CATALOG[0].id,recipeId:'gather-wood',batches}).success).toBe(false));
  it('rejects client-supplied output, time, status and actor overrides',()=>expect(productionStartInput.safeParse({siteId:ITEM_CATALOG[0].id,recipeId:'gather-wood',batches:'1',dueAt:'2020-01-01',outputs:[],characterId:ITEM_CATALOG[1].id,status:'completed'}).success).toBe(false));
});
