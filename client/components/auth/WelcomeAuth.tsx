import { intlLocale } from '../../i18n/format';
import { isLocale } from '../../i18n/locale';
import { LegalLinks } from '../../views/LegalPage';
import { countryCodes as profileCountries } from '@shared/regions';
import { isStrongPassword, PASSWORD_LEGACY_MAX_LENGTH } from '@shared/passwordPolicy';
import { ApiResponseError } from '@shared/apiClient';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, ChevronDown, Eye, EyeOff, Gamepad2, Plus } from 'lucide-react';
import { DEFAULT_REGISTRATION_AVATAR, REGISTRATION_AVATAR_LIMIT, isAdultBirthDate, isValidNickname } from '@shared/registration';
import { businessApi, type RegistrationProfile, type WelcomeResult } from '../../services/businessApi';
import { useApp } from '../../app/AppContext';
import { BirthDatePicker } from './BirthDatePicker';
import { AvatarCropDialog } from './AvatarCropDialog';
import { GoogleEntry } from './GoogleEntry';
import { clearWelcomeNotice, readWelcomeNotice, type WelcomeNotice } from '../../app/welcomeNotice';
import { welcomeCopy } from './welcomeCopy';
import { wordlistBlock, wordlistMessage } from '../../i18n/wordlistCopy';
import './welcomeAuth.css';
import { AccountDeletion, DeletionCancellation } from '../AccountDeletion';
import type { DeletionLogin, DeletionRequestLogin } from '../../services/businessApi';


const photoTypes = new Map([['png', 'image/png'], ['jpg', 'image/jpeg'], ['jpeg', 'image/jpeg'], ['webp', 'image/webp']]);
const acceptedPhotos = '.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp';
type Screen = 'welcome' | 'email' | 'code' | 'profile' | 'reset' | 'reset-verify';
type LoginMethod = 'email_code' | 'password';
type Continuation = Extract<WelcomeResult, { ticket: string }>;
type ErrorLabel = 'invalidCode' | 'expired' | 'mailUnavailable' | 'cooldown' | 'invalidProfile' |
  'accountUnavailable' | 'googleUnavailable' | 'choosePhoto' | 'avatarUploadFailed' |
  'invalidCredentials' | 'rateLimited' | 'passwordWeak' | 'passwordMismatch' | 'failed';
const errorCopy: Record<string, ErrorLabel> = {
  AUTH_EMAIL_CODE_INVALID: 'invalidCode', AUTH_PROOF_EXPIRED: 'expired', AUTH_ACCOUNT_CHANGED: 'expired',
  AUTH_MAIL_UNAVAILABLE: 'mailUnavailable', AUTH_EMAIL_CODE_COOLDOWN: 'cooldown',
  AUTH_PROFILE_INVALID: 'invalidProfile', AUTH_AVATAR_REQUIRED: 'avatarUploadFailed',
  AUTH_ACCOUNT_UNAVAILABLE: 'accountUnavailable', DEVICE_BANNED: 'accountUnavailable',
  AUTH_GOOGLE_INVALID: 'googleUnavailable', AUTH_GOOGLE_ALREADY_LINKED: 'accountUnavailable',
  AUTH_GOOGLE_UNAVAILABLE: 'googleUnavailable',
  AUTH_AVATAR_INVALID: 'choosePhoto', AUTH_INVALID_CREDENTIALS: 'invalidCredentials',
  AUTH_LOGIN_RATE_LIMITED: 'rateLimited', AUTH_PASSWORD_WEAK: 'passwordWeak',
  AUTH_PASSWORD_MISMATCH: 'passwordMismatch',
};

function Brand() {
  return <div className="wa-brand"><Gamepad2 aria-hidden="true" /><strong dir="ltr">Le3eb</strong></div>;
}

export function WelcomeAuth() {
  const { locale, setLocale, t, deviceId, enterFromWelcome } = useApp();
  const language = locale === 'ar' ? 'ar' : locale === 'tr' ? 'tr' : 'en';
  const copy = welcomeCopy[language];
  // A notice left by the app before it signed out (e.g. after unlinking Google) opens Log in directly.
  const [arrival] = useState(readWelcomeNotice);
  const [screen, setScreen] = useState<Screen>(arrival ? 'email' : 'welcome');
  const [deletion, setDeletion] = useState<DeletionLogin | null>(null);
  const [deletionRequest, setDeletionRequest] = useState<DeletionRequestLogin | null>(null);
  const [register, setRegister] = useState(false);
  const [loginMethod, setLoginMethod] = useState<LoginMethod>('email_code');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [code, setCode] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [resetConfirmPassword, setResetConfirmPassword] = useState('');
  const [showResetNew, setShowResetNew] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [cooldown, setCooldown] = useState({ email: '', purpose: 'login' as 'login' | 'reset_password', until: 0 });
  const [seconds, setSeconds] = useState(0);
  const [pending, setPending] = useState<Continuation | null>(null);
  const [username, setUsername] = useState('');
  const [gender, setGender] = useState<RegistrationProfile['gender'] | ''>('');
  const [country, setCountry] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [dateOpen, setDateOpen] = useState(false);
  const dateTrigger = useRef<HTMLButtonElement>(null);
  const genderDialog = useRef<HTMLDialogElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoToCrop, setPhotoToCrop] = useState<File | null>(null);
  const [photoUrl, setPhotoUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const [errorState, setErrorState] = useState<{ label: ErrorLabel; retryAfterSec?: number } | null>(null);
  const [notice, setNotice] = useState<'passwordResetDone' | WelcomeNotice | null>(arrival);
  useEffect(() => { if (arrival) clearWelcomeNotice(); }, [arrival]);

  useEffect(() => {
    const update = () => setSeconds(Math.max(0, Math.ceil((cooldown.until - Date.now()) / 1000)));
    update();
    const id = window.setInterval(update, 250);
    return () => window.clearInterval(id);
  }, [cooldown]);
  useEffect(() => {
    if (!photo) { setPhotoUrl(''); return; }
    const url = URL.createObjectURL(photo);
    setPhotoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  // The nickname the server refused for its wording; said under the nickname box until it changes.
  const [blockedNickname, setBlockedNickname] = useState<string | null>(null);
  const nicknameBlocked = blockedNickname !== null && blockedNickname === username;
  const setError = (label: ErrorLabel | null, retryAfterSec?: number) => {
    setErrorState(label ? { label, retryAfterSec } : null);
  };
  const move = (next: Screen, keepNotice = false) => {
    setError(null);
    if (!keepNotice) setNotice(null);
    setScreen(next);
  };
  const start = (isRegistration: boolean) => {
    setRegister(isRegistration);
    setPending(null);
    setPassword('');
    setShowPassword(false);
    if (isRegistration) setLoginMethod('email_code');
    move('email');
  };
  const perform = async (action: () => Promise<void>) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try { await action(); } catch (reason) {
      const codeKey = reason instanceof Error ? reason.message : '';
      // Everything typed and the chosen photo stay; the same ticket is used again once the nickname changes.
      if (screen === 'profile' && wordlistBlock(reason)?.field === 'username') { setBlockedNickname(username); return; }
      const label = errorCopy[codeKey] ?? 'failed';
      const retryAfterSec = reason instanceof ApiResponseError && typeof reason.details?.retryAfterSec === 'number'
        ? reason.details.retryAfterSec
        : undefined;
      setError(label, retryAfterSec);
    } finally { inFlight.current = false; setBusy(false); }
  };
  const sendCode = async (address: string) => {
    const normalized = address.trim().toLowerCase();
    if (normalized !== cooldown.email || cooldown.purpose !== 'login' || Date.now() >= cooldown.until) {
      const result = await businessApi.sendEmailCode(normalized, 'login', deviceId || undefined, locale);
      setCooldown({ email: normalized, purpose: 'login', until: Date.now() + result.cooldownSec * 1000 });
      setSeconds(result.cooldownSec);
      setCode('');
    }
    setEmail(normalized);
    move('code');
  };
  const sendResetCode = async (address: string) => {
    const normalized = address.trim().toLowerCase();
    if (normalized !== cooldown.email || cooldown.purpose !== 'reset_password' || Date.now() >= cooldown.until) {
      const result = await businessApi.sendEmailCode(normalized, 'reset_password', deviceId || undefined, locale);
      setCooldown({ email: normalized, purpose: 'reset_password', until: Date.now() + result.cooldownSec * 1000 });
      setSeconds(result.cooldownSec);
      setCode('');
    }
    setEmail(normalized);
    setResetNewPassword('');
    setResetConfirmPassword('');
    move('reset-verify');
  };
  const submitPasswordLogin = async () => {
    const normalized = email.trim().toLowerCase();
    const result = await businessApi.login(normalized, password, deviceId || undefined);
    setPassword('');
    if ('kind' in result) {
      if (result.kind === 'deletion') { setDeletion(result); return; }
      if (result.kind === 'deletion-request') { setDeletionRequest(result); return; }
    }
    enterFromWelcome(result);
  };
  const submitPasswordReset = async () => {
    if (!isStrongPassword(resetNewPassword)) {
      setError('passwordWeak');
      return;
    }
    if (resetNewPassword !== resetConfirmPassword) {
      setError('passwordMismatch');
      return;
    }
    await businessApi.resetPassword(email, code, resetNewPassword, resetConfirmPassword, deviceId || undefined);
    setCode('');
    setPassword('');
    setResetNewPassword('');
    setResetConfirmPassword('');
    setShowResetNew(false);
    setShowResetConfirm(false);
    setRegister(false);
    setLoginMethod('password');
    setNotice('passwordResetDone');
    move('email', true);
  };
  const continueWith = async (result: WelcomeResult) => {
    if (result.kind === 'deletion') { setDeletion(result); return; }
    if (result.kind === 'deletion-request') { setDeletionRequest(result); return; }
    if (result.kind === 'session') { enterFromWelcome(result.session); return; }
    setEmail(result.email);
    setPending(result);
    if (result.kind === 'confirm-google') {
      setCode('');
      move('code');
      await sendCode(result.email);
      return;
    }
    setPhoto(null);
    setPhotoToCrop(null);
    setUsername('');
    setGender('');
    setCountry('');
    setBirthDate('');
    move('profile');
  };
  const submit = (event: FormEvent, action: () => Promise<void>) => {
    event.preventDefault();
    void perform(action);
  };
  const finish = async () => {
    if (!pending || !gender || !country || !isValidNickname(username) || !isAdultBirthDate(birthDate)) {
      setError('invalidProfile');
      return;
    }
    if (photo) {
      try {
        await businessApi.uploadRegistrationAvatar(pending.ticket, photo);
      } catch (reason) {
        const key = reason instanceof Error ? reason.message : '';
        setError(errorCopy[key] ?? 'avatarUploadFailed');
        return;
      }
    }
    enterFromWelcome(await businessApi.completeWelcomeRegistration(
      pending.ticket, { username, gender, country, birthDate }, !photo, deviceId || undefined,
    ));
  };
  const choosePhoto = (file?: File) => {
    if (!file) return;
    const type = file.type || photoTypes.get(file.name.split('.').pop()?.toLowerCase() ?? '');
    if (!type || ![...photoTypes.values()].includes(type) || file.size === 0 || file.size > REGISTRATION_AVATAR_LIMIT) {
      setError('choosePhoto');
      return;
    }
    setError(null);
    setPhotoToCrop(file.type ? file : new File([file], file.name, { type }));
  };
  const dateClose = () => { setDateOpen(false); dateTrigger.current?.focus(); };
  const back = () => {
    setPending(null);
    setCode('');
    if (screen === 'email') { move('welcome'); return; }
    if (screen === 'reset') { move('email'); return; }
    if (screen === 'reset-verify') { move('reset'); return; }
    move('email');
  };
  const countryNames = new Intl.DisplayNames([intlLocale(language)], { type: 'region' });
  // Listed by the name the person reads, not by country code.
  const countries = [...profileCountries].sort((a, b) =>
    (countryNames.of(a) ?? a).localeCompare(countryNames.of(b) ?? b, intlLocale(language)));
  const resendSeconds = cooldown.email === email && cooldown.purpose === 'login' ? seconds : 0;
  const resetResendSeconds = cooldown.email === email && cooldown.purpose === 'reset_password' ? seconds : 0;
  const displayDate = birthDate && new Intl.DateTimeFormat(intlLocale(language), {
    year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC',
  }).format(new Date(birthDate + 'T00:00:00Z'));

  const errorMessage = errorState
    ? errorState.label === 'rateLimited' && errorState.retryAfterSec
      ? errorState.retryAfterSec >= 60
        ? copy.rateLimitedMinutes.replace('{count}', String(Math.ceil(errorState.retryAfterSec / 60)))
        : copy.rateLimitedSeconds.replace('{count}', String(Math.ceil(errorState.retryAfterSec)))
      : copy[errorState.label]
    : null;

  const normalizeDigits = (raw: string) =>
    raw.replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) % 16)).replace(/\D/g, '');

  if (deletion) return <DeletionCancellation proof={deletion} onExit={() => { setDeletion(null); setCode(''); setScreen('welcome'); }} />;
  if (deletionRequest) return <main className="min-h-screen bg-canvas text-ink">
    <AccountDeletion token={deletionRequest.deletionToken} restrictedStatus={deletionRequest.accountStatus}
      onBack={() => { setDeletionRequest(null); setCode(''); setScreen('welcome'); }} />
  </main>;
  return <main className="welcome-auth" dir={language === 'ar' ? 'rtl' : 'ltr'} lang={language}>
    <div className={screen === 'welcome' ? 'wa-panel wa-welcome' : 'wa-panel'}>
    {screen === 'welcome' ? <>
      <div className="wa-welcome-top">
        <Brand />
        <select aria-label={t('settings.language')} value={locale} disabled={busy}
          onChange={event => { if (isLocale(event.target.value)) setLocale(event.target.value); }}>
          <option value="ar">العربية</option><option value="en">English</option><option value="tr">Türkçe</option>
        </select>
      </div>
      <div className="wa-hero">
        <Gamepad2 className="wa-hero-icon" aria-hidden="true" />
        <h1>{copy.welcome}</h1>
        <p className="wa-muted">{copy.tagline}</p>
      </div>
      <div className="wa-stack wa-entry-buttons">
        <button className="wa-primary" onClick={() => start(false)}>{copy.login}</button>
        <button className="wa-secondary" onClick={() => start(true)}>{copy.register}</button>
      </div>
    </> : <>
      <header className="wa-header">
        <button type="button" className="wa-back" onClick={back} disabled={busy} aria-label={copy.back}><ArrowLeft /></button>
        {screen === 'email' && <Brand />}
      </header>
      {screen === 'email' && <>
        <h1>{register ? copy.register : copy.login}</h1>
        {notice && <p className="wa-success" role="status">{copy[notice]}</p>}
        {!register && (
          <div className="wa-tabs" role="tablist" aria-label={copy.login}>
            <button
              type="button"
              role="tab"
              aria-selected={loginMethod === 'email_code'}
              className="wa-tab"
              disabled={busy}
              onClick={() => { setLoginMethod('email_code'); setError(null); }}
            >
              {copy.emailCodeTab}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={loginMethod === 'password'}
              className="wa-tab"
              disabled={busy}
              onClick={() => { setLoginMethod('password'); setError(null); }}
            >
              {copy.passwordTab}
            </button>
          </div>
        )}
        {register || loginMethod === 'email_code' ? (
          <form className="wa-stack wa-email" onSubmit={event => submit(event, () => sendCode(email))}>
            <label>{copy.email} <span className="wa-required">*</span>
              <input type="email" dir="ltr" autoComplete="email" maxLength={254} value={email}
                onChange={event => setEmail(event.target.value)} placeholder="player@example.com" required />
            </label>
            <button className="wa-primary" disabled={busy}>{busy ? copy.waiting : copy.send}</button>
          </form>
        ) : (
          <form className="wa-stack wa-email" onSubmit={event => submit(event, submitPasswordLogin)}>
            <label>{copy.email} <span className="wa-required">*</span>
              <input type="email" dir="ltr" autoComplete="email" maxLength={254} value={email}
                onChange={event => setEmail(event.target.value)} placeholder="player@example.com" required />
            </label>
            <label>{copy.password} <span className="wa-required">*</span>
              <span className="wa-password-wrap">
                <input
                  type={showPassword ? 'text' : 'password'}
                  dir="ltr"
                  autoComplete="current-password"
                  maxLength={PASSWORD_LEGACY_MAX_LENGTH}
                  value={password}
                  onChange={event => setPassword(event.target.value)}
                  placeholder={copy.passwordPlaceholder}
                  required
                />
                <button
                  type="button"
                  className="wa-password-toggle"
                  aria-label={showPassword ? copy.hidePassword : copy.showPassword}
                  onClick={() => setShowPassword(value => !value)}
                  disabled={busy}
                >
                  {showPassword ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
                </button>
              </span>
            </label>
            <div className="wa-forgot-row">
              <button
                type="button"
                className="wa-link"
                disabled={busy}
                onClick={() => { setNotice(null); move('reset'); }}
              >
                {copy.forgotPassword}
              </button>
            </div>
            <button className="wa-primary" disabled={busy || !email.trim() || !password}>{busy ? copy.waiting : copy.login}</button>
          </form>
        )}
        <div className="wa-or">{copy.or}</div>
        <GoogleEntry language={language} unavailable={copy.googleUnavailable} busy={busy}
          onCredential={(credential, nonce) => void perform(async () => {
            await continueWith(await businessApi.confirmGoogleAuth(credential, nonce, deviceId || undefined));
          })} />
        <p className="wa-switch">{register ? copy.existing : copy.newHere}{' '}
          <button type="button" className="wa-link" disabled={busy} onClick={() => start(!register)}>
            {register ? copy.login : copy.register}
          </button>
        </p>
      </>}
      {screen === 'reset' && <>
        <h1 className="wa-title-sm">{copy.resetTitle}</h1>
        <p className="wa-muted">{copy.resetSubtitle}</p>
        <form className="wa-stack wa-email" onSubmit={event => submit(event, () => sendResetCode(email))}>
          <label>{copy.email} <span className="wa-required">*</span>
            <input type="email" dir="ltr" autoComplete="email" maxLength={254} value={email}
              onChange={event => setEmail(event.target.value)} placeholder="player@example.com" required />
          </label>
          <button className="wa-primary" disabled={busy || !email.trim()}>{busy ? copy.waiting : copy.sendResetCode}</button>
        </form>
      </>}
      {screen === 'reset-verify' && <>
        <h1 className="wa-title-sm">{copy.resetVerifyTitle}</h1>
        <p className="wa-sent">{copy.resetSent} <b dir="ltr">{email}</b>{' '}
          <button type="button" className="wa-link" disabled={busy} onClick={back}>{copy.edit}</button>
        </p>
        <form className="wa-stack" onSubmit={event => submit(event, submitPasswordReset)}>
          <div className="wa-code-wrap" dir="ltr">
            <div className="wa-code-boxes" aria-hidden="true">
              {Array.from({ length: 6 }, (_, i) => <span key={i} data-active={i === Math.min(code.length, 5)}>{code[i]}</span>)}
            </div>
            <input aria-label={copy.code} inputMode="numeric" autoComplete="one-time-code" value={code} maxLength={6}
              autoFocus onChange={event => setCode(normalizeDigits(event.target.value))} />
          </div>
          <label>{copy.newPassword} <span className="wa-required">*</span>
            <span className="wa-password-wrap">
              <input
                type={showResetNew ? 'text' : 'password'}
                dir="ltr"
                autoComplete="new-password"
                maxLength={PASSWORD_LEGACY_MAX_LENGTH}
                value={resetNewPassword}
                onChange={event => setResetNewPassword(event.target.value)}
                placeholder={copy.newPasswordPlaceholder}
                required
              />
              <button
                type="button"
                className="wa-password-toggle"
                aria-label={showResetNew ? copy.hidePassword : copy.showPassword}
                onClick={() => setShowResetNew(value => !value)}
                disabled={busy}
              >
                {showResetNew ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
              </button>
            </span>
            <span className="wa-hint">{copy.passwordRule}</span>
          </label>
          <label>{copy.confirmNewPassword} <span className="wa-required">*</span>
            <span className="wa-password-wrap">
              <input
                type={showResetConfirm ? 'text' : 'password'}
                dir="ltr"
                autoComplete="new-password"
                maxLength={PASSWORD_LEGACY_MAX_LENGTH}
                value={resetConfirmPassword}
                onChange={event => setResetConfirmPassword(event.target.value)}
                placeholder={copy.confirmNewPasswordPlaceholder}
                required
              />
              <button
                type="button"
                className="wa-password-toggle"
                aria-label={showResetConfirm ? copy.hidePassword : copy.showPassword}
                onClick={() => setShowResetConfirm(value => !value)}
                disabled={busy}
              >
                {showResetConfirm ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
              </button>
            </span>
          </label>
          <button
            className="wa-primary"
            disabled={busy || code.length !== 6 || !resetNewPassword || !resetConfirmPassword}
          >
            {busy ? copy.waiting : copy.resetSubmit}
          </button>
        </form>
        <p className="wa-switch">{copy.noCode}{' '}
          <button className="wa-link" type="button" disabled={busy || resetResendSeconds > 0} onClick={() => void perform(() => sendResetCode(email))}>
            {copy.resend}{resetResendSeconds > 0 && <span dir="ltr"> {String(Math.floor(resetResendSeconds / 60)).padStart(2, '0')}:{String(resetResendSeconds % 60).padStart(2, '0')}</span>}
          </button>
        </p>
      </>}
      {screen === 'code' && <>
        <h1 className="wa-title-sm">{copy.verifyTitle}</h1>
        <p className="wa-sent">{pending?.kind === 'confirm-google' ? copy.googleConfirm : copy.sent} <b dir="ltr">{email}</b>{' '}
          {pending?.kind !== 'confirm-google' && <button type="button" className="wa-link" disabled={busy} onClick={back}>{copy.edit}</button>}
        </p>
        <form className="wa-stack" onSubmit={event => submit(event, async () => {
          await continueWith(await businessApi.confirmWelcomeEmail(email, code, deviceId || undefined,
            pending?.kind === 'confirm-google' ? pending.ticket : undefined));
        })}>
          <div className="wa-code-wrap" dir="ltr">
            <div className="wa-code-boxes" aria-hidden="true">
              {Array.from({ length: 6 }, (_, i) => <span key={i} data-active={i === Math.min(code.length, 5)}>{code[i]}</span>)}
            </div>
            <input aria-label={copy.code} inputMode="numeric" autoComplete="one-time-code" value={code} maxLength={6}
              autoFocus onChange={event => setCode(normalizeDigits(event.target.value))} />
          </div>
          <button className="wa-primary" disabled={busy || code.length !== 6}>{busy ? copy.waiting : copy.verify}</button>
        </form>
        <p className="wa-switch">{copy.noCode}{' '}
          <button className="wa-link" type="button" disabled={busy || resendSeconds > 0} onClick={() => void perform(() => sendCode(email))}>
            {copy.resend}{resendSeconds > 0 && <span dir="ltr"> {String(Math.floor(resendSeconds / 60)).padStart(2, '0')}:{String(resendSeconds % 60).padStart(2, '0')}</span>}
          </button>
        </p>
      </>}
      {screen === 'profile' && <>
        <h1 className="wa-title-sm wa-title-profile">{copy.profile}</h1>
        <form className="wa-stack" onSubmit={event => {
          event.preventDefault();
          setError(null);
          genderDialog.current?.showModal();
        }} inert={dateOpen}>
          <div className="wa-avatar">
            <button type="button" className="wa-avatar-disc" aria-label={copy.chooseOrChangePhoto}
              onClick={() => photoInput.current?.click()} disabled={busy}>
              <img src={photoUrl || DEFAULT_REGISTRATION_AVATAR} alt="" />
              <span className="wa-avatar-add"><Plus aria-hidden="true" /></span>
            </button>
            <input type="file" hidden ref={photoInput} aria-label={copy.photo} accept={acceptedPhotos}
              disabled={busy} onChange={event => {
                choosePhoto(event.currentTarget.files?.[0]);
                event.currentTarget.value = '';
              }} />
            {photo && <button className="wa-link" type="button" disabled={busy}
              onClick={() => { setPhoto(null); setError(null); }}>{copy.removePhoto}</button>}
          </div>
          <label>{copy.nickname}
            <input className="laeeb-nickname" value={username} onChange={event => setUsername(event.target.value)} autoComplete="nickname"
              maxLength={128} dir="auto" placeholder={copy.nicknameHint} aria-describedby={nicknameBlocked ? 'wa-nickname-rule wa-nickname-error' : 'wa-nickname-rule'}
              aria-invalid={nicknameBlocked || (username.length > 0 && !isValidNickname(username))} required />
            {nicknameBlocked && <span id="wa-nickname-error" className="wa-error wa-field-error" role="alert">{wordlistMessage(language, 'username')}</span>}
            <span id="wa-nickname-rule" className="wa-hint">{copy.nicknameRule}</span>
          </label>
            <label>{copy.gender} <span className="wa-required">*</span>
              <span className="wa-select-wrap">
                <select value={gender} onChange={event => setGender(event.target.value as typeof gender)} required>
                  <option value="" disabled>{copy.select}</option><option value="M">{copy.male}</option>
                  <option value="F">{copy.female}</option>
                </select><ChevronDown aria-hidden="true" />
              </span>
            </label>
            <label>{copy.region} <span className="wa-required">*</span>
              <span className="wa-select-wrap">
                <select value={country} onChange={event => setCountry(event.target.value)} autoComplete="country" required>
                  <option value="">{copy.select}</option>
                  {countries.map(item => <option value={item} key={item}>{countryNames.of(item)}</option>)}
                  <option value="ZZ">{copy.otherRegion}</option>
                </select><ChevronDown aria-hidden="true" />
              </span>
            </label>
          <div>
            <div id="wa-birth-label" className="wa-field-label">{copy.birth} <span className="wa-required">*</span></div>
            <button className="wa-date-trigger" type="button" ref={dateTrigger} aria-labelledby="wa-birth-label wa-birth-value"
              aria-haspopup="dialog" data-filled={Boolean(displayDate)} onClick={() => setDateOpen(true)} disabled={busy}>
              <span id="wa-birth-value">{displayDate || copy.pickDate}</span><ChevronDown aria-hidden="true" />
            </button>
            <p className="wa-muted wa-adult">{copy.adult}</p>
          </div>
          <button className="wa-primary" disabled={busy || !isValidNickname(username) || !gender || !country || !birthDate}>
            {busy ? copy.waiting : copy.finish}
          </button>
        </form>
        <dialog ref={genderDialog} className="wa-gender-dialog" aria-labelledby="wa-gender-confirm">
          <h2 id="wa-gender-confirm">{copy.confirmGender}</h2>
          <p className="wa-gender-value">{gender === 'M' ? copy.male : copy.female}</p>
          <p className="wa-muted">{copy.confirmGenderNote}</p>
          <div className="wa-stack wa-confirm-actions">
            <button className="wa-primary" type="button" onClick={() => {
              genderDialog.current?.close();
              void perform(finish);
            }}>{copy.confirmProfile}</button>
            <button className="wa-secondary" type="button" autoFocus
              onClick={() => genderDialog.current?.close()}>{copy.editProfile}</button>
          </div>
        </dialog>
        {dateOpen && <BirthDatePicker copy={copy} language={language} value={birthDate} onClose={dateClose}
          onConfirm={value => { setBirthDate(value); dateClose(); }} />}
        {photoToCrop && <AvatarCropDialog file={photoToCrop} copy={copy}
          onCancel={() => setPhotoToCrop(null)}
          onApply={cropped => { setPhoto(cropped); setPhotoToCrop(null); }} />}
      </>}
      {errorMessage && <p className="wa-error" role="alert">{errorMessage}</p>}
    </>}
    <LegalLinks />
    </div>
  </main>;
}
