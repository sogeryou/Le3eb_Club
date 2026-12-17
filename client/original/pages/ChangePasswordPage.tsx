import React, { useEffect, useRef, useState, type FormEvent } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { SheetAction } from '../../components/ui/BottomSheet';
import { motion } from 'motion/react';
import { isStrongPassword, PASSWORD_LEGACY_MAX_LENGTH } from '@shared/passwordPolicy';
import { ApiResponseError } from '@shared/apiClient';
import { useApp } from '../../app/AppContext';
import { businessApi } from '../../services/businessApi';
import { formatRetryWait, getPasswordCopy } from '../../components/auth/passwordCopy';
import { useActiveSessionGuard } from '../useActiveSessionGuard';
import { SettingsSubPage } from '../presentationPrimitives';
import { usePresentation } from '../presentationModel';

export function ChangePasswordPage() {
  const { locale, authToken, authUser, applySessionUpdate, handleLogout, notify } = useApp();
  const { handleBack, passwordForm, setPasswordForm } = usePresentation();
  const captureSession = useActiveSessionGuard();
  const copy = getPasswordCopy(locale);
  const hasPassword = Boolean(authUser?.hasPassword);

  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const inFlight = useRef(false);

  useEffect(() => {
    setPasswordForm({ current: '', new: '', confirm: '' });
    setError(null);
    setSuccess(null);
    // Reset form on mount or account switch.
  }, [authUser?.id, setPasswordForm]);

  const mapError = (reason: unknown): string => {
    const code = reason instanceof Error ? reason.message : '';
    const details = reason instanceof ApiResponseError ? reason.details : undefined;
    switch (code) {
      case 'AUTH_CURRENT_PASSWORD_INVALID':
        return copy.errCurrentInvalid;
      case 'AUTH_PASSWORD_WEAK':
        return copy.errWeak;
      case 'AUTH_PASSWORD_MISMATCH':
        return copy.errMismatch;
      case 'AUTH_PASSWORD_UNCHANGED':
        return copy.errUnchanged;
      case 'AUTH_PASSWORD_ALREADY_SET':
        return copy.errAlreadySet;
      case 'AUTH_PASSWORD_NOT_SET':
        return copy.errNotSet;
      case 'AUTH_LOGIN_RATE_LIMITED':
        return formatRetryWait(copy, details?.retryAfterSec);
      case 'AUTH_ACCOUNT_UNAVAILABLE':
        return copy.errUnavailable;
      case 'AUTH_UNAUTHORIZED':
        return copy.errUnauthorized;
      default:
        return copy.errFailed;
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (inFlight.current || !authToken) return;
    setError(null);
    setSuccess(null);

    if (hasPassword && !passwordForm.current) {
      setError(copy.errCurrentRequired);
      return;
    }
    if (!isStrongPassword(passwordForm.new)) {
      setError(copy.errWeak);
      return;
    }
    if (passwordForm.new !== passwordForm.confirm) {
      setError(copy.errMismatch);
      return;
    }
    if (hasPassword && passwordForm.new === passwordForm.current) {
      setError(copy.errUnchanged);
      return;
    }

    inFlight.current = true;
    setSubmitting(true);
    const stillCurrent = captureSession();
    try {
      const result = hasPassword
        ? await businessApi.changePassword(authToken, passwordForm.current, passwordForm.new, passwordForm.confirm)
        : await businessApi.setPassword(authToken, passwordForm.new, passwordForm.confirm);
      if (!stillCurrent()) return;
      applySessionUpdate(result.session);
      setPasswordForm({ current: '', new: '', confirm: '' });
      setShowCurrent(false);
      setShowNew(false);
      setShowConfirm(false);
      const doneMessage = hasPassword ? copy.changeSuccess : copy.setSuccess;
      setSuccess(doneMessage);
      notify(doneMessage);
    } catch (reason) {
      if (!stillCurrent()) return;
      const code = reason instanceof Error ? reason.message : '';
      setError(mapError(reason));
      if (code === 'AUTH_UNAUTHORIZED') {
        void handleLogout();
      }
    } finally {
      inFlight.current = false;
      if (stillCurrent()) setSubmitting(false);
    }
  };

  const title = hasPassword ? copy.changeTitle : copy.setTitle;
  const actionLabel = submitting ? copy.saving : hasPassword ? copy.changeAction : copy.setAction;

  // One field (prototype `pwf`): a grey caption, a borderless 50px input and an eye key at its end.
  const field = (key: 'current' | 'new' | 'confirm', label: string, placeholder: string, shown: boolean, toggle: () => void) => (
    <div>
      <label htmlFor={`pw-${key}`} className="block pb-1.5 text-[13px] font-semibold text-ink-2">{label}</label>
      <div className="relative">
        <input
          id={`pw-${key}`}
          type={shown ? 'text' : 'password'}
          dir={passwordForm[key] ? 'ltr' : (locale === 'ar' ? 'rtl' : 'ltr')}
          autoComplete={key === 'current' ? 'current-password' : 'new-password'}
          maxLength={key === 'current' ? undefined : PASSWORD_LEGACY_MAX_LENGTH}
          value={passwordForm[key]}
          disabled={submitting}
          aria-describedby={key === 'new' ? 'pw-rule-hint' : undefined}
          onChange={(e) => {
            setError(null);
            setPasswordForm(prev => ({ ...prev, [key]: e.target.value }));
          }}
          placeholder={placeholder}
          className="h-[50px] w-full rounded-xl border-[1.5px] border-transparent bg-surface-1 pe-12 ps-3.5 text-base text-ink outline-none transition-colors placeholder:text-ink-3 focus:border-brand focus:bg-canvas"
        />
        <button
          type="button"
          aria-label={shown ? copy.hidePassword : copy.showPassword}
          onClick={toggle}
          disabled={submitting}
          className="absolute end-0.5 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full text-ink-2"
        >
          {shown ? <EyeOff className="size-5" aria-hidden="true" /> : <Eye className="size-5" aria-hidden="true" />}
        </button>
      </div>
    </div>
  );

  return (
    <motion.div key="settings_change_password" dir={locale === 'ar' ? 'rtl' : 'ltr'} lang={locale}>
      <SettingsSubPage title={title} onBack={handleBack} flush>
        <form onSubmit={handleSubmit} className="mx-auto max-w-md space-y-3.5 px-4 pt-1" noValidate>
          {hasPassword && field('current', copy.currentLabel, copy.currentPlaceholder, showCurrent, () => setShowCurrent(v => !v))}
          <div>
            {field('new', copy.newLabel, copy.newPlaceholder, showNew, () => setShowNew(v => !v))}
            <p id="pw-rule-hint" className="pt-1.5 text-[12.5px] text-ink-3">{copy.ruleHint}</p>
          </div>
          {field('confirm', copy.confirmLabel, copy.confirmPlaceholder, showConfirm, () => setShowConfirm(v => !v))}
          {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
          {success && <p role="status" className="text-sm text-emerald-300">{success}</p>}
          <div className="pt-2.5">
            <SheetAction type="submit" disabled={submitting || !authToken}>{actionLabel}</SheetAction>
          </div>
        </form>
      </SettingsSubPage>
    </motion.div>
  );
}
