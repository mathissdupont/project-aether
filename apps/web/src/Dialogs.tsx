import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { CharacterInput, MeDto, StartPath, WorldDto } from '@aether/shared';
import { api } from './api';
export function Modal({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const dialog = ref.current!; dialog.showModal(); return () => dialog.close(); }, []);
  return <dialog ref={ref} aria-labelledby="dialog-title" onCancel={event => { event.preventDefault(); close(); }} onClick={e => { if (e.target === ref.current) close(); }}><div className="dialog-head"><h2 id="dialog-title">{title}</h2><button type="button" aria-label="Pencereyi kapat" onClick={close}>×</button></div>{children}</dialog>;
}
const message = (e: unknown) => e instanceof Error ? e.message : 'İşlem tamamlanamadı.';
export function AuthDialog({ close, onDone }: { close: () => void; onDone: (me: MeDto) => void }) {
  const [mode, setMode] = useState<'login' | 'register'>('register');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setError('');
    const data = new FormData(e.currentTarget);
    try { onDone(await api.signIn(mode, { email: String(data.get('email')).trim().toLowerCase(), password: String(data.get('password')), ...(mode === 'register' ? { name: String(data.get('name')).trim() } : {}) })); }
    catch (e) { setError(message(e)); } finally { setBusy(false); }
  }
  return <Modal title={mode === 'register' ? 'Bir hikâye başlat' : 'Aether’e dön'} close={close}>
    <p className="dialog-intro">Tek bir dünya. Kalıcı bir tarih. İçinde senin de yerin var.</p>
    <div className="segments"><button type="button" aria-pressed={mode === 'register'} onClick={() => { setMode('register'); setError(''); }}>Kayıt ol</button><button type="button" aria-pressed={mode === 'login'} onClick={() => { setMode('login'); setError(''); }}>Giriş yap</button></div>
    <form onSubmit={submit}>
      {mode === 'register' && <label>Hesap adı<input name="name" autoComplete="nickname" minLength={2} maxLength={60} required /></label>}
      <label>E-posta<input type="email" name="email" autoComplete="email" maxLength={254} required /></label>
      <label>Parola<input type="password" name="password" autoComplete={mode === 'register' ? 'new-password' : 'current-password'} minLength={12} maxLength={128} required /><small>En az 12 karakter.</small></label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary full" disabled={busy}>{busy ? 'Lütfen bekle…' : mode === 'register' ? 'Hesap oluştur' : 'Giriş yap'}</button>
    </form>
  </Modal>;
}
export function CharacterDialog({ world, close, onDone }: { world: WorldDto; close: () => void; onDone: () => Promise<void> }) {
  const [path, setPath] = useState<StartPath>('citizen');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef<{ body: string; key: string } | null>(null);
  const available = world.settlements.filter(s => { const state = world.states.find(n => n.id === s.stateId); return path === 'stateless' || (path === 'citizen' ? state?.kind === 'established' : state?.kind !== 'established'); });
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setError('');
    const data = new FormData(e.currentTarget);
    const input: CharacterInput = { name: String(data.get('name')).trim(), settlementId: String(data.get('settlement')), startPath: path };
    const body = JSON.stringify(input);
    if (pending.current?.body !== body) pending.current = { body, key: crypto.randomUUID() };
    try { await api.createCharacter(input, pending.current!.key); await onDone(); }
    catch (e) { setError(message(e)); } finally { setBusy(false); }
  }
  return <Modal title="İlk adımın" close={close}>
    <p className="dialog-intro">Başlangıç yerin hikâyenin ilk sayfası. Her yol aynı temel becerilerle başlar.</p>
    <form onSubmit={submit}>
      <label>Karakter adı<input name="name" minLength={3} maxLength={40} autoComplete="off" placeholder="Bu dünyada nasıl anılacaksın?" required /></label>
      <label>Başlangıç yolu<select value={path} onChange={e => setPath(e.target.value as StartPath)}><option value="citizen">Köklü devlet vatandaşı</option><option value="independent">Bağımsız yerleşim sakini</option><option value="stateless">Vatansız gezgin</option></select></label>
      <p className="field-note">{path === 'citizen' ? 'Seçtiğin yerleşimin devletine vatandaş olarak katılırsın.' : path === 'independent' ? 'Bir şehir devletinde veya yerel toplulukta ikamet edersin; vatandaşlık otomatik verilmez.' : 'Bir yerleşimde ikamet edersin; herhangi bir devlete vatandaşlığın olmaz.'}</p>
      <label>Başlangıç yerleşimi<select name="settlement" key={path} required>{available.map(s => <option value={s.id} key={s.id}>{s.name} · {world.states.find(n => n.id === s.stateId)?.name ?? 'Yerel topluluk'}</option>)}</select></label>
      <div className="form-note">18 yaşında başlarsın. Bir hesabın aynı anda yalnızca bir aktif karakteri olabilir.</div>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary full" disabled={busy}>{busy ? 'Kaydediliyor…' : 'Dünyaya katıl'}</button>
    </form>
  </Modal>;
}
export function RetireDialog({ name, characterId, close, onDone }: { name: string; characterId: string; close: () => void; onDone: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const key = useRef(crypto.randomUUID());
  return <Modal title="Bir dönemi kapat" close={close}><p className="dialog-intro">{name} emekliye ayrılacak. Bu karakter tekrar aktif olamaz; adı ve geçmişi dünya kayıtlarında kalır. Açık satış emirleri, üretim işleri ve yolculuk iptal edilir; yük çıkış deposunda serbest bırakılır. Para ve mallar bu karakterde kalır; yeni karakterine otomatik aktarılmaz. Ardından yeni bir karakter oluşturabilirsin.</p>{error && <p className="error" role="alert">{error}</p>}<button className="danger full" disabled={busy} onClick={async () => { setBusy(true); try { await api.retire(characterId, key.current); await onDone(); } catch (e) { setError(message(e)); } finally { setBusy(false); } }}>{busy ? 'Kaydediliyor…' : 'Emekliliği onayla'}</button></Modal>;
}
