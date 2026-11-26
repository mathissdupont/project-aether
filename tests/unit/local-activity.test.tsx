// @vitest-environment jsdom
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {LocalActivity} from '../../apps/web/src/LocalActivity';
const mocked=vi.hoisted(()=>({events:vi.fn()}));
vi.mock('../../apps/web/src/api',()=>({api:mocked}));
const event=(id:string)=>({id,type:'npc.produce',title:`Üretici ${id} (NPC), üretime başladı.`,provinceId:'province',gameSeconds:10,occurredAt:'2026-11-24T12:00:00Z',correctionEventId:null});
beforeEach(()=>{vi.resetAllMocks();mocked.events.mockResolvedValue({items:[],nextCursor:null});});
afterEach(cleanup);
describe('verified local activity',()=>{
  it('requests only the selected region and shows no invented activity for an empty log',async()=>{render(<LocalActivity provinceId="region"/>);await screen.findByText('Bu bölgede henüz herkese açık bir hareket kaydı yok.');expect(mocked.events).toHaveBeenCalledWith(undefined,'region');expect(screen.queryByText('NPC faaliyeti')).toBeNull();});
  it('shows actual public NPC activity and limits the panel to six entries',async()=>{mocked.events.mockResolvedValue({items:Array.from({length:8},(_,i)=>event(String(i))),nextCursor:'more'});render(<LocalActivity provinceId="region"/>);await screen.findByText(event('0').title);expect(screen.getAllByText('NPC faaliyeti')).toHaveLength(6);expect(screen.queryByText(event('7').title)).toBeNull();});
  it('keeps a late response from the previous region out of the current panel',async()=>{let finish!:(value:unknown)=>void;mocked.events.mockReturnValueOnce(new Promise(resolve=>{finish=resolve;}));const view=render(<LocalActivity provinceId="old"/>);view.rerender(<LocalActivity provinceId="new"/>);await screen.findByText('Bu bölgede henüz herkese açık bir hareket kaydı yok.');await act(async()=>{finish({items:[event('stale')],nextCursor:null});});expect(screen.queryByText(event('stale').title)).toBeNull();});
  it('reports a real read failure and retries without fabricated events',async()=>{mocked.events.mockRejectedValueOnce(new Error('Yerel kayıt okunamadı.'));render(<LocalActivity provinceId="region"/>);await screen.findByRole('alert');fireEvent.click(screen.getByRole('button',{name:'Kayıtları yenile'}));await screen.findByText('Bu bölgede henüz herkese açık bir hareket kaydı yok.');await waitFor(()=>expect(screen.queryByRole('alert')).toBeNull());expect(mocked.events).toHaveBeenCalledTimes(2);});
});
