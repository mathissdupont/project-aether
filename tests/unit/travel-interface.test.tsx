// @vitest-environment jsdom
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import type {TravelDto} from '@aether/shared/travel';
import type {MeDto,WorldDto} from '@aether/shared';
import {TravelPanel} from '../../apps/web/src/TravelPanel';
import {seedSettlements,stableId} from '../../db/seeds/content';
const mocked=vi.hoisted(()=>({travel:vi.fn(),startTravel:vi.fn(),cancelTravel:vi.fn()}));
vi.mock('../../apps/web/src/api',()=>({api:mocked}));
const routeId=stableId('route'),itemId=stableId('item'),from=seedSettlements[0],to=seedSettlements[1];
const me={player:{id:'player',name:'Oyuncu'},character:{id:'actor'}} as MeDto;
const world={settlements:[from,to]} as WorldDto;
const data=():TravelDto=>({characterId:'actor',locationId:from.id,homeId:from.id,serverNow:new Date().toISOString(),speed:4,canDepart:true,unavailableReason:null,routes:[{id:routeId,destinationId:to.id,destinationName:to.name,provinceId:to.provinceId,kind:'land',durationGameSeconds:240,path:[[0,0],[10,10]]}],active:null,history:[],stores:[{settlementId:from.id,settlementName:from.name,itemId,itemName:'Tahıl',quantity:'30',available:'30'}]});
const props=()=>({me,world,selected:to.provinceId,onChanged:vi.fn(),onSelect:vi.fn()});
beforeEach(()=>{vi.resetAllMocks();mocked.travel.mockResolvedValue(data());});
afterEach(cleanup);
describe('travel interface behavior',()=>{
  it('submits selected cargo and retains the command key after an uncertain response',async()=>{
    mocked.startTravel.mockRejectedValueOnce(new Error('Yanıt alınamadı')).mockResolvedValue({});render(<TravelPanel {...props()}/>);
    fireEvent.change(await screen.findByRole('textbox',{name:'Yük: Tahıl'}),{target:{value:'3'}});fireEvent.click(screen.getByRole('button',{name:'Yola çık'}));await screen.findByRole('alert');
    fireEvent.click(screen.getByRole('button',{name:'Yola çık'}));await screen.findByText('Yolculuk başladı. Varış sunucuda tamamlanacak.');
    expect(mocked.startTravel.mock.calls[0][0]).toEqual({routeId,cargo:[{itemId,quantity:'3'}]});expect(mocked.startTravel.mock.calls[0][1]).toBe(mocked.startTravel.mock.calls[1][1]);
  });
  it('waits for server confirmation after the estimated due time and allows explicit cancellation',async()=>{
    const next=data();next.active={id:'trip',fromId:from.id,toId:to.id,fromName:from.name,toName:to.name,status:'travelling',startedAt:new Date(Date.now()-120000).toISOString(),dueAt:new Date(Date.now()-1000).toISOString(),finishedAt:null,attempts:0,path:[[0,0],[10,10]],cargo:[]};next.canDepart=false;mocked.travel.mockResolvedValue(next);mocked.cancelTravel.mockResolvedValue({});
    render(<TravelPanel {...props()}/>);await screen.findByText('Süre doldu; sunucu varışı kaydediyor.');expect(screen.queryByRole('button',{name:'Yola çık'})).toBeNull();expect(screen.getByRole('progressbar').getAttribute('value')).toBe('0.99');expect(mocked.startTravel).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button',{name:'Yolculuğu iptal et'}));await waitFor(()=>expect(mocked.cancelTravel).toHaveBeenCalledWith('trip',expect.any(String)));
  });
  it('rejects more than 20 units or malformed cargo before making a command',async()=>{
    render(<TravelPanel {...props()}/>);const input=await screen.findByRole('textbox',{name:'Yük: Tahıl'});
    for(const value of ['21','-1','1.5']){fireEvent.change(input,{target:{value}});expect((screen.getByRole('button',{name:'Yola çık'}) as HTMLButtonElement).disabled).toBe(true);}expect(mocked.startTravel).not.toHaveBeenCalled();
  });
  it('shows a retryable read error and leaves current location to the server',async()=>{
    const p=props();mocked.travel.mockRejectedValueOnce(new Error('Rotalar okunamadı'));render(<TravelPanel {...p}/>);await screen.findByRole('alert');expect(p.onChanged).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button',{name:'Yolculuğu tekrar oku'}));await screen.findByRole('button',{name:'Yola çık'});expect(p.onChanged).toHaveBeenCalledWith(expect.objectContaining({locationId:from.id}));
  });
});
