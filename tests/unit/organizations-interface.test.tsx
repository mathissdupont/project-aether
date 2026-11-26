// @vitest-environment jsdom
import {afterEach,beforeAll,beforeEach,describe,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import {OrganizationsView} from '../../apps/web/src/OrganizationsView';
import type {OrganizationDto,OrganizationsDto} from '@aether/shared/organizations';
import type {MeDto,WorldDto} from '@aether/shared';
const mocked=vi.hoisted(()=>({organizations:vi.fn(),organization:vi.fn(),organizationCommand:vi.fn(),recipients:vi.fn()}));
vi.mock('../../apps/web/src/api',()=>({api:mocked}));
const id='40000000-0000-4000-8000-000000000001',me={player:{id:'player',name:'Hesap'},character:{id:'actor'}} as MeDto,world={settlements:[{id:'town',name:'Koru Köyü'}]} as WorldDto;
const summary={id,name:'Koru Birliği',kind:'guild' as const,settlementId:'town',ownerId:'actor',ownerName:'Derya',status:'active' as const,memberCount:2};
const index=():OrganizationsDto=>({characterId:'actor',directory:[summary],mine:[{...summary,role:'owner'}],invitations:[]});
const detail=():OrganizationDto=>({...summary,myRole:'owner',balance:'15',members:[{id:'m1',characterId:'actor',name:'Derya',role:'owner'},{id:'m2',characterId:'partner',name:'Aren',role:'member'}],invitations:[],history:[]});
beforeAll(()=>{HTMLDialogElement.prototype.showModal=function(){this.open=true;};HTMLDialogElement.prototype.close=function(){this.open=false;};});
beforeEach(()=>{vi.resetAllMocks();mocked.organizations.mockResolvedValue(index());mocked.organization.mockResolvedValue(detail());mocked.organizationCommand.mockResolvedValue({organizationId:id});mocked.recipients.mockResolvedValue({characters:[]});});
afterEach(cleanup);
const show=()=>render(<OrganizationsView me={me} world={world} openAuth={vi.fn()} openCreate={vi.fn()}/>);
async function open(){show();fireEvent.click(await screen.findByRole('button',{name:/Koru Birliği kuruluşunu yönet/}));await screen.findByRole('region',{name:'Koru Birliği kuruluş kaydı'});}
describe('organization UI controls',()=>{
  it('gates private reads for a visitor and a profile without an active character',()=>{
    const props={world,openAuth:vi.fn(),openCreate:vi.fn()},view=render(<OrganizationsView {...props} me={null}/>);expect(mocked.organizations).not.toHaveBeenCalled();expect(screen.getByRole('button',{name:'Giriş yap veya kayıt ol'})).toBeTruthy();view.rerender(<OrganizationsView {...props} me={{...me,character:null}}/>);expect(screen.getByRole('button',{name:'Karakter oluştur'})).toBeTruthy();
  });
  it('creates a real organization and preserves the command key across an uncertain failure',async()=>{
    mocked.organizationCommand.mockRejectedValueOnce(new Error('Yanıt alınamadı')).mockResolvedValueOnce({organizationId:id});show();fireEvent.change(await screen.findByRole('textbox',{name:'Kuruluş adı'}),{target:{value:'Yeni Lonca'}});fireEvent.change(screen.getByRole('combobox',{name:'Tür'}),{target:{value:'guild'}});
    fireEvent.click(screen.getByRole('button',{name:'Kuruluşu aç'}));await screen.findByRole('alert');fireEvent.click(screen.getByRole('button',{name:'Kuruluşu aç'}));await screen.findByText('Kuruluş açıldı; ortak kasa sıfırdan başlar.');
    expect(mocked.organizationCommand.mock.calls[0].slice(0,2)).toEqual(['/organizations',{name:'Yeni Lonca',kind:'guild'}]);expect(mocked.organizationCommand.mock.calls[0][2]).toBe(mocked.organizationCommand.mock.calls[1][2]);
  });
  it('submits real treasury deposit and member payment payloads',async()=>{
    await open();fireEvent.change(screen.getByRole('textbox',{name:'Kasaya yatırılacak tutar'}),{target:{value:'3'}});fireEvent.click(screen.getByRole('button',{name:'Kasaya yatır'}));await screen.findByText('Katkın ortak kasaya geçti.');expect(mocked.organizationCommand).toHaveBeenCalledWith(`/organizations/${id}/deposit`,{amount:'3'},expect.any(String));
    fireEvent.change(screen.getByRole('combobox',{name:'Ödeme yapılacak üye'}),{target:{value:'partner'}});fireEvent.click(screen.getByRole('button',{name:'Kasadan öde'}));await screen.findByText('Ödeme üyenin kişisel hesabına geçti.');expect(mocked.organizationCommand).toHaveBeenCalledWith(`/organizations/${id}/payment`,{recipientId:'partner',amount:'3'},expect.any(String));
  });
  it('does not expose payment or membership administration controls to a member',async()=>{
    const row=detail();row.myRole='member';mocked.organization.mockResolvedValue(row);await open();expect(screen.getByRole('button',{name:'Kasaya yatır'})).toBeTruthy();expect(screen.queryByRole('button',{name:'Kasadan öde'})).toBeNull();expect(screen.queryByRole('button',{name:'Sahipliği devret'})).toBeNull();expect(screen.queryByRole('button',{name:'Oyuncu ara'})).toBeNull();
  });
  it('requires explicit confirmation before transferring ownership',async()=>{
    await open();fireEvent.click(screen.getByRole('button',{name:'Sahipliği devret'}));expect(mocked.organizationCommand).not.toHaveBeenCalled();const dialog=screen.getByRole('dialog',{name:'Sahipliği devret'});fireEvent.click(within(dialog).getByRole('button',{name:'İşlemi onayla'}));await waitFor(()=>expect(mocked.organizationCommand).toHaveBeenCalledWith(`/organizations/${id}/members/partner/transfer`,{},expect.any(String)));
  });
  it('accepts an invitation only through its own server command',async()=>{
    mocked.organizations.mockResolvedValue({...index(),mine:[],invitations:[{id:'invitation',organizationId:id,organizationName:summary.name,expiresAt:'2026-12-03T00:00:00Z'}]});show();fireEvent.click(await screen.findByRole('button',{name:'Katıl'}));await screen.findByText('Daveti kabul ettin.');expect(mocked.organizationCommand).toHaveBeenCalledWith('/organization-invitations/invitation/accept',{},expect.any(String));
  });
  it('shows retryable server read errors without a fictional treasury',async()=>{
    mocked.organization.mockRejectedValueOnce(new Error('Kasa okunamadı'));show();fireEvent.click(await screen.findByRole('button',{name:/Koru Birliği kuruluşunu yönet/}));await screen.findByRole('alert');expect(screen.queryByText('Ortak kasa')).toBeNull();fireEvent.click(screen.getByRole('button',{name:'Kuruluşu tekrar oku'}));await screen.findByText('Ortak kasa');
  });
});
