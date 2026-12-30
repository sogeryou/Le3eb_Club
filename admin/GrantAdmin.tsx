import { useRef, useState } from 'react';
import { CheckCircle2, UserPlus, X } from 'lucide-react';
import { businessRoles, type AdminCandidate, type BusinessRole } from '@shared/adminAccounts';
import { adminApi } from './services/adminApi';
import { grantAdminCopy } from './grantAdminCopy';
import { regionCardLanguage } from './regionTransferCopy';

type Props = {
  token: string;
  locale: keyof typeof grantAdminCopy;
  onGranted: (grant: { id: string; adminRoleTemplate: BusinessRole }) => void;
};
const primary = 'inline-flex items-center justify-center gap-2 rounded-xl bg-purple-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-purple-500 disabled:opacity-50';
const secondary = 'rounded-xl border border-white/15 px-4 py-2.5 text-sm hover:bg-white/10';

export function GrantAdmin({ token, locale, onGranted }: Props) {
  const browser = typeof navigator === 'undefined' ? undefined : navigator.languages?.[0] ?? navigator.language;
  const copy = grantAdminCopy[locale === 'zh' ? locale : regionCardLanguage(locale, browser)];
  const dialog = useRef<HTMLDialogElement>(null);
  const [email, setEmail] = useState('');
  const [user, setUser] = useState<AdminCandidate>();
  const [role, setRole] = useState<BusinessRole>();
  const [stage, setStage] = useState<'lookup' | 'choose' | 'review' | 'done'>('lookup');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function reset() {
    setUser(undefined);
    setRole(undefined);
    setStage('lookup');
    setError('');
  }

  async function submit() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (stage === 'lookup') {
        setUser(await adminApi.findAdminCandidate(token, email.trim()));
        setStage('choose');
      } else if (stage === 'review' && user && role) {
        const grant = await adminApi.grantAdmin(token, user, role);
        onGranted(grant);
        setStage('done');
      }
    } catch (e) {
      reset();
      const code = e instanceof Error ? e.message : '';
      setError(Object.hasOwn(copy.errors, code) ? copy.errors[code as keyof typeof copy.errors] : copy.failed);
    } finally {
      setBusy(false);
    }
  }

  return <>
    <button type="button" className={primary} onClick={() => dialog.current?.showModal()}>
      <UserPlus size={16} />{copy.title}
    </button>
    <dialog ref={dialog} aria-labelledby="grant-title" dir={locale === 'ar' ? 'rtl' : 'ltr'}
      onCancel={event => { if (busy) event.preventDefault(); }} onClose={() => { reset(); setEmail(''); }}
      className="m-auto w-[min(32rem,94vw)] rounded-3xl border border-white/15 bg-[#191723] p-5 text-white shadow-2xl backdrop:bg-black/70 sm:p-6">
      <div className="flex items-center justify-between gap-2">
        <h2 id="grant-title" className="flex items-center gap-2 text-lg font-bold" aria-live="polite">
          {stage === 'done' && <CheckCircle2 className="text-emerald-400" size={22} />}
          {stage === 'done' ? copy.done : stage === 'review' ? copy.review : copy.title}
        </h2>
        <button type="button" aria-label={copy.close} className="rounded-full p-2 hover:bg-white/10" disabled={busy}
          onClick={() => dialog.current?.close()}><X size={18} /></button>
      </div>
      {stage === 'lookup' && <form className="mt-4 space-y-4" onSubmit={event => { event.preventDefault(); void submit(); }}>
        <p className="text-sm leading-relaxed text-gray-300">{copy.hint}</p>
        <label className="block text-sm font-semibold">{copy.email}
          <input required dir="ltr" type="email" autoComplete="off" maxLength={254} value={email} disabled={busy}
            className="mt-2 block w-full rounded-xl border border-white/20 bg-black/25 px-3 py-3 font-normal focus:border-purple-400"
            onChange={event => { setEmail(event.target.value); setError(''); }} />
        </label>
        {error && <p className="text-sm text-rose-300" role="alert">{error}</p>}
        <button className={primary + ' w-full'} disabled={busy || !email.trim()}>{busy ? '…' : copy.find}</button>
      </form>}
      {user && <div className="mt-4 space-y-4 text-sm">
        <div className="rounded-2xl bg-white/5 p-4 [overflow-wrap:anywhere]">
          <bdi className="font-bold">{user.username}</bdi>
          <p className="mt-1"><bdi dir="ltr">{user.email}</bdi></p>
          <p className="mt-1 text-xs text-gray-400">ID · <bdi>{user.id}</bdi></p>
        </div>
        {stage === 'choose' && <fieldset className="space-y-2">
          <legend className="font-semibold">{copy.choose}</legend>
          {businessRoles.map(key => <label key={key}
            className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 ${role === key ? 'border-purple-400 bg-purple-500/15' : 'border-white/10 hover:bg-white/5'}`}>
            <input type="radio" name="business-role" checked={role === key} onChange={() => setRole(key)} className="mt-1 accent-purple-500" />
            <span><strong>{copy.roles[key][0]}</strong><span className="mt-1 block text-xs text-gray-300">{copy.roles[key][1]}</span></span>
          </label>)}
        </fieldset>}
        {stage !== 'choose' && role && <>
          <div className="rounded-xl border border-purple-400/50 bg-purple-500/10 p-3">
            <strong className="text-purple-200">{copy.roles[role][0]}</strong>
            <p className="mt-1 text-gray-200">{copy.roles[role][1]}</p>
          </div>
          <p className="leading-relaxed text-gray-300">{stage === 'done' ? copy.next : copy.warning}</p>
        </>}
        <div className="flex flex-wrap justify-end gap-2">
          {stage === 'choose' && <>
            <button type="button" className={secondary} onClick={reset}>{copy.edit}</button>
            <button type="button" className={primary} disabled={!role} onClick={() => setStage('review')}>{copy.review}</button>
          </>}
          {stage === 'review' && <>
            <button type="button" className={secondary} disabled={busy} onClick={() => setStage('choose')}>{copy.back}</button>
            <button type="button" className={primary} disabled={busy} onClick={submit}>{busy ? '…' : copy.confirm}</button>
          </>}
          {stage === 'done' && <button type="button" className={primary} onClick={() => dialog.current?.close()}>{copy.close}</button>}
        </div>
      </div>}
    </dialog>
  </>;
}
