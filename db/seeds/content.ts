import { createHash } from 'node:crypto';
import { WORLD_ID, type Terrain } from '@aether/shared';

export const SEED_VERSION = 'aether-m1-v1';
export const REAL_EPOCH = new Date('2026-11-23T00:00:00.000Z');
export function stableId(key: string) {
  const hex = createHash('sha256').update(`${SEED_VERSION}:${key}`).digest('hex');
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-4${hex.slice(13,16)}-8${hex.slice(17,20)}-${hex.slice(20,32)}`;
}
export const provinceNames = ['Kıraçburun','Serinova','Gümüşsırt','Ulugeçit','Çamlık','Kuzeybağ','Söğüteli','Sarnıç','Akarsu','Yüksekova','Kızıltaş','Doğueşik','Batıkoru','Çataldere','Gökbel','Yelhisar','Kehribar','Tuzkıyı','Maviyaka','Güneybağ','Işıkburnu','Sedefkıyı','Yelkapı','Duruada','Yabanova','Eskiyol','Taşlıbel','Derinorman','Kumluk','Saklıvadi','Kavakeli','Gölbaşı','Güneygeçit','Sonkoru','Çorakdüz','Uzakburun'];
// Four connected five-province territories, four separate city states, twelve local communities.
const stateMembers = [[0,1,2,6,7], [3,4,5,9,10], [12,13,18,19,24], [16,17,22,23,29], [8], [14], [20], [27]];
const stateNames = ['Veyra Birliği','Orsan Krallığı','Talven Meclisi','Serev Hanlığı','Neris','İlyra','Ostel','Miren'];
const colors = ['#758a74','#927763','#798ca1','#a18d59','#8a779b','#a57e89','#739c9a','#a19985'];
const governments = ['Kentler birliği','Kalıtsal krallık','Bölge meclisi','Hanlık','Şehir meclisi','Şehir meclisi','Tüccar meclisi','Yerel meclis'];
const terrains: Terrain[] = ['kıyı','ova','dağ','dağ','orman','kıyı','orman','vadi','ova','bozkır','dağ','bozkır','orman','vadi','ova','bozkır','ova','kıyı','kıyı','ova','kıyı','dağ','vadi','kıyı','ova','bozkır','dağ','orman','kıyı','vadi','ova','vadi','dağ','orman','bozkır','kıyı'];
export const seedStates = stateNames.map((name, i) => ({ id: stableId(`state:${i}`), worldId: WORLD_ID, name, kind: i < 4 ? 'established' as const : 'city' as const, color: colors[i], government: governments[i], capitalId: stableId(`province:${stateMembers[i][0]}`) }));
export const seedProvinces = provinceNames.map((name, i) => ({ id: stableId(`province:${i}`), worldId: WORLD_ID, name, terrain: terrains[i] }));
export const ownerOf = (index: number) => { const state = stateMembers.findIndex(m => m.includes(index)); return state < 0 ? null : seedStates[state]; };
export const seedSettlements = seedProvinces.map((p, i) => {
  const state = ownerOf(i);
  const capital = state?.capitalId === p.id;
  return { id: stableId(`settlement:${i}`), provinceId: p.id, name: capital ? (state!.kind === 'city' ? state!.name : `${p.name} Şehri`) : `${p.name} ${i % 3 === 0 ? 'Kasabası' : 'Köyü'}`, kind: capital ? 'city' as const : i % 3 === 0 ? 'town' as const : 'village' as const };
});
export const seedTerritories = stateMembers.flatMap((members, s) => members.flatMap(p => (['sovereignty','control'] as const).map(relation => ({ id: stableId(`territory:${s}:${p}:${relation}`), stateId: seedStates[s].id, provinceId: seedProvinces[p].id, relation, validFrom: REAL_EPOCH }))));
export const seedCohorts = seedProvinces.flatMap((p, i) => ['Çiftçiler','Zanaatkârlar','Yerleşim halkı'].map((occupation, j) => ({ id: stableId(`cohort:${i}:${j}`), provinceId: p.id, occupation, population: 400 + ((i * 7919 + j * 1931) % 4100) })));
const resourceNames = ['Tahıl','Odun','Taş','Demir cevheri','İşlenmiş metal','Yakıt','Araç','Hayvan'];
export const seedResources = seedProvinces.flatMap((p, i) => [0,1].map(j => ({ id: stableId(`resource:${i}:${j}`), provinceId: p.id, resource: resourceNames[(i + j * 3) % 8], capacity: 1000 + ((i * 373 + j * 103) % 9000) })));
const firstNames = ['Aren','Derya','Selin','Toran','Elva','Miran','Narin','Saren','Vera','Oren'];
const lastNames = ['Koru','Sedef','Yalın','Erden','Gökbel'];
const roles = ['Yerel yönetici','Tüccar','Zanaatkâr','Araştırmacı','Siyasetçi','Komutan','Çiftçi'];
export const seedNpcs = Array.from({ length: 50 }, (_, i) => {
  const location = i < 8 ? seedProvinces.findIndex(p => p.id === seedStates[i].capitalId) : (i * 7 + 3) % 36;
  const state = ownerOf(location);
  return { character: { id: stableId(`npc:${i}`), worldId: WORLD_ID, isNpc: true, name: `${firstNames[i % 10]} ${lastNames[Math.floor(i / 10)]}`, status: 'active' as const, settlementId: seedSettlements[location].id, startPath: state?.kind === 'established' ? 'citizen' as const : 'independent' as const, birthGameSeconds: -(22 + i % 31) * 365 * 86400, createdAt: REAL_EPOCH }, profile: { characterId: stableId(`npc:${i}`), role: i < 8 ? 'Devlet temsilcisi' : roles[i % roles.length], personality: { ambition: (i * 37 % 100) / 100, caution: (i * 53 % 100) / 100 }, goal: i % 2 ? 'Yerleşimin refahını artırmak' : 'Üretim bilgisini geliştirmek', nextDecisionAt: new Date(REAL_EPOCH.getTime() + (i + 1) * 900000) }, citizenshipId: state?.kind === 'established' ? state.id : null };
});
