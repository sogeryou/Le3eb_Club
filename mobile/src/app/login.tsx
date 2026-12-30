// Must stay first: shared/registration needs Intl.Segmenter while it loads.
import '../lib/intl-segmenter';
import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import * as Apple from 'expo-apple-authentication';
import { getLocales } from 'expo-localization';
import { Host, Switch } from '@expo/ui';
import { Action, Copy, Header, Row, styles, colors } from '../components/ui';
import { useApp } from '../providers/app-provider';
import { api } from '../lib/runtime';
import { providerLogin } from '../lib/auth';
import { openWebPath } from '../lib/web-links';
import { inlineTime } from '../lib/locale';
import { deletionDeadline, loginDestination } from '../lib/login-result';
import { accountDeletionCopy } from '../../../shared/accountDeletionCopy';
import { buildMobileRegionSignals } from '../lib/region-signals';
import type { AuthSession, WelcomeResult } from '../../../shared/contracts';
import type { MobileMessageKey } from '../../../shared/mobileMessages';
import { RegistrationCountrySchema } from '../../../shared/regions';
import { isAdultBirthDate, isValidNickname } from '../../../shared/registration';

function errorKey(error: unknown): MobileMessageKey {
  const code = error instanceof Error ? error.message : '';
  if (/AUTH_(APPLE|GOOGLE)_UNAVAILABLE/.test(code)) return 'mobile.unavailable';
  if (/MOBILE_WEB_UNAVAILABLE/.test(code)) return 'mobile.webUnavailable';
  if (/EMAIL_CODE_INVALID/.test(code)) return 'mobile.codeInvalid';
  if (/PROOF_EXPIRED|SESSION_EXPIRED/.test(code)) return 'mobile.expired';
  if (/ACCOUNT_UNAVAILABLE|DEVICE_BANNED/.test(code)) return 'mobile.accountBlocked';
  if (/PROFILE|AVATAR_REQUIRED/.test(code)) return 'mobile.profileInvalid';
  if (/ALREADY_LINKED|ACCOUNT_CHANGED/.test(code)) return 'mobile.conflict';
  if (/COOLDOWN|RATE_LIMIT/.test(code)) return 'mobile.cooldown';
  if (/FIELDS|EMAIL_REQUIRED/.test(code)) return 'mobile.invalid';
  return 'mobile.error';
}
export default function Login() {
  const { locale, t, rtl } = useApp();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [pending, setPending] = useState<Extract<WelcomeResult, { ticket: string }>>();
  const [deletion, setDeletion] = useState(false);
  const [deletionExecuteAfter, setDeletionExecuteAfter] = useState<number>();
  const [cancelToken, setCancelToken] = useState<string | null>(null);
  const [cancelled, setCancelled] = useState(false);
  const [sent, setSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MobileMessageKey>();
  const [username, setUsername] = useState('');
  const [country, setCountry] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [gender, setGender] = useState<'M' | 'F'>();
  const [confirmed, setConfirmed] = useState(false);
  const [appleAvailable, setAppleAvailable] = useState(Platform.OS !== 'ios');
  useEffect(() => { if (Platform.OS === 'ios') void Apple.isAvailableAsync().then(setAppleAvailable); }, []);
  useEffect(() => { if (!cooldown) return; const timer = setTimeout(() => setCooldown(value => value - 1), 1000); return () => clearTimeout(timer); }, [cooldown]);
  const run = async (action: () => Promise<void>) => { if (busy) return; setBusy(true); setError(undefined); try { await action(); } catch (failure) { setError(errorKey(failure)); } finally { setBusy(false); } };
  const accept = async (result: WelcomeResult) => {
    const destination = loginDestination(result);
    if (destination === 'web') {
      setPending(undefined); setCode(''); setSent(false); setError(undefined);
      setDeletion(true); setDeletionExecuteAfter(deletionDeadline(result));
      setCancelToken(result.kind === 'deletion' ? result.cancellationToken : null); setCancelled(false);
      return;
    }
    if (destination === 'blocked') {
      setPending(undefined); setCode(''); setSent(false); setDeletion(false); setDeletionExecuteAfter(undefined);
      setError('mobile.accountBlocked');
      return;
    }
    if (result.kind === 'session') { await api.accept(result.session); router.replace('/'); return; }
    if (result.kind === 'deletion' || result.kind === 'deletion-request') return;
    setPending(result); setEmail(result.email); setCode('');
    if (result.kind !== 'profile') setSent(false);
  };
  const regionSignals = () => buildMobileRegionSignals(Platform.OS, getLocales()[0]?.languageTag);
  const field = (value: string, setter: (value: string) => void, key: MobileMessageKey, numeric = false) => <View style={{ gap: 7 }}><Copy style={styles.muted}>{t(key)}</Copy><TextInput testID={key} accessibilityLabel={t(key)} placeholder={t(key)} placeholderTextColor={colors.muted} value={value} onChangeText={setter} autoCapitalize="none" autoCorrect={false} keyboardType={numeric ? 'number-pad' : 'default'} style={[styles.input, { textAlign: rtl ? 'right' : 'left', writingDirection: rtl ? 'rtl' : 'ltr' }]} /></View>;
  const profile = pending?.kind === 'profile';
  return <SafeAreaView edges={['top', 'bottom']} style={styles.page}><Header back /><KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}><ScrollView testID="login-screen" contentContainerStyle={[styles.content, { gap: 18 }]} keyboardShouldPersistTaps="handled" contentInsetAdjustmentBehavior="automatic">
    <View style={{ paddingVertical: 20, gap: 12 }}><Copy style={{ color: colors.accent, fontSize: 12, letterSpacing: 2 }}>LE3EB CLUB</Copy><Copy style={styles.title}>{t(profile ? 'mobile.profileTitle' : 'auth.modalLogin')}</Copy><Copy style={styles.muted}>{t(profile ? 'mobile.profileHint' : 'auth.modalContinueHint')}</Copy></View>
    {deletion ? <View testID="login-deletion" style={{ gap: 18 }}>
      <Copy testID={cancelled ? 'login-deletion-cancelled' : undefined} accessibilityRole="alert">{cancelled ? accountDeletionCopy(locale).cancelled : t('mobile.deletion')}</Copy>
      {!cancelled && deletionExecuteAfter !== undefined && <Copy style={styles.muted}>{t('mobile.deletionDeadline')}: {inlineTime(deletionExecuteAfter)}</Copy>}
      {!cancelled && cancelToken && <Action testID="login-deletion-cancel" label={accountDeletionCopy(locale).cancel} disabled={busy} onPress={() => { void run(async () => {
        await api.request('/api/account/deletion/cancel', { method: 'POST', body: {}, public: true, proof: cancelToken });
        setCancelled(true); setCancelToken(null);
      }); }} />}
      <Action testID="login-deletion-back" label={t(cancelled ? 'mobile.login' : 'mobile.cancel')} secondary onPress={() => { setDeletion(false); setDeletionExecuteAfter(undefined); setCancelled(false); setError(undefined); }} />
    </View> : profile ? <>
      {field(username, setUsername, 'auth.usernamePlaceholder')}
      {field(country, value => setCountry(value.toUpperCase()), 'mobile.country')}
      {field(birthDate, setBirthDate, 'mobile.birthDate')}
      <Row style={{ gap: 12 }}><View style={{ flex: 1 }}><Action label={t('mobile.male')} secondary={gender !== 'M'} disabled={busy} onPress={() => { setGender('M'); setConfirmed(false); }} /></View><View style={{ flex: 1 }}><Action label={t('mobile.female')} secondary={gender !== 'F'} disabled={busy} onPress={() => { setGender('F'); setConfirmed(false); }} /></View></Row>
      <Copy>{t('mobile.genderConfirm')}</Copy><Host style={{ height: 45 }}><Switch value={confirmed} onValueChange={setConfirmed} /></Host>
      <Copy style={styles.muted}>{t('mobile.avatarDefault')}</Copy>
      <Action label={t('auth.createAccount')} disabled={busy} onPress={() => { void run(async () => {
        if (!isValidNickname(username) || !RegistrationCountrySchema.safeParse(country).success || !isAdultBirthDate(birthDate) || !gender || !confirmed) { setError('mobile.profileInvalid'); return; }
        const session = await api.request<AuthSession>('/api/auth/welcome/complete', { method: 'POST', public: true, proof: pending.ticket, body: { username, country, birthDate, gender, genderConfirmed: true, useDefaultAvatar: true, regionSignals: regionSignals() } });
        await api.accept(session); router.replace('/');
      }); }} />
    </> : <>
      {!pending && <><Action testID="login-google" label={t('mobile.google')} secondary disabled={busy} onPress={() => { void run(async () => { const result = await providerLogin('google'); if (result) await accept(result); }); }} />
        {Platform.OS === 'ios' && appleAvailable ? <Apple.AppleAuthenticationButton buttonType={Apple.AppleAuthenticationButtonType.SIGN_IN} buttonStyle={Apple.AppleAuthenticationButtonStyle.WHITE} cornerRadius={14} style={{ width: '100%', height: 50 }} onPress={() => { void run(async () => { const result = await providerLogin('apple'); if (result) await accept(result); }); }} /> : <Action testID="login-apple" label={t('mobile.apple')} secondary disabled={busy} onPress={() => { void run(async () => { const result = await providerLogin('apple'); if (result) await accept(result); }); }} />}
        <Copy style={[styles.muted, { textAlign: 'center', marginVertical: 6 }]}>{t('mobile.or')}</Copy></>}
      {pending && <Copy>{t('mobile.link')}</Copy>}
      <View style={{ gap: 7 }}><Copy style={styles.muted}>{t('auth.emailPlaceholder')}</Copy><TextInput testID="login-email" accessibilityLabel={t('auth.emailPlaceholder')} value={email} editable={!pending && !busy} onChangeText={setEmail} placeholder="you@example.com" placeholderTextColor={colors.muted} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" textContentType="emailAddress" style={[styles.input, { textAlign: rtl ? 'right' : 'left', writingDirection: 'ltr' }]} /></View>
      <Action testID="login-send" label={t('auth.sendCode') + (cooldown ? ' (' + cooldown + ')' : '')} secondary disabled={busy || cooldown > 0 || !email.trim()} onPress={() => { void run(async () => {
        await api.request('/api/auth/email-code/send', { method: 'POST', public: true, body: { email: email.trim(), purpose: 'login' } }); setSent(true); setCooldown(60);
      }); }} />
      {sent && <Copy style={{ color: colors.accent }}>{t('auth.codeSent')}</Copy>}
      {field(code, setCode, 'auth.emailCodePlaceholder', true)}
      <Action testID="login-verify" label={t('mobile.verify')} disabled={busy || !/^\d{6}$/.test(code)} onPress={() => { void run(async () => {
        const result = await api.request<WelcomeResult>('/api/auth/welcome/email', { method: 'POST', public: true, body: { email: email.trim(), code, regionSignals: regionSignals(),
          ...(pending?.kind === 'confirm-google' ? { googleTicket: pending.ticket } : pending?.kind === 'confirm-apple' ? { appleTicket: pending.ticket } : {}) } });
        await accept(result);
      }); }} />
    </>}
    {busy && <Copy>{t('mobile.loading')}</Copy>}
    {error && <Copy accessibilityRole="alert" style={{ color: '#FFB4B4' }}>{t(error)}</Copy>}
    {pending && <Action label={t('mobile.cancel')} secondary disabled={busy} onPress={() => { setPending(undefined); setCode(''); setError(undefined); setSent(false); }} />}
    <View style={{ gap: 8 }}><Action testID="login-privacy" label={t('mobile.privacy')} secondary onPress={() => { void run(() => openWebPath('/privacy')); }} />
      <Action testID="login-terms" label={t('mobile.terms')} secondary onPress={() => { void run(() => openWebPath('/terms')); }} /></View>
  </ScrollView></KeyboardAvoidingView></SafeAreaView>;
}
