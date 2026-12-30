import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Mail } from 'lucide-react';
import { motion } from 'motion/react';
import { ApiResponseError } from '@shared/apiClient';
import { useApp } from '../../app/AppContext';
import { setWelcomeNotice } from '../../app/welcomeNotice';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { GoogleEntry } from '../../components/auth/GoogleEntry';
import { SheetAction } from '../../components/ui/BottomSheet';
import { businessApi, type LoginMethodPurpose, type LoginMethods } from '../../services/businessApi';
import { loginMethodsCopy } from '../loginMethodsCopy';
import { useSourceCopy } from '../../i18n/sourceCopy';
import { FlatRows, SettingsSubPage, flatRowClass } from '../presentationPrimitives';
import { usePresentation } from '../presentationModel';
import { useActiveSessionGuard } from '../useActiveSessionGuard';

/** Trailing pill of a row: brand for an action, neutral for a state. */
const pillClass = 'inline-flex h-[34px] shrink-0 items-center rounded-full px-3.5 text-sm font-bold';
const sameEmail = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** Arabic-Indic and Persian digits typed on an Arabic keyboard count as the same digits. */
const asciiDigits = (value: string) => value.replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) % 16)).replace(/\D/g, '').slice(0, 6);
/** These answers mean the state on screen is out of date: reload it and leave the step. */
const STALE = ['AUTH_ACCOUNT_CHANGED', 'AUTH_GOOGLE_ALREADY_LINKED', 'AUTH_GOOGLE_NOT_LINKED', 'AUTH_EMAIL_ALREADY_LINKED', 'AUTH_LAST_LOGIN_METHOD'];

type Step =
  | { kind: 'google' }
  | { kind: 'code'; purpose: LoginMethodPurpose; googleTicket?: string };

/**
 * Settings > Linked Accounts, laid out as in the v4 prototype with the two methods that work:
 * the account's email and Google. Shows whether Google is linked and email login is on, and changes
 * either with a 6-digit code sent to the account's own email. It never signs in to another account:
 * a Google answer for anyone else is only explained, never used.
 */
export function LoginMethodsPage() {
  const { locale, authToken, notify, handleLogout } = useApp();
  const { handleBack } = usePresentation();
  // Held in a ref: the guard may be a new function on each render, and the first load must run once.
  const guard = useActiveSessionGuard();
  const guardRef = useRef(guard);
  guardRef.current = guard;
  const captureSession = useCallback(() => guardRef.current(), []);
  const copy = loginMethodsCopy(locale);
  const localizeStatic = useSourceCopy();
  const [methods, setMethods] = useState<LoginMethods | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [step, setStep] = useState<Step | null>(null);
  const [confirmUnlink, setConfirmUnlink] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; tone: 'error' | 'info' } | null>(null);
  // Resend waits per purpose: each purpose has its own code and its own 60s gap.
  const [sentAt, setSentAt] = useState<Partial<Record<LoginMethodPurpose, number>>>({});
  const [cooldown, setCooldown] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const inFlight = useRef(false);
  // Each Google nonce works once: a new key remounts the button with a fresh one after every try.
  const [googleRound, setGoogleRound] = useState(0);

  const load = useCallback(async () => {
    if (!authToken) return;
    const stillCurrent = captureSession();
    setLoadFailed(false);
    try {
      const next = await businessApi.loginMethods(authToken);
      if (stillCurrent()) setMethods(next);
    } catch {
      if (stillCurrent()) setLoadFailed(true);
    }
  }, [authToken, captureSession]);
  useEffect(() => { void load(); }, [load]);

  const waitLeft = step?.kind === 'code' ? Math.max(0, Math.ceil(((sentAt[step.purpose] ?? 0) + cooldown * 1000 - now) / 1000)) : 0;
  useEffect(() => {
    if (!waitLeft) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [waitLeft]);

  const leaveStep = () => { setStep(null); setCode(''); setMessage(null); };

  /** Runs one request at a time and turns its error code into a sentence. */
  const run = async (action: () => Promise<void>, purpose?: LoginMethodPurpose) => {
    if (inFlight.current || !authToken) return;
    inFlight.current = true;
    setBusy(true);
    setMessage(null);
    const stillCurrent = captureSession();
    try {
      await action();
    } catch (reason) {
      if (!stillCurrent()) return;
      const errorCode = reason instanceof Error ? reason.message : '';
      if (errorCode === 'AUTH_UNAUTHORIZED') { void handleLogout(); return; }
      if (STALE.includes(errorCode)) {
        leaveStep();
        setMessage({ text: errorCode === 'AUTH_GOOGLE_ALREADY_LINKED' && methods && !methods.googleLinked ? copy.otherAccount(methods.email) : copy.changed, tone: 'info' });
        await load();
        return;
      }
      if (errorCode === 'AUTH_EMAIL_CODE_INVALID' || errorCode === 'AUTH_PROOF_EXPIRED') {
        setCode('');
        // The Google ticket is spent on the first try, so linking Google starts again from the Google account.
        if (purpose === 'link_google') {
          setStep({ kind: 'google' });
          setMessage({ text: errorCode === 'AUTH_PROOF_EXPIRED' ? copy.proofExpired : copy.codeInvalidGoogle, tone: 'error' });
        } else setMessage({ text: copy.codeInvalid, tone: 'error' });
        return;
      }
      if (errorCode === 'AUTH_EMAIL_CODE_COOLDOWN') {
        const retry = reason instanceof ApiResponseError ? Number(reason.details?.retryAfterSec) : NaN;
        if (purpose && Number.isFinite(retry)) { setSentAt(prev => ({ ...prev, [purpose]: Date.now() })); setCooldown(retry); setNow(Date.now()); }
        setMessage({ text: copy.cooldown, tone: 'error' });
        return;
      }
      setMessage({ text: errorCode === 'AUTH_ACCOUNT_UNAVAILABLE' ? copy.unavailable : copy.failed, tone: 'error' });
    } finally {
      inFlight.current = false;
      if (stillCurrent()) setBusy(false);
    }
  };

  const sendCode = (purpose: LoginMethodPurpose) => run(async () => {
    if (!authToken || !methods) return;
    const sent = await businessApi.sendLoginMethodCode(authToken, methods.email, purpose, locale);
    setSentAt(prev => ({ ...prev, [purpose]: Date.now() }));
    setCooldown(sent.cooldownSec);
    setNow(Date.now());
  }, purpose);

  /** Opens the code step and sends a code, unless one for this purpose is still fresh. */
  const openCodeStep = (purpose: LoginMethodPurpose, googleTicket?: string) => {
    setStep({ kind: 'code', purpose, googleTicket });
    setCode('');
    const last = sentAt[purpose];
    if (!last || Date.now() - last > cooldown * 1000) void sendCode(purpose);
  };

  const onGoogleCredential = async (credential: string, nonce: string) => {
    let ticket: string | undefined;
    await run(async () => {
      if (!methods) return;
      // Only the confirm step for this same account is used; any session or sign-up answer is dropped.
      const result = await businessApi.confirmGoogleAuth(credential, nonce);
      if (result.kind === 'confirm-google' && sameEmail(result.email, methods.email)) ticket = result.ticket;
      else setMessage({ text: 'email' in result && !sameEmail(result.email, methods.email) ? copy.differentEmail(methods.email) : copy.otherAccount(methods.email), tone: 'error' });
    }, 'link_google');
    setGoogleRound(round => round + 1);
    if (ticket) openCodeStep('link_google', ticket);
  };

  const submitCode = (event: FormEvent) => {
    event.preventDefault();
    if (step?.kind !== 'code' || code.length !== 6) return;
    const { purpose, googleTicket } = step;
    void run(async () => {
      if (!authToken || !methods) return;
      if (purpose === 'unlink_google') {
        await businessApi.unlinkGoogle(authToken, methods.email, code);
        // Every token is gone now, this one included: clear it here and open Log in with a notice.
        setWelcomeNotice('googleUnlinked');
        await handleLogout();
        return;
      }
      const next = purpose === 'link_google'
        ? await businessApi.linkGoogle(authToken, methods.email, code, googleTicket ?? '')
        : await businessApi.linkEmailLogin(authToken, methods.email, code);
      setMethods(next);
      leaveStep();
      notify(purpose === 'link_google' ? copy.googleLinked : copy.emailTurnedOn);
    }, purpose);
  };

  const feedback = message && <p role={message.tone === 'error' ? 'alert' : 'status'}
    className={`px-4 pt-3 text-sm ${message.tone === 'error' ? 'text-rose-300' : 'text-ink-2'}`}>{message.text}</p>;

  const overview = methods && <>
    <FlatRows className="mt-1.5">
      <li>
        <div className={flatRowClass}>
          <Mail aria-hidden="true" className="size-6 shrink-0" strokeWidth={1.8} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-semibold text-ink">{localizeStatic("Email Address")}</span>
            <bdi dir="ltr" className="block truncate text-[13.5px] text-ink-2 rtl:text-right">{methods.email}</bdi>
          </span>
          {methods.emailLinked
            ? <span className={`${pillClass} bg-surface-1 text-ink-2`} data-login-state="email-on">{copy.on}</span>
            : <button type="button" disabled={busy} onClick={() => openCodeStep('link_email')} className="-my-2 inline-flex min-h-11 shrink-0 items-center disabled:opacity-50">
              <span className={`${pillClass} bg-brand text-white`}>{copy.turnOn}</span>
            </button>}
        </div>
      </li>
    </FlatRows>
    <FlatRows className="mt-3.5">
      <li>
        <div className={flatRowClass}>
          <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-[#a6453f] text-[15px] font-bold text-ink">G</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-semibold text-ink">{copy.google}</span>
            {methods.googleLinked && <span className="block truncate text-[13.5px] text-ink-2">{copy.linked}</span>}
          </span>
          {!methods.googleLinked
            ? <button type="button" disabled={busy} onClick={() => { setMessage(null); setStep({ kind: 'google' }); }} className="-my-2 inline-flex min-h-11 shrink-0 items-center disabled:opacity-50">
              <span className={`${pillClass} bg-surface-2 text-ink`}>{copy.link}</span>
            </button>
            : methods.canUnlinkGoogle && <button type="button" disabled={busy} onClick={() => { setMessage(null); setConfirmUnlink(true); }} className="-my-2 inline-flex min-h-11 shrink-0 items-center disabled:opacity-50">
              <span className={`${pillClass} bg-surface-2 text-ink`}>{copy.unlink}</span>
            </button>}
        </div>
      </li>
    </FlatRows>
    {!methods.emailLinked && <p className="px-4 pt-3 text-[12.5px] text-ink-3">{methods.googleLinked && !methods.canUnlinkGoogle ? copy.lastMethod : copy.emailOffHint}</p>}
  </>;

  const googleStep = step?.kind === 'google' && methods && <div className="space-y-4 px-4 pt-1">
    <p className="text-[15px] text-ink">{copy.chooseGoogle(methods.email)}</p>
    <GoogleEntry key={googleRound} language={locale} unavailable={copy.googleUnavailable} busy={busy} onCredential={(credential, nonce) => void onGoogleCredential(credential, nonce)} />
    <button type="button" disabled={busy} onClick={leaveStep} className="min-h-11 w-full rounded-[14px] bg-surface-1 font-bold text-ink disabled:opacity-50">{copy.cancel}</button>
  </div>;

  const codeStep = step?.kind === 'code' && methods && <form onSubmit={submitCode} className="space-y-3.5 px-4 pt-1" noValidate>
    <p className="text-[15px] text-ink">{copy.codeSent(methods.email)}</p>
    <div>
      <label htmlFor="login-method-code" className="block pb-1.5 text-[13px] font-semibold text-ink-2">{copy.codeLabel}</label>
      <input id="login-method-code" dir="ltr" value={code} disabled={busy}
        inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" required
        onChange={event => { setMessage(null); setCode(asciiDigits(event.target.value)); }}
        className="h-[50px] w-full rounded-xl border-[1.5px] border-transparent bg-surface-1 px-3.5 text-center text-lg tracking-[0.4em] text-ink outline-none focus:border-brand focus:bg-canvas" />
      <button type="button" disabled={busy || waitLeft > 0} onClick={() => void sendCode(step.purpose)}
        className="mt-1 min-h-11 text-sm font-semibold text-brand-ink disabled:text-ink-3">
        {waitLeft > 0 ? copy.resendIn(waitLeft) : copy.resend}
      </button>
    </div>
    <SheetAction type="submit" disabled={busy || code.length !== 6}>{busy ? copy.working : copy.confirm}</SheetAction>
    <button type="button" disabled={busy} onClick={leaveStep} className="min-h-11 w-full rounded-[14px] bg-surface-1 font-bold text-ink disabled:opacity-50">{copy.cancel}</button>
  </form>;

  return (
    <motion.div key="settings_login_methods" dir={locale === 'ar' ? 'rtl' : 'ltr'} lang={locale}>
      <SettingsSubPage flush title={step ? copy.stepTitle[step.kind === 'google' ? 'link_google' : step.purpose] : localizeStatic("Linked Accounts")}
        onBack={() => { if (busy) return; if (step) leaveStep(); else handleBack(); }}>
        {!methods ? (loadFailed
          ? <div className="space-y-3 px-4 pt-2"><p role="alert" className="text-sm text-rose-300">{copy.loadFailed}</p>
            <button type="button" onClick={() => void load()} className="min-h-11 rounded-[14px] bg-surface-1 px-4 font-bold text-ink">{copy.retry}</button></div>
          : <p role="status" className="px-4 pt-2 text-sm text-ink-2">{copy.loading}</p>)
          : step ? <>{googleStep}{codeStep}</> : overview}
        {feedback}
      </SettingsSubPage>
      <ConfirmDialog open={confirmUnlink} danger title={copy.unlinkTitle} description={copy.unlinkBody}
        confirmLabel={copy.unlink} cancelLabel={copy.cancel}
        onDismiss={() => setConfirmUnlink(false)}
        onConfirm={() => { setConfirmUnlink(false); openCodeStep('unlink_google'); }} />
    </motion.div>
  );
}
