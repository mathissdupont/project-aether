import {z} from 'zod';
import {positiveUnits} from './economy';
import type {MapPoint} from './index';
export const travelStartInput=z.object({routeId:z.string().uuid(),cargo:z.array(z.object({itemId:z.string().uuid(),quantity:positiveUnits}).strict()).max(8).default([])}).strict().refine(v=>new Set(v.cargo.map(c=>c.itemId)).size===v.cargo.length,'Bir ürün bir kez seçilebilir.').refine(v=>v.cargo.every(c=>/^[1-9][0-9]{0,18}$/.test(c.quantity))&&v.cargo.reduce((n,c)=>n+BigInt(c.quantity),0n)<=20n,'En fazla 20 adet yük taşıyabilirsin.');
export type TravelStartInput=z.infer<typeof travelStartInput>;
export function travelDuration(base:number,units:bigint){if(!Number.isInteger(base)||base<1||units<0n||units>20n)throw new Error('Invalid travel timing');return base+Number(units)*15;}
export type TravelRouteDto={id:string;destinationId:string;destinationName:string;provinceId:string;kind:'land'|'sea';durationGameSeconds:number;path:MapPoint[]};
export type JourneyDto={id:string;fromId:string;toId:string;fromName:string;toName:string;status:'travelling'|'arrived'|'cancelled'|'failed';startedAt:string;dueAt:string;finishedAt:string|null;attempts:number;path:MapPoint[];cargo:{itemId:string;itemName:string;quantity:string}[]};
export type TravelDto={characterId:string;locationId:string;homeId:string;serverNow:string;speed:number;canDepart:boolean;unavailableReason:string|null;routes:TravelRouteDto[];active:JourneyDto|null;history:JourneyDto[];stores:{settlementId:string;settlementName:string;itemId:string;itemName:string;quantity:string;available:string}[]};
