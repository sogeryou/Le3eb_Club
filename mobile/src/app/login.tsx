// Must stay first: shared/registration needs Intl.Segmenter while it loads.
import '../lib/intl-segmenter';
import React, { useEffect, useState } from 'react';
import { BackHandler, KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import * as Apple from 'expo-apple-authentication';
import { getLocales } from 'expo-localization';
import { Host, Switch } from '@expo/ui';
import { Action, Avatar, Copy, Icon, IconButton, Input, Languages, Row, fontFor, styles, colors } from '../components/ui';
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
  const [view, setView] = useState<'welcome' | 'login' | 'register'>('welcome');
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
  const profile = pending?.kind === 'profile';
  const codeStep = sent && !profile && !deletion;
  // One step back: from the code to the email, from the email to the welcome page, and from there out of sign-in.
  const stepBack = () => {
    if (busy) return true;
    setError(undefined);
    if (deletion) { setDeletion(false); setDeletionExecuteAfter(undefined); setCancelled(false); return true; }
    if (profile || pending) { setPending(undefined); setCode(''); setSent(false); return true; }
    if (codeStep) { setSent(false); setCode(''); return true; }
    if (view !== 'welcome') { setView('welcome'); return true; }
    return false;
  };
  const leave = () => { if (!stepBack()) { if (router.canGoBack()) router.back(); else router.replace('/'); } };
  useEffect(() => { const subscription = BackHandler.addEventListener('hardwareBackPress', stepBack); return () => subscription.remove(); });
  const sendCode = () => { void run(async () => {
    await api.request('/api/auth/email-code/send', { method: 'POST', public: true, body: { email: email.trim(), purpose: 'login' } }); setSent(true); setCooldown(60);
  }); };
  const provider = (name: 'google' | 'apple') => { void run(async () => { const result = await providerLogin(name); if (result) await accept(result); }); };
  const label = (text: string) => <Copy style={{ fontSize: 13, fontWeight: '600', color: colors.muted }}>{text}</Copy>;
  const field = (value: string, setter: (value: string) => void, key: MobileMessageKey, title: string, hint: string, numeric = false) => <View style={{ gap: 6 }}>{label(title)}
    <Input testID={key} accessibilityLabel={title} placeholder={hint} value={value} onChangeText={setter} autoCapitalize="none" autoCorrect={false} keyboardType={numeric ? 'number-pad' : 'default'} /></View>;
  const heading = (text: string, small = false) => <Copy accessibilityRole="header" style={small ? { fontSize: 26, fontWeight: '800', letterSpacing: -0.5, lineHeight: 36, marginTop: 4, marginBottom: 6 } : { fontSize: 28, fontWeight: '800', letterSpacing: -0.56, lineHeight: 39, marginTop: 8, marginBottom: 10 }}>{text}</Copy>;
  const brand = (icon: number, size: number) => <View style={{ flexDirection: 'row', alignItems: 'center', gap: icon > 20 ? 9 : 6, direction: 'ltr' }}><Icon name="gamepad" size={icon} /><Copy style={{ fontSize: size, fontWeight: icon > 20 ? '800' : '700' }}>Le3eb</Copy></View>;
  const legal = <Row style={{ justifyContent: 'center', gap: 16 }}>
    {([['login-privacy', 'v4.privacy', '/privacy'], ['login-terms', 'v4.terms', '/terms']] as const).map(([testID, key, path]) => <Pressable key={testID} accessibilityRole="link" accessibilityLabel={t(key)} testID={testID} onPress={() => { void run(() => openWebPath(path)); }} style={{ minHeight: 44, justifyContent: 'center' }}>
      <Copy style={{ fontSize: 13, color: colors.muted, textDecorationLine: 'underline' }}>{t(key)}</Copy></Pressable>)}</Row>;
  const failure = error && <Copy accessibilityRole="alert" style={{ marginTop: 12, fontSize: 14, color: '#FFB6CD' }}>{t(error)}</Copy>;

  if (view === 'welcome' && !pending && !deletion) return <SafeAreaView edges={['top', 'bottom']} style={styles.page}>
    <ScrollView testID="login-screen" contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 24, paddingTop: 6, paddingBottom: 14 }}>
      <Row style={{ minHeight: 44, justifyContent: 'space-between' }}>{brand(22, 20)}<IconButton name="x" label={t('mobile.back')} testID="header-back" color={colors.muted} onPress={leave} style={{ marginEnd: -10 }} /></Row>
      <View style={{ alignItems: 'flex-end' }}><Languages /></View>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 24 }}>
        <Icon name="gamepad-thin" size={96} color={colors.faint} style={{ marginBottom: 38 }} />
        <Copy accessibilityRole="header" style={{ fontSize: 28, fontWeight: '800', letterSpacing: -0.56, lineHeight: 39, marginBottom: 14, textAlign: 'center' }}>{t('v4.welcome')}</Copy>
        <Copy style={{ color: colors.muted, textAlign: 'center' }}>{t('v4.tagline')}</Copy>
      </View>
      <View style={{ gap: 10 }}><Action testID="welcome-login" label={t('v4.logIn')} onPress={() => { setError(undefined); setView('login'); }} />
        <Action testID="welcome-register" secondary label={t('v4.register')} onPress={() => { setError(undefined); setView('register'); }} /></View>
      {failure}{legal}
    </ScrollView></SafeAreaView>;

  return <SafeAreaView edges={['top', 'bottom']} style={styles.page}><KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}><ScrollView testID="login-screen" contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 16, paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
    <Row style={{ height: 52, justifyContent: 'space-between', marginHorizontal: -12 }}><IconButton name="arrow-left" flip label={t('mobile.back')} testID="header-back" onPress={leave} /><View style={{ paddingEnd: 12 }}>{brand(20, 15)}</View></Row>
    {deletion ? <View testID="login-deletion" style={{ gap: 18, paddingTop: 12 }}>
      <Copy testID={cancelled ? 'login-deletion-cancelled' : undefined} accessibilityRole="alert">{cancelled ? accountDeletionCopy(locale).cancelled : t('mobile.deletion')}</Copy>
      {!cancelled && deletionExecuteAfter !== undefined && <Copy style={styles.muted}>{t('mobile.deletionDeadline')}: {inlineTime(deletionExecuteAfter)}</Copy>}
      {!cancelled && cancelToken && <Action testID="login-deletion-cancel" label={accountDeletionCopy(locale).cancel} disabled={busy} onPress={() => { void run(async () => {
        await api.request('/api/account/deletion/cancel', { method: 'POST', body: {}, public: true, proof: cancelToken });
        setCancelled(true); setCancelToken(null);
      }); }} />}
      <Action testID="login-deletion-back" label={t(cancelled ? 'mobile.login' : 'mobile.cancel')} secondary onPress={() => { setDeletion(false); setDeletionExecuteAfter(undefined); setCancelled(false); setError(undefined); }} />
    </View> : profile ? <View style={{ gap: 14 }}>
      {heading(t('v4.completeProfile'), true)}
      <View style={{ alignItems: 'center' }}><Avatar size={96} /></View>
      <Copy style={{ fontSize: 12.5, color: colors.faint, textAlign: 'center' }}>{t('mobile.avatarDefault')}</Copy>
      {field(username, setUsername, 'auth.usernamePlaceholder', t('v4.nickname'), t('v4.nicknameHint'))}
      <View style={{ gap: 6 }}>{label(t('v4.gender'))}
        <Row style={{ gap: 10 }}><View style={{ flex: 1 }}><Action testID="profile-male" label={t('mobile.male')} secondary={gender !== 'M'} disabled={busy} onPress={() => { setGender('M'); setConfirmed(false); }} /></View><View style={{ flex: 1 }}><Action testID="profile-female" label={t('mobile.female')} secondary={gender !== 'F'} disabled={busy} onPress={() => { setGender('F'); setConfirmed(false); }} /></View></Row></View>
      <Row style={{ gap: 12 }}><Copy style={{ flex: 1, fontSize: 13, color: colors.muted }}>{t('mobile.genderConfirm')}</Copy><Host style={{ width: 60, height: 45 }}><Switch value={confirmed} onValueChange={setConfirmed} /></Host></Row>
      {field(country, value => setCountry(value.toUpperCase()), 'mobile.country', t('v4.country'), t('mobile.country'))}
      {field(birthDate, setBirthDate, 'mobile.birthDate', t('v4.birth'), t('mobile.birthDate'))}
      <Copy style={{ fontSize: 12.5, color: colors.faint }}>{t('v4.adult')}</Copy>
      <View style={{ marginTop: 6 }}><Action testID="profile-finish" label={busy ? t('v4.waiting') : t('v4.finish')} disabled={busy} onPress={() => { void run(async () => {
        if (!isValidNickname(username) || !RegistrationCountrySchema.safeParse(country).success || !isAdultBirthDate(birthDate) || !gender || !confirmed) { setError('mobile.profileInvalid'); return; }
        const session = await api.request<AuthSession>('/api/auth/welcome/complete', { method: 'POST', public: true, proof: pending.ticket, body: { username, country, birthDate, gender, genderConfirmed: true, useDefaultAvatar: true, regionSignals: regionSignals() } });
        await api.accept(session); router.replace('/');
      }); }} /></View>
      {failure}
    </View> : codeStep ? <View>
      {heading(t('v4.verifyTitle'), true)}
      <Row style={{ flexWrap: 'wrap', gap: 6 }}><Copy style={{ color: colors.muted }}>{t('v4.sentTo')}</Copy><Copy style={{ fontWeight: '700', writingDirection: 'ltr' }}>{email.trim()}</Copy>
        {!pending && <Pressable accessibilityRole="button" testID="login-edit-email" onPress={() => { setSent(false); setCode(''); setError(undefined); }} style={{ minHeight: 44, justifyContent: 'center' }}><Copy style={{ fontWeight: '600', color: colors.accent }}>{t('v4.edit')}</Copy></Pressable>}</Row>
      <View style={{ marginTop: 22, marginBottom: 8 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 8, direction: 'ltr' }}>{[0, 1, 2, 3, 4, 5].map(index => <View key={index} style={{ flex: 1, maxWidth: 46, height: 56, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card, borderWidth: 1.5, borderColor: index === Math.min(code.length, 5) ? colors.brand : 'transparent' }}>
          <Copy style={{ fontSize: 24, fontWeight: '700' }}>{code[index] ?? ''}</Copy></View>)}</View>
        <TextInput testID="auth.emailCodePlaceholder" accessibilityLabel={t('auth.emailCodePlaceholder')} value={code} onChangeText={value => setCode(value.replace(/\D/g, '').slice(0, 6))} autoFocus keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code" maxLength={6} caretHidden
          style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, opacity: 0.02, color: 'transparent' }} />
      </View>
      {failure}
      <View style={{ marginTop: 20 }}><Action testID="login-verify" label={busy ? t('v4.waiting') : t('v4.verify')} disabled={busy || !/^\d{6}$/.test(code)} onPress={() => { void run(async () => {
        const result = await api.request<WelcomeResult>('/api/auth/welcome/email', { method: 'POST', public: true, body: { email: email.trim(), code, regionSignals: regionSignals(),
          ...(pending?.kind === 'confirm-google' ? { googleTicket: pending.ticket } : pending?.kind === 'confirm-apple' ? { appleTicket: pending.ticket } : {}) } });
        await accept(result);
      }); }} /></View>
      <Row style={{ justifyContent: 'center', gap: 6, marginTop: 13 }}><Copy style={{ fontSize: 13, color: colors.muted }}>{t('v4.noCode')}</Copy>
        <Pressable accessibilityRole="button" testID="login-resend" disabled={busy || cooldown > 0} onPress={sendCode} style={{ minHeight: 44, justifyContent: 'center' }}><Copy style={{ fontSize: 13, fontWeight: '600', color: cooldown > 0 ? colors.faint : colors.accent }}>{t('v4.resend')}{cooldown ? ' 00:' + String(cooldown).padStart(2, '0') : ''}</Copy></Pressable></Row>
    </View> : <View>
      {heading(t(view === 'register' ? 'v4.register' : 'v4.logIn'))}
      {pending && <Copy style={{ marginBottom: 14, color: colors.muted }}>{t('mobile.link')}</Copy>}
      <View style={{ gap: 6 }}>{label(t('v4.email'))}
        <TextInput testID="login-email" accessibilityLabel={t('v4.email')} value={email} editable={!pending && !busy} onChangeText={setEmail} placeholder="player@example.com" placeholderTextColor={colors.faint} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" textContentType="emailAddress"
          style={[styles.input, { textAlign: rtl ? 'right' : 'left', writingDirection: 'ltr' }, fontFor(locale)]} /></View>
      {failure}
      <View style={{ marginTop: 20 }}><Action testID="login-send" label={busy ? t('v4.waiting') : t('v4.send') + (cooldown ? ' (' + cooldown + ')' : '')} disabled={busy || cooldown > 0 || !email.trim()} onPress={sendCode} /></View>
      {pending ? <View style={{ marginTop: 10 }}><Action label={t('mobile.cancel')} secondary disabled={busy} onPress={() => { setPending(undefined); setCode(''); setError(undefined); setSent(false); }} /></View> : <>
        <Row style={{ gap: 10, marginVertical: 18 }}><View style={[styles.divider, { flex: 1 }]} /><Copy style={{ fontSize: 13, color: colors.faint }}>{t('v4.or')}</Copy><View style={[styles.divider, { flex: 1 }]} /></Row>
        <View style={{ gap: 10 }}>
          <Pressable accessibilityRole="button" accessibilityLabel={t('mobile.google')} testID="login-google" disabled={busy} onPress={() => provider('google')} style={({ pressed }) => ({ minHeight: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: '#131314', borderWidth: 1, borderColor: '#8E918F', opacity: busy ? 0.35 : pressed ? 0.7 : 1 })}><Copy style={{ fontSize: 14, fontWeight: '500', color: '#E3E3E3' }}>{t('mobile.google')}</Copy></Pressable>
          {Platform.OS === 'ios' && appleAvailable ? <Apple.AppleAuthenticationButton buttonType={Apple.AppleAuthenticationButtonType.SIGN_IN} buttonStyle={Apple.AppleAuthenticationButtonStyle.WHITE} cornerRadius={22} style={{ width: '100%', height: 44 }} onPress={() => provider('apple')} />
            : <Pressable accessibilityRole="button" accessibilityLabel={t('mobile.apple')} testID="login-apple" disabled={busy} onPress={() => provider('apple')} style={({ pressed }) => ({ minHeight: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: '#131314', borderWidth: 1, borderColor: '#8E918F', opacity: busy ? 0.35 : pressed ? 0.7 : 1 })}><Copy style={{ fontSize: 14, fontWeight: '500', color: '#E3E3E3' }}>{t('mobile.apple')}</Copy></Pressable>}
        </View>
        <Row style={{ justifyContent: 'center', gap: 6, marginTop: 16 }}><Copy style={{ fontSize: 13, color: colors.muted }}>{t(view === 'register' ? 'v4.existing' : 'v4.newHere')}</Copy>
          <Pressable accessibilityRole="button" testID="login-switch" onPress={() => { setError(undefined); setView(view === 'register' ? 'login' : 'register'); }} style={{ minHeight: 44, justifyContent: 'center' }}><Copy style={{ fontSize: 13, fontWeight: '600', color: colors.accent }}>{t(view === 'register' ? 'v4.logIn' : 'v4.register')}</Copy></Pressable></Row>
      </>}
    </View>}
    <View style={{ flex: 1 }} />{legal}
  </ScrollView></KeyboardAvoidingView></SafeAreaView>;
}
