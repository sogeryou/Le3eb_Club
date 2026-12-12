import React, { useEffect, useRef, useState, type FormEvent } from 'react';
import { Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { motion } from 'motion/react';
import { isStrongPassword } from '@shared/passwordPolicy';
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
  const intro = hasPassword ? copy.changeIntro : copy.setIntro;
  const actionLabel = submitting ? copy.saving : hasPassword ? copy.changeAction : copy.setAction;

  return (
    <motion.div key="settings_change_password" dir={locale === 'ar' ? 'rtl' : 'ltr'} lang={locale}>
      <SettingsSubPage title={title} onBack={handleBack}>
        <div className="mx-auto max-w-md space-y-5 pt-2">
          <div className="flex items-start gap-3 rounded-2xl border border-purple-400/20 bg-purple-500/10 p-4 text-sm text-purple-100">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-purple-300" aria-hidden="true" />
            <p className="leading-relaxed">{intro}</p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {hasPassword && (
              <div className="space-y-2">
                <label
                  htmlFor="pw-current"
                  className="block px-1 text-xs font-bold text-gray-300"
                >
                  {copy.currentLabel}
                </label>
                <div className="relative">
                  <Lock
                    className="pointer-events-none absolute start-4 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400"
                    aria-hidden="true"
                  />
                  <input
                    id="pw-current"
                    type={showCurrent ? 'text' : 'password'}
                    dir={passwordForm.current ? 'ltr' : (locale === 'ar' ? 'rtl' : 'ltr')}
                    autoComplete="current-password"
                    value={passwordForm.current}
                    disabled={submitting}
                    onChange={(e) => {
                      setError(null);
                      setPasswordForm(prev => ({ ...prev, current: e.target.value }));
                    }}
                    placeholder={copy.currentPlaceholder}
                    className="min-h-12 w-full rounded-2xl border border-white/10 bg-white/5 px-12 py-3.5 text-base font-medium text-white outline-none transition-all placeholder:text-gray-500 focus:border-purple-400/70"
                  />
                  <button
                    type="button"
                    aria-label={showCurrent ? copy.hidePassword : copy.showPassword}
                    onClick={() => setShowCurrent(v => !v)}
                    disabled={submitting}
                    className="absolute end-1.5 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-xl text-gray-400 hover:text-white"
                  >
                    {showCurrent ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                  </button>
                </div>
              </div>
            )}

            <div className="space-y-2">
              <label
                htmlFor="pw-new"
                className="block px-1 text-xs font-bold text-gray-300"
              >
                {copy.newLabel}
              </label>
              <div className="relative">
                <Lock
                  className="pointer-events-none absolute start-4 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400"
                  aria-hidden="true"
                />
                <input
                  id="pw-new"
                  type={showNew ? 'text' : 'password'}
                  dir={passwordForm.new ? 'ltr' : (locale === 'ar' ? 'rtl' : 'ltr')}
                  autoComplete="new-password"
                  maxLength={128}
                  value={passwordForm.new}
                  disabled={submitting}
                  aria-describedby="pw-rule-hint"
                  onChange={(e) => {
                    setError(null);
                    setPasswordForm(prev => ({ ...prev, new: e.target.value }));
                  }}
                  placeholder={copy.newPlaceholder}
                  className="min-h-12 w-full rounded-2xl border border-white/10 bg-white/5 px-12 py-3.5 text-base font-medium text-white outline-none transition-all placeholder:text-gray-500 focus:border-purple-400/70"
                />
                <button
                  type="button"
                  aria-label={showNew ? copy.hidePassword : copy.showPassword}
                  onClick={() => setShowNew(v => !v)}
                  disabled={submitting}
                  className="absolute end-1.5 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-xl text-gray-400 hover:text-white"
                >
                  {showNew ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                </button>
              </div>
              <p id="pw-rule-hint" className="px-1 text-xs text-gray-400">
                {copy.ruleHint}
              </p>
            </div>

            <div className="space-y-2">
              <label
                htmlFor="pw-confirm"
                className="block px-1 text-xs font-bold text-gray-300"
              >
                {copy.confirmLabel}
              </label>
              <div className="relative">
                <Lock
                  className="pointer-events-none absolute start-4 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400"
                  aria-hidden="true"
                />
                <input
                  id="pw-confirm"
                  type={showConfirm ? 'text' : 'password'}
                  dir={passwordForm.confirm ? 'ltr' : (locale === 'ar' ? 'rtl' : 'ltr')}
                  autoComplete="new-password"
                  maxLength={128}
                  value={passwordForm.confirm}
                  disabled={submitting}
                  onChange={(e) => {
                    setError(null);
                    setPasswordForm(prev => ({ ...prev, confirm: e.target.value }));
                  }}
                  placeholder={copy.confirmPlaceholder}
                  className="min-h-12 w-full rounded-2xl border border-white/10 bg-white/5 px-12 py-3.5 text-base font-medium text-white outline-none transition-all placeholder:text-gray-500 focus:border-purple-400/70"
                />
                <button
                  type="button"
                  aria-label={showConfirm ? copy.hidePassword : copy.showPassword}
                  onClick={() => setShowConfirm(v => !v)}
                  disabled={submitting}
                  className="absolute end-1.5 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-xl text-gray-400 hover:text-white"
                >
                  {showConfirm ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                </button>
              </div>
            </div>

            {error && (
              <p
                role="alert"
                className="rounded-xl border border-rose-400/30 bg-rose-500/15 px-4 py-3 text-sm text-rose-200"
              >
                {error}
              </p>
            )}
            {success && (
              <p
                role="status"
                className="rounded-xl border border-emerald-400/30 bg-emerald-500/15 px-4 py-3 text-sm text-emerald-200"
              >
                {success}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting || !authToken}
              className="mt-4 min-h-12 w-full rounded-2xl bg-purple-600 px-5 py-3.5 text-sm font-black text-white shadow-[0_0_32px_rgba(168,85,247,0.35)] transition-all hover:bg-purple-500 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {actionLabel}
            </button>
          </form>
        </div>
      </SettingsSubPage>
    </motion.div>
  );
}
