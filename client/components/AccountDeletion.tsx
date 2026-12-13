import { LtrAmount } from '../i18n/LocalizedNumber';
import { LEGAL_CONTACT_EMAIL } from '../views/legalCopy';
import { useEffect, useState } from 'react';
import { useApp } from '../app/AppContext';
import { businessApi, type DeletionLogin } from '../services/businessApi';
import { accountDeletionCopy } from './accountDeletionCopy';

const button = 'min-h-11 rounded-xl border border-white/20 px-4 py-3 disabled:opacity-50';

export function DeletionCancellation({ proof, onExit }: { proof: DeletionLogin; onExit: () => void }) {
  const { locale } = useApp();
  const copy = accountDeletionCopy(locale);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState(false);
  return <main className="min-h-screen bg-[#0f071a] text-white p-6" dir={locale === 'ar' ? 'rtl' : 'ltr'}>
    <section className="mx-auto max-w-lg space-y-6 py-12">
      <h1 className="text-2xl font-bold">{done ? copy.cancelled : copy.pending}</h1>
      {!done && <><p>{copy.frozen}</p><p>{copy.deadline}: {new Date(proof.executeAfter).toLocaleString(locale)}</p>
        {proof.cancellationToken && <button className={button} disabled={busy} onClick={async () => {
          setBusy(true); setError(false);
          try { await businessApi.cancelDeletion(proof.cancellationToken!); setDone(true); }
          catch { setError(true); } finally { setBusy(false); }
        }}>{busy ? copy.wait : copy.cancel}</button>}</>}
      {error && <p role="alert">{copy.failed}</p>}
      <button className={button + ' block'} disabled={busy} onClick={onExit}>{copy.exit}</button>
    </section>
  </main>;
}

export function AccountDeletion({ onBack, token, restrictedStatus }: {
  onBack: () => void; token?: string; restrictedStatus?: 'FROZEN' | 'RISK_HOLD';
}) {
  const { authToken, locale, handleLogout, navigateTo } = useApp();
  const activeToken = token ?? authToken;
  const copy = accountDeletionCopy(locale);
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof businessApi.deletionPreview>> | null>(null);
  const [coins, setCoins] = useState(false);
  const [diamonds, setDiamonds] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [sentUntil, setSentUntil] = useState(0);
  const [error, setError] = useState('');
  const [requested, setRequested] = useState<number | null>(null);
  useEffect(() => {
    let active = true;
    if (activeToken) void businessApi.deletionPreview(activeToken).then(value => { if (active) setPreview(value); })
      .catch(() => { if (active) setError(copy.failed); });
    return () => { active = false; };
  }, [activeToken, copy]);
  const perform = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true); setError('');
    try { await action(); } catch (reason) {
      if (reason instanceof Error && ['DELETION_BLOCKED_BY_DEBT', 'DELETION_BALANCE_CHANGED', 'DELETION_ASSETS_CHANGED', 'DELETION_MANUAL_REVIEW_REQUIRED'].includes(reason.message) && activeToken) {
        setPreview(await businessApi.deletionPreview(activeToken).catch(() => null));
        setDiamonds(false); setCoins(false); setCode('');
      }
      setError(reason instanceof Error && reason.message === 'AUTH_EMAIL_CODE_COOLDOWN' ? copy.cooldown : copy.failed);
    } finally { setBusy(false); }
  };
  return <section className="mx-auto max-w-xl space-y-5 p-6 pb-24" dir={locale === 'ar' ? 'rtl' : 'ltr'}>
    {!requested && <button className={button} onClick={onBack} disabled={busy}>{copy.back}</button>}
    <h1 className="text-2xl font-bold">{requested ? copy.pending : copy.title}</h1>
    {requested ? <><p>{copy.frozen}</p><p>{copy.deadline}: {new Date(requested).toLocaleString(locale)}</p>
      <button className={button} onClick={() => token ? onBack() : void handleLogout()}>{copy.exit}</button></> : <>
      {preview?.blocker === 'DELETION_BLOCKED_BY_DEBT' && <aside role="alert" className="rounded-2xl border border-amber-300/30 bg-amber-400/10 p-4 text-amber-100">
        <p>{copy.debt}</p>
        {restrictedStatus ? <a className={button + ' mt-3 inline-block'} href={'mailto:' + LEGAL_CONTACT_EMAIL}>{copy.contact}</a> :
        <button type="button" className={button + ' mt-3 bg-amber-200 text-slate-950 font-bold'}
          onClick={() => navigateTo('FEEDBACK')}>{copy.contact}</button>}
      </aside>}
      {restrictedStatus && <p role="status" className="text-amber-200">{copy.restrictedNotice}</p>}
      <p className="text-gray-200">{copy.explanation}</p><p>{copy.chat}</p><p>{copy.coins}</p><p>{copy.conditions}</p>
      <dl className="rounded-2xl border border-white/15 p-5 space-y-3">
        {(['purchasedBalance', 'giftedBalance', 'diamonds'] as const).map((key, i) => <div className="flex justify-between gap-4" key={key}>
          <dt>{[copy.purchased, copy.gifted, copy.diamonds][i]}</dt><dd><LtrAmount>{preview ? preview[key].toLocaleString(locale === 'ar' ? 'en' : locale) : '…'}</LtrAmount></dd>
        </div>)}
      </dl><p className="text-sm text-gray-300">{copy.records}</p>
      {preview?.blocker && preview.blocker !== 'DELETION_BLOCKED_BY_DEBT' && <p role="alert" className="text-amber-300">{preview.reviewRequired ? copy.reviewRequired : preview.blocker === 'DELETION_PENDING_REGION_CHANGE' ? copy.pendingRegionChange : copy.blocked}</p>}
      <form className="space-y-5" onSubmit={event => { event.preventDefault(); void perform(async () => {
        if (!activeToken || !preview) return;
        const result = await businessApi.requestDeletion(activeToken, code, diamonds, preview.diamonds, preview.revision);
        setRequested(result.executeAfter);
      }); }}>
        <label className="flex gap-3 items-start"><input type="checkbox" className="mt-1 size-5 shrink-0" checked={coins} onChange={e => setCoins(e.target.checked)} />{copy.confirmCoins}</label>
        {Boolean(preview?.diamonds) && <label className="flex gap-3 items-start"><input type="checkbox" className="mt-1 size-5 shrink-0" checked={diamonds} onChange={e => setDiamonds(e.target.checked)} />{copy.confirmDiamonds}</label>}
        <button type="button" className={button} disabled={busy || !preview || Boolean(preview.blocker)} onClick={() => void perform(async () => {
          if (!activeToken) return;
          if (Date.now() < sentUntil) { setError(copy.cooldown); return; }
          const result = await businessApi.sendDeletionCode(activeToken);
          setSent(true); setSentUntil(Date.now() + result.cooldownSec * 1000);
        })}>{copy.send}</button>
        {sent && <p role="status">{copy.sent}</p>}
        <label className="block">{copy.code}<input className="block mt-2 w-full rounded-xl bg-white/10 p-3" value={code}
          inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" required
          onChange={e => setCode(e.target.value.replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) % 16)).replace(/\D/g, ''))} /></label>
        <button className={button + ' bg-red-500/20 text-red-200 w-full'} disabled={busy || !coins || !preview || Boolean(preview.blocker) ||
          (preview.diamonds > 0 && !diamonds) || code.length !== 6}>{busy ? copy.wait : copy.submit}</button>
      </form>
    </>}
    {error && <p role="alert" className="text-red-300">{error}</p>}
  </section>;
}
