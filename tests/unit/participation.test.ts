import {describe,expect,it} from 'vitest';
import {campaignScore,describeCampaignVote,endorsementInput,meetingInput} from '@aether/shared/participation';
describe('bounded campaign preferences',()=>{
  it('lets real outreach affect preferences while capping repeated support',()=>{expect(campaignScore('balanced','balanced',false,0)).toBe(4);expect(campaignScore('balanced','balanced',true,1000)).toBe(10);expect(campaignScore('infrastructure','balanced',true,3)).toBe(6);expect(campaignScore('low-tax','balanced',false,-5)).toBe(0);});
  it('requires an actual candidate identity and refuses invented strength or members',()=>{const input={candidateId:'00000000-0000-4000-8000-000000000001'};expect(endorsementInput.safeParse(input).success).toBe(true);for(const extra of [{strength:999},{supporterIds:[input.candidateId]},{actorId:input.candidateId}])expect(endorsementInput.safeParse({...input,...extra}).success).toBe(false);expect(meetingInput.safeParse({dueAt:'tomorrow'}).success).toBe(false);});
  it('presents an understandable vote explanation without exposing version identifiers',()=>{expect(describeCampaignVote('m10-campaign-v1: priority=4, local=3, support=2, total=9')).toBe('Öncelik 4 · Yerel toplantı 3 · Destek 2 · Toplam 9');expect(describeCampaignVote('unknown')).toBeNull();});
});
