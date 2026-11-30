import {z} from 'zod';
import {positiveUnits,type MarketOrderDto} from './economy';
import type {ProductionDto} from './production';
export const companyStockInput=z.object({itemId:z.string().uuid(),quantity:positiveUnits,direction:z.enum(['deposit','withdraw'])}).strict();
export type EnterpriseDto={organizationId:string;name:string;balance:string;settlementId:string;canManage:boolean;isLocal:boolean;inventory:{itemId:string;name:string;quantity:string;reserved:string;incoming:string;available:string}[];orders:MarketOrderDto[];market:MarketOrderDto[];production:ProductionDto;history:{id:string;kind:string;itemName:string;delta:string;createdAt:string}[]};
