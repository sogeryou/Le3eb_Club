import { LtrAmount } from '../i18n/LocalizedNumber';
import { LEGAL_CONTACT_EMAIL } from '../views/legalCopy';
import { useEffect, useState } from 'react';
import { useApp } from '../app/AppContext';
import { businessApi, type DeletionLogin } from '../services/businessApi';
import { accountDeletionCopy } from './accountDeletionCopy';
import { PageHeader } from './PageHeader';
import { SheetAction } from './ui/BottomSheet';

const AGENCY_OWNER = 'DELETION_AGENCY_OWNER';

export function DeletionCancellation({ proof, onExit }: { proof: DeletionLogin; onExit: () => void }) {
  const { locale } = useApp();
  const copy = accountDeletionCopy(locale);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState(false);
  return <main className="min-h-screen bg-canvas text-ink p-6" dir={locale === 'ar' ? 'rtl' : 'ltr'}>
    <section className="mx-auto max-w-lg space-y-6 py-12">
      <h1 className="text-2xl font-bold">{done ? copy.cancelled : copy.pending}</h1>
      {!done && <><p>{copy.frozen}</p><p>{copy.deadline}: {new Date(proof.executeAfter).toLocaleString(locale)}</p>
        {proof.cancellationToken && <SheetAction disabled={busy} onClick={async () => {
          setBusy(true); setError(false);
          try { await businessApi.cancelDeletion(proof.cancellationToken!); setDone(true); }
          catch { setError(true); } finally { setBusy(false); }
        }}>{busy ? copy.wait : copy.cancel}</SheetAction>}</>}
      {error && <p role="alert">{copy.failed}</p>}
      <SheetAction tone="secondary" disabled={busy} onClick={onExit}>{copy.exit}</SheetAction>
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
      const code = reason instanceof Error ? reason.message : '';
      if (['DELETION_AGENCY_OWNER', 'DELETION_BLOCKED_BY_DEBT', 'DELETION_BALANCE_CHANGED', 'DELETION_ASSETS_CHANGED', 'DELETION_MANUAL_REVIEW_REQUIRED'].includes(code) && activeToken) {
        setPreview(await businessApi.deletionPreview(activeToken).catch(() => null));
        setDiamonds(false); setCoins(false); setCode('');
      }
      // Becoming an owner after the page opened is answered with the same line the page shows up front.
      setError(code === 'AUTH_EMAIL_CODE_COOLDOWN' ? copy.cooldown : code === 'DELETION_AGENCY_OWNER' ? copy.agencyOwner : copy.failed);
    } finally { setBusy(false); }
  };
  return <div data-deletion-page className="min-h-screen bg-canvas text-ink" dir={locale === 'ar' ? 'rtl' : 'ltr'}><section className="mx-auto max-w-xl space-y-5 p-6 pb-24">
    {requested ? <h1 className="text-2xl font-bold">{copy.pending}</h1>
      : <div className="-mx-4 -mt-4"><PageHeader title={copy.title} onBack={onBack} backDisabled={busy} /></div>}
    {requested ? <><p>{copy.frozen}</p><p>{copy.deadline}: {new Date(requested).toLocaleString(locale)}</p>
      <SheetAction tone="secondary" onClick={() => token ? onBack() : void handleLogout()}>{copy.exit}</SheetAction></> : <>
      {/* An owner must hand the agency over or dissolve it first; only support can do either. */}
      {(preview?.blocker === 'DELETION_BLOCKED_BY_DEBT' || preview?.blocker === AGENCY_OWNER) && <p role="alert" data-deletion-blocker={preview.blocker} className="text-amber-300">
        <span>{preview.blocker === AGENCY_OWNER ? copy.agencyOwner : copy.debt}</span>{' '}
        {restrictedStatus ? <a className="font-semibold text-brand-ink underline underline-offset-2" href={'mailto:' + LEGAL_CONTACT_EMAIL}>{copy.contact}</a> :
        <button type="button" className="inline-flex min-h-11 items-center align-middle font-semibold text-brand-ink underline underline-offset-2"
          onClick={() => navigateTo('FEEDBACK')}>{copy.contact}</button>}
      </p>}
      {restrictedStatus && <p role="status" className="text-amber-200">{copy.restrictedNotice}</p>}
      <p className="text-ink">{copy.explanation}</p><p>{copy.chat}</p><p>{copy.coins}</p><p>{copy.conditions}</p>
      <dl className="-mx-6 divide-y divide-line border-y border-line">
        {(['balance', 'diamonds'] as const).map((key, i) => <div className="flex justify-between gap-4 px-6 py-[11px] text-[14.5px]" key={key}>
          <dt className="text-ink-2">{[copy.balance, copy.diamonds][i]}</dt><dd><LtrAmount>{preview ? preview[key].toLocaleString(locale === 'ar' ? 'en' : locale) : '…'}</LtrAmount></dd>
        </div>)}
      </dl><p className="text-sm text-ink-2">{copy.records}</p>
      {preview?.blocker && preview.blocker !== 'DELETION_BLOCKED_BY_DEBT' && preview.blocker !== AGENCY_OWNER && <p role="alert" className="text-amber-300">{preview.reviewRequired ? copy.reviewRequired : preview.blocker === 'DELETION_PENDING_REGION_CHANGE' ? copy.pendingRegionChange : copy.blocked}</p>}
      <form className="space-y-5" onSubmit={event => { event.preventDefault(); void perform(async () => {
        if (!activeToken || !preview) return;
        const result = await businessApi.requestDeletion(activeToken, code, diamonds, preview.diamonds, preview.revision);
        setRequested(result.executeAfter);
      }); }}>
        <label className="flex min-h-11 items-center gap-3"><input type="checkbox" className="size-5 shrink-0" checked={coins} onChange={e => setCoins(e.target.checked)} />{copy.confirmCoins}</label>
        {Boolean(preview?.diamonds) && <label className="flex min-h-11 items-center gap-3"><input type="checkbox" className="size-5 shrink-0" checked={diamonds} onChange={e => setDiamonds(e.target.checked)} />{copy.confirmDiamonds}</label>}
        <div>
          <label htmlFor="deletion-code" className="block">{copy.code}</label>
          <div className="mt-2 flex items-center gap-2 rounded-xl border-[1.5px] border-transparent bg-surface-1 pe-1 focus-within:border-brand">
            <input id="deletion-code" className="min-w-0 flex-1 bg-transparent p-3 outline-none" value={code}
              inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" required
              onChange={e => setCode(e.target.value.replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) % 16)).replace(/\D/g, ''))} />
            <button type="button" className="min-h-11 shrink-0 px-3 text-sm font-semibold text-brand-ink disabled:opacity-40" disabled={busy || !preview || Boolean(preview.blocker)} onClick={() => void perform(async () => {
              if (!activeToken) return;
              if (Date.now() < sentUntil) { setError(copy.cooldown); return; }
              const result = await businessApi.sendDeletionCode(activeToken);
              setSent(true); setSentUntil(Date.now() + result.cooldownSec * 1000);
            })}>{copy.send}</button>
          </div>
          {sent && <p role="status" className="mt-2 text-sm text-ink-2">{copy.sent}</p>}
        </div>
        <SheetAction type="submit" tone="danger" disabled={busy || !coins || !preview || Boolean(preview.blocker) ||
          (preview.diamonds > 0 && !diamonds) || code.length !== 6}>{busy ? copy.wait : copy.submit}</SheetAction>
      </form>
    </>}
    {error && !(preview?.blocker === AGENCY_OWNER && error === copy.agencyOwner) && <p role="alert" className="text-red-300">{error}</p>}
  </section></div>;
}
