// @vitest-environment jsdom
import {afterEach,describe,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {AtlasEconomy} from '../../apps/web/src/AtlasEconomy';
import type {MeDto,WorldDto} from '@aether/shared';
import type {WorldActivityDto} from '@aether/shared/civic';
const world={settlements:[{id:'town',provinceId:'province',name:'Koru Köyü'},{id:'remote',provinceId:'remote-province',name:'Uzak Liman'}]} as WorldDto;
const region={settlementId:'town',provinceId:'province',resources:['Odun'],capacity:2,working:1,offers:3,taxRateBps:500,publicBalance:'12',openProposalId:null,demand:[{itemId:'wood',itemName:'Odun',remaining:'7',unitPrice:'5'}]};
const activity:WorldActivityDto={regions:[region,{...region,settlementId:'remote',provinceId:'remote-province'}],routes:[]};
const me={character:{settlementId:'town'}} as MeDto;
afterEach(cleanup);
describe('actionable atlas economy',()=>{
  it('shows real supplied demand, capacity and tax and navigates to work or its council',()=>{
    const onWork=vi.fn(),onCouncil=vi.fn();render(<AtlasEconomy world={world} activity={activity} selected="province" me={me} onSelect={vi.fn()} onCouncil={onCouncil} onWork={onWork}/>);
    expect(screen.getByText('7 adet daha · birim 5')).toBeTruthy();expect(screen.getByText('1 / 2 yer dolu')).toBeTruthy();fireEvent.click(screen.getByRole('button',{name:'Burada çalış ve kazan'}));expect(onWork).toHaveBeenCalledOnce();fireEvent.click(screen.getByRole('button',{name:'Meclisi ve bütçeyi aç'}));expect(onCouncil).toHaveBeenCalledWith('town');
  });
  it('keeps foreign work unavailable and selects another actual demand location',()=>{
    const onSelect=vi.fn();render(<AtlasEconomy world={world} activity={activity} selected="province" me={null} onSelect={onSelect} onCouncil={vi.fn()} onWork={vi.fn()}/>);expect(screen.queryByRole('button',{name:'Burada çalış ve kazan'})).toBeNull();fireEvent.click(screen.getByText('Diğer yerleşimlerdeki alım talepleri'));fireEvent.click(screen.getByRole('button',{name:/Uzak Liman/}));expect(onSelect).toHaveBeenCalledWith('remote-province');
  });
  it('does not fabricate replenished demand when finite local orders are exhausted',()=>{
    render(<AtlasEconomy world={world} activity={{regions:[{...region,demand:[{...region.demand[0],remaining:'0'}]}],routes:[]}} selected="province" me={me} onSelect={vi.fn()} onCouncil={vi.fn()} onWork={vi.fn()}/>);expect(screen.queryByText('7 adet daha · birim 5')).toBeNull();expect(screen.getByText(/Yerel başlangıç talebi tükendi/)).toBeTruthy();
  });
});
