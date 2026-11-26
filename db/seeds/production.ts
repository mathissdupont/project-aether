import { eq } from 'drizzle-orm';
import { productionRecipes, productionSites, provinces, resourceDeposits, settlements, type Transaction } from '@aether/db';
import { WORLD_ID } from '@aether/shared';
import { PRODUCTION_RECIPES } from '@aether/shared/production';
import { stableId } from './content';
export async function seedProduction(tx:Transaction){
  await tx.insert(productionRecipes).values(PRODUCTION_RECIPES.map(definition=>({id:definition.id,version:definition.version,definition}))).onConflictDoNothing();
  const towns=await tx.select({town:settlements,terrain:provinces.terrain}).from(settlements).innerJoin(provinces,eq(provinces.id,settlements.provinceId)).where(eq(provinces.worldId,WORLD_ID));
  for(const {town} of towns){
    await tx.insert(productionSites).values({id:stableId(`m3-site:${town.id}`),worldId:WORLD_ID,settlementId:town.id,name:`${town.name} ortak çalışma alanı`,capacity:2}).onConflictDoNothing();
    const deposits=await tx.select().from(resourceDeposits).where(eq(resourceDeposits.provinceId,town.provinceId));
    // M1 left a few provinces with only processed goods as placeholder deposits.
    // Add one finite raw resource there; never replace existing source capacities.
    if(!deposits.some(d=>['Tahıl','Odun','Taş','Demir cevheri'].includes(d.resource)))await tx.insert(resourceDeposits).values({id:stableId(`m3-starter-source:${town.provinceId}`),provinceId:town.provinceId,resource:'Odun',capacity:1000n}).onConflictDoNothing();
  }
}
