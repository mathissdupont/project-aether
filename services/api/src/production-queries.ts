import {company} from '../../../packages/domain/src/enterprise-context';
import { and, asc, desc, eq } from 'drizzle-orm';
import { constructionProjects,characters, characterSkills, inventories, items, productionJobs, productionRecipes, productionSites, resourceDeposits, settlements, worlds,journeys, type Database } from '@aether/db';
import { WORLD_ID } from '@aether/shared';
import { MAX_VALUE } from '@aether/shared/economy';
import { scaleMaterials, type ProductionDto } from '@aether/shared/production';
import { DomainError } from '@aether/domain';
import { sourceAvailability } from '@aether/domain/production';
export async function getProduction(db:Database,playerId:string,organizationId:string|null=null):Promise<ProductionDto>{
  return db.transaction(async tx=>{
    const [actor]=await tx.select().from(characters).where(and(eq(characters.playerId,playerId),eq(characters.status,'active'),eq(characters.worldId,WORLD_ID)));
    if(!actor)throw new DomainError('ACTIVE_CHARACTER_REQUIRED','Üretim için aktif bir karakter gerekiyor.',403);
    if(organizationId)await company(tx,organizationId,actor,false,false,false);
    const [moving]=await tx.select({id:journeys.id}).from(journeys).where(and(eq(journeys.characterId,actor.id),eq(journeys.status,'travelling')));
    const [site]=await tx.select().from(productionSites).where(and(eq(productionSites.settlementId,actor.settlementId),eq(productionSites.worldId,WORLD_ID)));
    if(!site)throw new DomainError('PRODUCTION_NOT_READY','Bu yerleşimde üretim alanı henüz hazırlanmadı.',409);
    const [world]=await tx.select().from(worlds).where(eq(worlds.id,actor.worldId));
    const [town]=await tx.select().from(settlements).where(eq(settlements.id,actor.settlementId));
    const jobs=await tx.select().from(productionJobs).where(organizationId?eq(productionJobs.organizationId,organizationId):eq(productionJobs.characterId,actor.id)).orderBy(desc(productionJobs.startedAt),desc(productionJobs.id)).limit(30);
    const building=(await tx.select().from(constructionProjects).where(and(eq(constructionProjects.workerId,actor.id),eq(constructionProjects.status,'running')))).length>0;
    const active=(await tx.select().from(productionJobs).where(and(eq(productionJobs.characterId,actor.id),eq(productionJobs.status,'running')))).length>0;
    const occupied=(await tx.select({id:productionJobs.id}).from(productionJobs).where(and(eq(productionJobs.siteId,site.id),eq(productionJobs.status,'running')))).length;
    const stocks=await tx.select().from(inventories).where(and(organizationId?eq(inventories.organizationId,organizationId):eq(inventories.characterId,actor.id),eq(inventories.settlementId,actor.settlementId)));
    const skills=await tx.select().from(characterSkills).where(eq(characterSkills.characterId,actor.id));
    const catalog=await tx.select().from(items);
    const deposits=await tx.select().from(resourceDeposits).where(eq(resourceDeposits.provinceId,town.provinceId));
    const definitions=await tx.select().from(productionRecipes).orderBy(asc(productionRecipes.id),desc(productionRecipes.version));
    const seen=new Set<string>(),recipes:ProductionDto['recipes']=[];
    for(const row of definitions){
      if(seen.has(row.id))continue;seen.add(row.id);
      const definition=row.definition;let sourceAvailable:string|null=null;
      if(definition.source){
        const name=catalog.find(i=>i.id===definition.source!.itemId)?.name;let largest=0n;
        for(const deposit of deposits.filter(d=>d.resource===name)){const available=await sourceAvailability(tx,deposit.id);if(available>largest)largest=available;}
        sourceAvailable=largest.toString();
      }
      let reason:string|null=null;
      if(moving)reason='Yolculuk sırasında üretim yapamazsın.';
      else if(building)reason='İnşaat işin devam ediyor.';
      else if(active)reason='Devam eden üretimin var.';
      else if(occupied>=site.capacity)reason='Çalışma alanı dolu.';
      else if(site.technology!==definition.technology)reason='Gerekli altyapı yok.';
      else if(!skills.some(s=>s.name===definition.skill&&s.level>=definition.minimumSkill))reason='Gerekli beceri eksik.';
      else if(definition.source&&BigInt(sourceAvailable??'0')<BigInt(definition.source.quantity))reason='Bölgede yeterli kaynak yok.';
      else if(definition.inputs.some(m=>{const i=stocks.find(i=>i.itemId===m.itemId);return !i||i.quantity-i.reserved<BigInt(m.quantity);}))reason='Girdi stokları yetersiz.';
      else if(definition.outputs.some(m=>{const i=stocks.find(i=>i.itemId===m.itemId);return !i||i.quantity+i.incoming+BigInt(m.quantity)>MAX_VALUE;}))reason='Çıktı için stok alanı yetersiz.';
      recipes.push({...definition,sourceAvailable,canStart:!reason,unavailableReason:reason});
    }
    return {characterId:actor.id,serverNow:new Date().toISOString(),speed:world.speed,site:{id:site.id,name:site.name,capacity:site.capacity,occupied},recipes,jobs:jobs.map(j=>({id:j.id,organizationId:j.organizationId,recipeId:j.recipeId,recipeVersion:j.recipeVersion,name:j.definition.name,batches:String(j.batches),status:j.status,startedAt:j.startedAt.toISOString(),dueAt:j.dueAt.toISOString(),finishedAt:j.finishedAt?.toISOString()??null,inputs:scaleMaterials(j.definition.inputs,BigInt(j.batches)),outputs:scaleMaterials(j.definition.outputs,BigInt(j.batches)),attempts:j.attempts,lastErrorCode:j.lastErrorCode,nextAttemptAt:j.nextAttemptAt.toISOString()}))};
  },{isolationLevel:'repeatable read',accessMode:'read only'});
}
