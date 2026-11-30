import {z} from 'zod';
import {ITEM_CATALOG} from './economy';
export const CONSTRUCTION_COST=160n;
export const CONSTRUCTION_GAME_SECONDS=720;
export const CONSTRUCTION_MATERIALS=[{itemId:ITEM_CATALOG[1].id,quantity:10n},{itemId:ITEM_CATALOG[2].id,quantity:8n}];
export const constructionContractInput=z.object({organizationId:z.string().uuid()}).strict();
export type ConstructionDto={serverNow:string;speed:number;workshopBuilt:boolean;projects:{id:string;status:'awaiting'|'running'|'completed'|'cancelled'|'failed';companyName:string|null;workerName:string|null;cost:string;targetCapacity:number;startedAt:string|null;dueAt:string|null;result:string|null;canCancel:boolean}[];companies:{id:string;name:string}[]};
