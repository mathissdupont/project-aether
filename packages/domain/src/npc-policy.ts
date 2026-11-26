import {createHash} from 'node:crypto';
import type {ProductionStartInput} from '@aether/shared/production';
import type {SellOrderInput} from '@aether/shared/economy';

export const NPC_ALGORITHM='npc-economy-v1';
export type NpcBehavior='producer'|'trader'|'observer';
export const npcBehavior=(role:string):NpcBehavior=>role==='Tüccar'?'trader':['Çiftçi','Zanaatkâr'].includes(role)?'producer':'observer';
export type NpcObservation={
  actorId:string;role:string;personality:{ambition:number;caution:number};balance:string;siteId:string;
  stocks:{itemId:string;code:string;quantity:string;available:string;incoming:string}[];
  ownOffers:{itemId:string}[];
  localOffers:{id:string;sellerId:string;itemId:string;quantity:string;unitPrice:string}[];
  recipes:{id:string;inputs:{itemId:string;quantity:string}[];outputs:{itemId:string;quantity:string}[];ready:boolean}[];
  recent:{action:string;itemId:string|null}[];
};
export type NpcPlan=
  |{action:'produce';input:ProductionStartInput;reason:string}
  |{action:'sell';input:SellOrderInput;reason:string}
  |{action:'buy';input:{orderId:string;itemId:string};reason:string}
  |{action:'wait';input:Record<string,never>;reason:string};
export const seededScore=(seed:string,key:string)=>createHash('sha256').update(`${seed}:${key}`).digest().readUInt32BE(0)/4294967296;
const min=(a:bigint,b:bigint)=>a<b?a:b;
function reservationPrice(observation:NpcObservation,itemId:string,seed:string){
  const code=observation.stocks.find(s=>s.itemId===itemId)?.code;
  const weight=code==='tool'?5:code==='metal'?3:code==='fuel'?2:1;
  return BigInt(weight*(2+Math.floor(seededScore(seed,`price:${itemId}`)*4)));
}

/** Pure, deterministic policy. Only its bounded, actor-scoped observation can affect a choice. */
export function decideNpc(observation:NpcObservation,seed:string):NpcPlan{
  const behavior=npcBehavior(observation.role);
  if(behavior==='observer')return {action:'wait',input:{},reason:'ROLE_NOT_ECONOMIC'};
  const candidates:{score:number;key:string;plan:NpcPlan}[]=[];
  const add=(score:number,key:string,plan:NpcPlan)=>candidates.push({score:score+seededScore(seed,key)*8,key,plan});
  const stocks=new Map(observation.stocks.map(s=>[s.itemId,s]));
  if(observation.ownOffers.length<2){
    for(const stock of observation.stocks){
      const keep=behavior==='producer'&&observation.role==='Zanaatkâr'&&['wood','iron-ore','fuel','metal'].includes(stock.code)?2n:0n;
      const available=BigInt(stock.available)-keep;
      if(available<1n||observation.ownOffers.some(o=>o.itemId===stock.itemId))continue;
      const quantity=min(3n,available),asks=observation.localOffers.filter(o=>o.itemId===stock.itemId&&o.sellerId!==observation.actorId).map(o=>BigInt(o.unitPrice));
      const lowest=asks.reduce<bigint|null>((best,p)=>best===null||p<best?p:best,null);
      // These are the individual NPC's asks, not enforced market prices or guaranteed buyers.
      const ownAsk=reservationPrice(observation,stock.itemId,seed);
      const price=lowest===null?ownAsk:min(ownAsk,lowest*(90n+BigInt(Math.floor(seededScore(seed,`ask:${stock.itemId}`)*21)))/100n||1n);
      add(behavior==='trader'?90:62,`sell:${stock.itemId}`,{action:'sell',input:{itemId:stock.itemId,quantity:quantity.toString(),unitPrice:price.toString()},reason:'SELL_AVAILABLE_STOCK'});
    }
  }
  const balance=BigInt(observation.balance),budget=min(20n,balance/4n);
  const needed=new Set(observation.recipes.filter(r=>r.inputs.length).flatMap(r=>r.inputs.filter(m=>BigInt(stocks.get(m.itemId)?.available??'0')<BigInt(m.quantity)).map(m=>m.itemId)));
  for(const offer of observation.localOffers){
    if(offer.sellerId===observation.actorId)continue;
    const stock=stocks.get(offer.itemId);if(!stock)continue;
    const quantity=BigInt(offer.quantity),price=BigInt(offer.unitPrice);
    if(quantity>3n||quantity*price>budget||price>reservationPrice(observation,offer.itemId,seed))continue;
    if(BigInt(stock.quantity)+BigInt(stock.incoming)+quantity>8n)continue;
    if(behavior==='producer'&&!needed.has(offer.itemId))continue;
    if(observation.recent.some(r=>r.action==='buy'&&r.itemId===offer.itemId))continue;
    add(behavior==='trader'?72:70,`buy:${offer.id}`,{action:'buy',input:{orderId:offer.id,itemId:offer.itemId},reason:behavior==='trader'?'BUY_WITHIN_TRADE_BUDGET':'BUY_MISSING_INPUT'});
  }
  for(const recipe of observation.recipes){
    if(!recipe.ready)continue;
    const limit=recipe.inputs.length?4n:8n;
    if(recipe.outputs.some(m=>{const s=stocks.get(m.itemId);return !s||BigInt(s.quantity)+BigInt(s.incoming)+BigInt(m.quantity)>limit;}))continue;
    const manufacture=recipe.inputs.length>0;
    if(behavior==='trader'&&manufacture)continue;
    const grain=recipe.outputs.some(m=>stocks.get(m.itemId)?.code==='grain');
    const score=manufacture?85:observation.role==='Çiftçi'&&grain?58:40;
    add(score+observation.personality.ambition*5-observation.personality.caution*2,`produce:${recipe.id}`,{action:'produce',input:{siteId:observation.siteId,recipeId:recipe.id,batches:'1'},reason:manufacture?'CRAFT_WITH_OWN_INPUTS':'GATHER_LOCAL_RESOURCE'});
  }
  candidates.sort((a,b)=>b.score-a.score||(a.key<b.key?-1:a.key>b.key?1:0));
  return candidates[0]?.plan??{action:'wait',input:{},reason:'NO_FEASIBLE_ACTION'};
}
