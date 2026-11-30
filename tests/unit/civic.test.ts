import {describe,expect,it} from 'vitest';
import {civicProposalInput,civicVoteInput,expansionCost,npcCivicChoice,salesTax} from '@aether/shared/civic';
describe('bounded civic policies',()=>{
  it('calculates integer taxes exactly, including tiny sales and bigint limits',()=>{expect(salesTax(1n,1000)).toBe(0n);expect(salesTax(40n,500)).toBe(2n);expect(salesTax(9223372036854775807n,1000)).toBe(922337203685477580n);expect(()=>salesTax(10n,1001)).toThrow();});
  it('caps projects and rejects client-owned cost, outcome and deadlines',()=>{expect(expansionCost(2)).toBe(80n);expect(expansionCost(3)).toBe(160n);expect(()=>expansionCost(4)).toThrow();for(const extra of [{cost:'0'},{dueAt:'2099-01-01'},{status:'enacted'},{rateBps:250}])expect(civicProposalInput.safeParse({kind:'market-tax',title:'Yerel vergi önerisi',rateBps:500,...extra}).success).toBe(false);expect(civicVoteInput.safeParse({choice:'yes',characterId:'someone'}).success).toBe(false);});
  it('gives NPC roles repeatable, distinguishable choices with the same ballot weights',()=>{expect(npcCivicChoice('Tüccar','market-tax',500)).toBe('no');expect(npcCivicChoice('Yerel yönetici','market-tax',500)).toBe('yes');expect(npcCivicChoice('Komutan','workshop-expansion',null)).toBe('abstain');});
});
