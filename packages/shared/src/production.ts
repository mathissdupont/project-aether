import { z } from 'zod';
import { ITEM_CATALOG, positiveUnits } from './economy';
const item = (code: string) => ITEM_CATALOG.find(i => i.code === code)!.id;
export type Material = { itemId: string; quantity: string };
export type RecipeDefinition = {
  id:string;version:number;name:string;durationGameSeconds:number;inputs:Material[];outputs:Material[];source:Material|null;
  skill:string;minimumSkill:number;technology:string;
};
const common = { version:1,minimumSkill:1,technology:'early-civilization-v1' };
const material = (code:string,quantity:number):Material => ({itemId:item(code),quantity:String(quantity)});
export const PRODUCTION_RECIPES:RecipeDefinition[] = [
  ...[['grain','Tahıl hasadı','Tarım'],['wood','Odun toplama','Zanaat'],['stone','Taş toplama','Zanaat'],['iron-ore','Cevher çıkarma','Zanaat']].map(([code,name,skill])=>({...common,id:`gather-${code}`,name,durationGameSeconds:600,inputs:[],outputs:[material(code,1)],source:material(code,1),skill})),
  {...common,id:'prepare-fuel',name:'Yakıt hazırlama',durationGameSeconds:1800,inputs:[material('wood',2)],outputs:[material('fuel',1)],source:null,skill:'Zanaat'},
  {...common,id:'smelt-metal',name:'Metal işleme',durationGameSeconds:7200,inputs:[material('iron-ore',2),material('fuel',1)],outputs:[material('metal',1)],source:null,skill:'Zanaat'},
  {...common,id:'craft-tool',name:'Araç yapımı',durationGameSeconds:14400,inputs:[material('wood',2),material('metal',1)],outputs:[material('tool',1)],source:null,skill:'Zanaat'},
];
export const productionStartInput=z.object({siteId:z.string().uuid(),recipeId:z.string().regex(/^[a-z][a-z0-9-]{1,39}$/),batches:positiveUnits.refine(s=>/^[1-9][0-9]{0,2}$/.test(s)&&BigInt(s)<=100n,'Bir iş 1–100 parti içerebilir.')}).strict();
export type ProductionStartInput=z.infer<typeof productionStartInput>;
export const scaleMaterials=(materials:Material[],batches:bigint):Material[]=>materials.map(m=>({itemId:m.itemId,quantity:(BigInt(m.quantity)*batches).toString()}));
export function productionDueAt(start:Date,durationGameSeconds:number,batches:bigint,speed:number){
  if(!Number.isInteger(durationGameSeconds)||durationGameSeconds<=0||batches<1n||batches>100n||!Number.isInteger(speed)||speed<=0)throw new Error('Invalid production timing');
  return new Date(start.getTime()+durationGameSeconds*Number(batches)*1000/speed);
}
export type ProductionJobDto={id:string;organizationId?:string|null;recipeId:string;recipeVersion:number;name:string;batches:string;status:'running'|'completed'|'cancelled'|'failed';startedAt:string;dueAt:string;finishedAt:string|null;inputs:Material[];outputs:Material[];attempts:number;lastErrorCode:string|null;nextAttemptAt:string};
export type ProductionDto={characterId:string;serverNow:string;speed:number;site:{id:string;name:string;capacity:number;occupied:number};recipes:(RecipeDefinition&{sourceAvailable:string|null;canStart:boolean;unavailableReason:string|null})[];jobs:ProductionJobDto[]};
