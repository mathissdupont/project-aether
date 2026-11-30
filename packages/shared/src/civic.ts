import {z} from 'zod';
import {positiveUnits} from './economy';
import type {MapPoint} from './index';
const title=z.string().trim().min(8).max(120);
export const civicProposalInput=z.discriminatedUnion('kind',[z.object({kind:z.literal('market-tax'),title,rateBps:z.number().int().min(0).max(1000).multipleOf(100)}).strict(),z.object({kind:z.literal('workshop-expansion'),title}).strict(),z.object({kind:z.literal('workshop-building'),title}).strict()]);
export const civicVoteInput=z.object({choice:z.enum(['yes','no','abstain'])}).strict();
export const civicContributionInput=z.object({amount:positiveUnits}).strict();
export const CIVIC_BALLOT_GAME_SECONDS=720;
export const expansionCost=(capacity:number)=>{if(!Number.isInteger(capacity)||capacity<2||capacity>=4)throw new Error('Expansion limit');return BigInt(capacity-1)*80n;};
export const salesTax=(gross:bigint,rateBps:number)=>{if(gross<0n||!Number.isInteger(rateBps)||rateBps<0||rateBps>1000)throw new Error('Invalid tax');return gross*BigInt(rateBps)/10000n;};
export type CivicChoice='yes'|'no'|'abstain';
export function npcCivicChoice(role:string,kind:string,rateBps:number|null):CivicChoice{
  if(kind==='workshop-expansion'||kind==='workshop-building')return ['Komutan','Araştırmacı'].includes(role)?'abstain':'yes';
  const ceiling=role==='Tüccar'?200:role==='Yerel yönetici'||role==='Siyasetçi'?800:500;
  return (rateBps??0)<=ceiling?'yes':'no';
}
export type CivicProposalDto={id:string;kind:'market-tax'|'workshop-expansion'|'workshop-building';title:string;proposerName:string;rateBps:number|null;targetCapacity:number|null;cost:string;eligibleCount:number;quorum:number;yes:number;no:number;abstain:number;status:'open'|'enacted'|'rejected'|'blocked'|'failed';startedAt:string;dueAt:string;finishedAt:string|null;result:string|null;attempts:number;canVote:boolean;myVote:CivicChoice|null;votes:{name:string;isNpc:boolean;choice:CivicChoice}[]};
export type CouncilDto={workshopBuilt?:boolean;constructionActive?:boolean;id:string;settlementId:string;settlementName:string;balance:string;taxRateBps:number;revision:number;capacity:number;nextExpansionCost:string|null;serverNow:string;speed:number;isResident:boolean;canPropose:boolean;proposals:CivicProposalDto[];cashHistory:{id:string;kind:string;amount:string;actorName:string|null;createdAt:string}[]};
export type WorldActivityDto={regions:{provinceId:string;settlementId:string;resources:string[];capacity:number;working:number;offers:number;taxRateBps:number;publicBalance:string;openProposalId:string|null;demand:{itemId:string;itemName:string;remaining:string;unitPrice:string}[]}[];routes:{id:string;kind:'land'|'sea';path:MapPoint[]}[]};
