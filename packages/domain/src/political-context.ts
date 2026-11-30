import {eq,sql,and} from 'drizzle-orm';
import {citizenships,stateOffices,states,worlds,type Transaction} from '@aether/db';
import {WORLD_ID,worldClock} from '@aether/shared';
import {DomainError,recordEvent} from './core';
import type {Character} from './economy';
export async function office(tx:Transaction,stateId:string,lock=false){
  if(lock)await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${stateId},9009))`);
  const [o]=await tx.select().from(stateOffices).where(eq(stateOffices.stateId,stateId));if(!o)throw new DomainError('STATE_NOT_FOUND','Devlet kurumu bulunamadı.',404);return o;
}
export async function citizen(tx:Transaction,actor:Character,stateId:string){
  if(!(await tx.select().from(citizenships).where(and(eq(citizenships.characterId,actor.id),eq(citizenships.stateId,stateId)))).length)throw new DomainError('CITIZEN_REQUIRED','Bu işlem için devletin vatandaşı olmalısın.',403);
}
export async function politicsEvent(tx:Transaction,stateId:string,actorId:string,type:string,title:string,key:string,now:Date){
  const [s]=await tx.select().from(states).where(eq(states.id,stateId)),[world]=await tx.select().from(worlds).where(eq(worlds.id,WORLD_ID));
  await recordEvent(tx,{worldId:WORLD_ID,provinceId:s.capitalId,actorId,type,title,gameSeconds:worldClock(world.realEpoch,now,world.speed).gameSeconds,occurredAt:now,idempotencyKey:key,payload:{stateId}});
}
