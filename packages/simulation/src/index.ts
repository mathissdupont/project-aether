import {processDueConstruction} from '@aether/domain/construction';
import {processDueApplications,processDueMeetings} from '@aether/domain/participation';
import {processDueElections} from '@aether/domain/politics';
import {processDueCivic} from '@aether/domain/civic';
import { and, eq, sql } from 'drizzle-orm';
import { worlds, worldTicks, type Database } from '@aether/db';
import { TICK_MS, WORLD_ID } from '@aether/shared';
import { processDueProduction } from '@aether/domain/production';
import { processDueNpcs } from '@aether/domain/npc';
import {processDueTravel} from '@aether/domain/travel';
/** A checkpoint is separate from job commits; retrying a tick still scans pending work. */
export async function checkpointWorld(db: Database, now = new Date()) {
  return db.transaction(async tx => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(68120401)`);
    const [world] = await tx.select().from(worlds).where(eq(worlds.id, WORLD_ID));
    if (!world) throw new Error('World not seeded');
    const tickIndex = Math.max(0, Math.floor((now.getTime() - world.realEpoch.getTime()) / TICK_MS));
    const inserted = await tx.insert(worldTicks).values({ worldId: world.id, tickIndex, algorithmVersion: 'm1-clock-v1', processedAt: now }).onConflictDoNothing().returning();
    return { tickIndex, processed: inserted.length === 1 };
  });
}
export async function lastCheckpoint(db: Database) {
  return db.select().from(worldTicks).where(and(eq(worldTicks.worldId, WORLD_ID))).orderBy(sql`${worldTicks.tickIndex} DESC`).limit(1);
}
export async function runWorldCycle(db:Database,now=new Date(),limit=25,options:{npcLimit?:number}={}){
  const checkpoint=await checkpointWorld(db,now);
  const admissions=await processDueApplications(db,now,limit);
  const campaigns=await processDueMeetings(db,now,limit);
  const elections=await processDueElections(db,now,limit);
  const civic=await processDueCivic(db,now,limit);
  const construction=await processDueConstruction(db,now,limit);
  const travel=await processDueTravel(db,now,limit);
  const production=await processDueProduction(db,now,limit);
  const npcs=options.npcLimit===0?null:await processDueNpcs(db,now,options.npcLimit??10);
  return {...checkpoint,admissions,campaigns,elections,civic,construction,travel,production,npcs};
}
