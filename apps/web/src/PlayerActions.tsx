import type {MeDto,WorldDto} from '@aether/shared';
import type {EconomyTab} from './EconomyView';
export function PlayerActions({me,world,openAuth,openCreate,openEconomy}:{me:MeDto|null;world:WorldDto;openAuth:()=>void;openCreate:()=>void;openEconomy:(tab:EconomyTab)=>void}){
  const town=world.settlements.find(s=>s.id===me?.character?.settlementId);
  return <section className="player-actions" aria-label="Oynamaya başla"><div><strong>{me?.character?me.character.name:'Dünyada yerini al'}</strong><p>{me?.character?`${town?.name??'Yerleşimin'} · Üret, teslim et, ticaret yap.`:'Bir karakter oluştur. Yerel üretimle ilk kazancını elde et.'}</p></div><div className="player-action-buttons">
    {!me?<button className="primary" onClick={openAuth}>Oynamaya başla</button>:!me.character?<button className="primary" onClick={openCreate}>Karakterini oluştur</button>:<><button className="primary" onClick={()=>openEconomy('work')}>Gelir kazan</button><button onClick={()=>openEconomy('production')}>Üret</button><button onClick={()=>openEconomy('market')}>Pazara git</button></>}
  </div></section>;
}
