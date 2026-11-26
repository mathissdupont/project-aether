import {z} from 'zod';
import {positiveUnits} from './economy';
export const workDeliveryInput=z.object({quantity:positiveUnits.refine(q=>/^[1-9][0-9]{0,18}$/.test(q)&&BigInt(q)<=20n,'Bir teslimatta en fazla 20 adet verilebilir.')}).strict();
export type WorkDeliveryInput=z.infer<typeof workDeliveryInput>;
export type WorkDto={
  characterId:string;settlementId:string;buyerName:string;initialBudget:string;remainingBudget:string;
  orders:{id:string;itemId:string;itemName:string;unitPrice:string;target:string;delivered:string;remaining:string}[];
  deliveries:{id:string;itemName:string;quantity:string;payment:string;createdAt:string}[];
};
