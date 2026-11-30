import {z} from 'zod';
import type {PoliticalPriority} from './politics';
export const APPLICATION_GAME_SECONDS=720;
export const MEETING_GAME_SECONDS=120;
export const meetingInput=z.object({}).strict();
export const endorsementInput=z.object({candidateId:z.string().uuid(),organizationId:z.string().uuid().optional()}).strict();
export function campaignScore(priority:PoliticalPriority,preferred:PoliticalPriority,localMeeting:boolean,supporters:number){return (priority===preferred?4:0)+(localMeeting?3:0)+Math.min(3,Math.max(0,supporters));}
export function describeCampaignVote(reason:string){const m=/^m10-campaign-v1: priority=(\d+), local=(\d+), support=(\d+), total=(\d+)$/.exec(reason);return m?`Öncelik ${m[1]} · Yerel toplantı ${m[2]} · Destek ${m[3]} · Toplam ${m[4]}`:null;}
export type CitizenshipDto={stateId:string;serverNow:string;speed:number;citizenshipId:string|null;canApply:boolean;unavailableReason:string|null;applications:{id:string;status:'pending'|'accepted'|'cancelled'|'ineligible'|'failed';stateId:string;stateName:string;startedAt:string;dueAt:string;finishedAt:string|null;result:string|null;attempts:number}[]};
export type CampaignDto={electionId:string;serverNow:string;canMeet:boolean;meetingUnavailableReason:string|null;canEndorse:boolean;myEndorsement:string|null;organizations:{id:string;name:string;eligibleMembers:number;endorsedCandidateId:string|null}[];meetings:{id:string;candidateId:string;candidateName:string;settlementId:string;settlementName:string;status:'running'|'completed'|'cancelled'|'failed';startedAt:string;dueAt:string;finishedAt:string|null;result:string|null;canCancel:boolean}[];endorsements:{id:string;candidateId:string;actorName:string;organizationName:string|null;supporters:number;createdAt:string}[];support:{candidateId:string;supporters:number}[]};
