import {z} from 'zod';
import {positiveUnits} from './economy';
export const priorityInput=z.enum(['infrastructure','low-tax','balanced']);
export type PoliticalPriority=z.infer<typeof priorityInput>;
export const candidacyInput=z.object({priority:priorityInput,manifesto:z.string().trim().min(12).max(400)}).strict();
export const electionVoteInput=z.object({candidateId:z.string().uuid()}).strict();
export const stateContributionInput=z.object({amount:positiveUnits}).strict();
export const stateGrantInput=z.object({councilId:z.string().uuid(),amount:positiveUnits}).strict();
export const NOMINATION_GAME_SECONDS=720;
export const VOTING_GAME_SECONDS=720;
export const MANDATE_GAME_SECONDS=345600; // Four game days, one real day at 4x.
export const priorityForRole=(role:string):PoliticalPriority=>role==='Tüccar'?'low-tax':['Zanaatkâr','Çiftçi','Araştırmacı'].includes(role)?'infrastructure':'balanced';
export type StateCandidateDto={characterId:string;name:string;isNpc:boolean;priority:PoliticalPriority;manifesto:string;withdrawn:boolean;eligible:boolean;votes:number};
export type ElectionDto={id:string;status:'nominating'|'voting'|'resolved'|'void'|'failed';startedAt:string;nominationEndsAt:string;votingEndsAt:string;finishedAt:string|null;eligibleCount:number;quorum:number;turnout:number;winnerId:string|null;result:string|null;attempts:number;candidates:StateCandidateDto[];canStand:boolean;canVote:boolean;myVote:string|null;votes:{name:string;isNpc:boolean;candidateName:string;reason?:string|null}[]};
export type PoliticsDto={stateId:string;stateName:string;government:string;serverNow:string;speed:number;isCitizen:boolean;canStart:boolean;canContribute:boolean;canManage:boolean;unavailableReason:string|null;balance:string;citizenCount:number;representative:{id:string;characterId:string;name:string;isNpc:boolean;startedAt:string;termEndsAt:string}|null;elections:ElectionDto[];councils:{id:string;settlementId:string;settlementName:string;balance:string;capacity:number}[];cashHistory:{id:string;kind:'contribution'|'grant';amount:string;actorName:string;settlementName:string|null;createdAt:string}[]};
