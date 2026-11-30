import { z } from 'zod';

export const WORLD_ID = '00000000-0000-4000-8000-000000000001';
export { WORLD_SPEED, TICK_MS, calendar, worldClock, formatCalendar } from './clock';
export const characterInput = z.object({
  name: z.string().trim().min(3).max(40).regex(/^[\p{L}\p{M} '’-]+$/u, 'Yalnızca harf, boşluk ve kesme işareti kullanın.'),
  settlementId: z.string().uuid(),
  startPath: z.enum(['citizen', 'independent', 'stateless']),
}).strict();
export const credentialsInput = z.object({ email: z.string().trim().toLowerCase().email().max(254), password: z.string().min(12).max(128) }).strict();
export const registerInput = credentialsInput.extend({ name: z.string().trim().min(2).max(60) });
export type CharacterInput = z.infer<typeof characterInput>;
export type StartPath = CharacterInput['startPath'];
export type Terrain = 'ova' | 'orman' | 'dağ' | 'bozkır' | 'kıyı' | 'vadi';
export type StateDto = { id: string; name: string; kind: 'established' | 'city'; color: string; government: string; capitalId: string; representative?:{name:string;isNpc:boolean;termEndsAt:string}|null };
export type ProvinceDto = { id: string; name: string; terrain: Terrain; sovereignId: string | null; controllerId: string | null; population: number };
export type SettlementDto = { id: string; provinceId: string; name: string; kind: 'city' | 'town' | 'village'; stateId: string | null };
export type ClockDto = { serverNow: string; realEpoch: string; speed: number; gameSeconds: number; year: number; month: number; day: number; hour: number; minute: number };
export type WorldDto = { id: string; name: string; seedVersion: string; clock: ClockDto; provinces: ProvinceDto[]; states: StateDto[]; settlements: SettlementDto[] };
export type CharacterDto = { id: string; name: string; status: 'active' | 'retired' | 'dead'; settlementId: string; homeSettlementId?:string; startPath: StartPath; birthGameSeconds: number; citizenshipId: string | null; skills: { name: string; level: number }[] };
export type MeDto = { player: { id: string; name: string }; character: CharacterDto | null };
export type EventDto = { id: string; type: string; title: string; gameSeconds: number; occurredAt: string; provinceId: string | null; correctionEventId: string | null };
export type ProvinceDetailDto = ProvinceDto & { neighbors: { id: string; name: string }[]; claims: { stateId: string; name: string }[]; settlements: SettlementDto[]; resources: string[]; npcs: { id: string; name: string; role: string; isNpc: true }[] };
export type MapPoint = [number, number];
export type MapGeometry = { type: 'MultiPolygon'; coordinates: MapPoint[][][] };
export type MapFeature = { type: 'Feature'; properties: { id: string; label: MapPoint; landmass: string }; geometry: MapGeometry };
export type WorldMap = {
  type: 'FeatureCollection'; version: string; features: MapFeature[]; edges: [string, string][];
  geography: {
    landmasses: { id: string; name: string; geometry: MapGeometry; provinceIds: string[] }[];
    lakes: { id: string; name: string; ring: MapPoint[]; label: MapPoint }[];
    rivers: { id: string; name: string; points: MapPoint[]; width: number }[];
    relief: { kind: 'mountain' | 'hill' | 'forest' | 'plain' | 'steppe'; at: MapPoint; size: number }[];
    labels: { name: string; at: MapPoint; kind: 'sea' | 'range' | 'region'; angle: number }[];
  };
};
