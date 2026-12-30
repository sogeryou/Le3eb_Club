import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Action, Ask, Avatar, Confirm, Copy, Icon, Input, Line, ListRow, PageHeader, Row, SignInPrompt, Status, TextLink, styles, colors } from '../components/ui';
import { useApp } from '../providers/app-provider';
import { api } from '../lib/runtime';
import { useResource } from '../lib/use-resource';
import { formatNumber, inlineTime } from '../lib/locale';
import { pickImage } from '../lib/pick-image';
import { openWebPath } from '../lib/web-links';
import { signedUpload } from '../lib/uploads';
import { accountError, bioLimit, cleanCode, deletionBlocker, deletionReady, passwordProblem, profileChanges, profileForm, profileProblem,
  type DeletionPreview, type LoginMethods as Methods, type Profile, type ProfileForm } from '../lib/account';
import { accountDeletionCopy } from '../../../shared/accountDeletionCopy';
import { loginMethodsCopy, type LoginMethodPurpose } from '../../../shared/loginMethodsCopy';
import { PASSWORD_LEGACY_MAX_LENGTH, PASSWORD_MAX_LENGTH } from '../../../shared/passwordPolicy';
import type { AuthSession } from '../../../shared/contracts';
import type { MobileMessageKey } from '../../../shared/mobileMessages';
import type { MobileLocale } from '../lib/locale';

const label = [styles.muted, { fontSize: 13 }];
const errorCode = (failure: unknown) => failure instanceof Error ? failure.message : '';

function Screen({ title, testID, children }: { title: string; testID: string; children: React.ReactNode }) {
  const { user } = useApp();
  return <SafeAreaView edges={['top']} style={styles.page}><PageHeader title={title} />
    {!user ? <SignInPrompt /> : <ScrollView testID={testID} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">{children}</ScrollView>}
  </SafeAreaView>;
}

function Check({ checked, onChange, text, testID }: { checked: boolean; onChange: (value: boolean) => void; text: string; testID: string }) {
  return <Pressable testID={testID} accessibilityRole="checkbox" accessibilityState={{ checked }} accessibilityLabel={text} onPress={() => onChange(!checked)} style={{ minHeight: 44, justifyContent: 'center' }}>
    <Row style={{ gap: 12, alignItems: 'flex-start' }}>
      <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: checked ? colors.accent : colors.muted, backgroundColor: checked ? colors.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
        {checked && <Copy style={{ color: '#fff', fontSize: 14, lineHeight: 18 }}>✓</Copy>}</View>
      <Copy style={{ flex: 1 }}>{text}</Copy></Row></Pressable>;
}

/** Settings: the account pages a signed-in user can open. */
export function Settings() {
  const { t, locale, user } = useApp();
  const row = (text: string, testID: string, path: '/account/profile' | '/account/password' | '/account/methods' | '/reports' | { pathname: '/people'; params: { tab: 'blocked' } }) => <Pressable accessibilityRole="button" accessibilityLabel={text} testID={testID} onPress={() => router.push(path)} style={({ pressed }) => ({ minHeight: 52, justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
    <Row style={{ justifyContent: 'space-between' }}><Copy style={{ fontSize: 16 }}>{text}</Copy><Copy style={{ color: colors.muted, fontSize: 20 }}>{'›'}</Copy></Row></Pressable>;
  const [failed, setFailed] = useState(false);
  const [webError, setWebError] = useState<MobileMessageKey>();
  const openLegal = (path: '/privacy' | '/terms') => {
    setWebError(undefined);
    void openWebPath(path).catch(failure => setWebError(/MOBILE_WEB_UNAVAILABLE/.test(errorCode(failure)) ? 'mobile.webUnavailable' : 'mobile.error'));
  };
  const link = (text: string, testID: string, onPress: () => void) => <Pressable accessibilityRole="button" accessibilityLabel={text} testID={testID} onPress={onPress} style={({ pressed }) => ({ minHeight: 52, justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
    <Row style={{ justifyContent: 'space-between' }}><Copy style={{ fontSize: 16 }}>{text}</Copy><Copy style={{ color: colors.muted, fontSize: 20 }}>{'›'}</Copy></Row></Pressable>;
  return <Screen title={t('mobile.settings')} testID="settings-screen">
    <View>
      {row(t('mobile.editProfile'), 'settings-profile', '/account/profile')}<View style={styles.divider} />
      {row(t(user?.hasPassword ? 'mobile.changePassword' : 'mobile.setPassword'), 'settings-password', '/account/password')}
      {user?.role !== 'ADMIN' && <><View style={styles.divider} />{row(loginMethodsCopy(locale).title, 'settings-methods', '/account/methods')}</>}
      <View style={styles.divider} />{row(t('mobile.blockedUsers'), 'settings-blocked', { pathname: '/people', params: { tab: 'blocked' } })}
      <View style={styles.divider} />{row(t('mobile.myReports'), 'settings-reports', '/reports')}
    </View>
    <View>{link(t('mobile.language'), 'settings-language', () => router.push('/account/language'))}</View>
    <View>
      {link(t('mobile.privacy'), 'me-privacy', () => openLegal('/privacy'))}<View style={styles.divider} />
      {link(t('mobile.terms'), 'me-terms', () => openLegal('/terms'))}
      {webError && <Copy accessibilityRole="alert" style={{ color: colors.danger }}>{t(webError)}</Copy>}
    </View>
    {failed && <Copy accessibilityRole="alert" style={{ color: colors.danger }}>{t('mobile.error')}</Copy>}
    <Action testID="me-logout" label={t('mobile.logout')} secondary onPress={() => { setFailed(false); void api.logout().then(() => router.replace('/'), () => setFailed(true)); }} />
    {user?.role !== 'ADMIN' && <Action testID="settings-delete" danger secondary label={accountDeletionCopy(locale).title} onPress={() => router.push('/account/delete')} />}
  </Screen>;
}

/** The language list, as in the v4 design: three rows, a tick on the current one, and a confirmation before switching. */
export function LanguagePage() {
  const { t, locale, setLocale } = useApp();
  const [next, setNext] = useState<MobileLocale>();
  const [failed, setFailed] = useState(false);
  return <SafeAreaView edges={['top']} style={styles.page}><PageHeader title={t('mobile.language')} />
    <ScrollView testID="language-screen">
      {([['en', 'English'], ['ar', 'العربية'], ['tr', 'Türkçe']] as const).map(([value, text], index) => <ListRow key={value} first={index === 0} chevron={false} label={text} testID={'language-' + value}
        onPress={() => { if (value === locale) router.back(); else setNext(value); }} value={locale === value ? <Icon name="check" color={colors.accent} /> : undefined} />)}
      {failed && <Copy accessibilityRole="alert" style={{ padding: 16, color: colors.danger }}>{t('mobile.restart')}</Copy>}
    </ScrollView>
    <Confirm open={Boolean(next)} id="language" title={t('v4.changeLanguage')} text={t('v4.changeLanguageBody')} yes={t('v4.confirm')} no={t('mobile.cancel')}
      onNo={() => setNext(undefined)} onYes={() => { const value = next; setNext(undefined); if (value) void setLocale(value).catch(() => setFailed(true)); }} />
  </SafeAreaView>;
}

export function EditProfile() {
  const { t, user } = useApp();
  const { data, loading, error, retry, set } = useResource<Profile>('/api/profile/me', { auth: true, enabled: Boolean(user) });
  const [form, setForm] = useState<ProfileForm>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ key: MobileMessageKey; failed?: boolean }>();
  useEffect(() => { if (data && !form) setForm(profileForm(data)); }, [data, form]);
  const change = (patch: Partial<ProfileForm>) => { setNotice(undefined); setForm(current => current && { ...current, ...patch }); };
  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true); setNotice(undefined);
    try { await action(); setNotice({ key: 'mobile.saved' }); } catch (failure) { setNotice({ key: accountError(failure), failed: true }); } finally { setBusy(false); }
  };
  const save = () => {
    if (!data || !form) return;
    const changes = profileChanges(data, form);
    const problem = profileProblem(changes);
    if (problem) { setNotice({ key: problem, failed: true }); return; }
    if (!Object.keys(changes).length) { setNotice({ key: 'mobile.saved' }); return; }
    void run(async () => {
      const saved = await api.request<Profile>('/api/profile/me', { method: 'PATCH', body: changes });
      set(saved); setForm(profileForm(saved)); api.patchUser({ username: saved.username });
    });
  };
  const photo = async () => {
    const image = await pickImage().catch(() => null);
    if (!image) return;
    void run(async () => {
      const key = await signedUpload(api, 'avatar', image);
      const { avatarUrl } = await api.request<{ avatarUrl: string }>('/api/uploads/commit', { method: 'POST', body: { purpose: 'avatar', key } });
      if (data) set({ ...data, avatarUrl });
      api.patchUser({ avatarUrl });
    });
  };
  const field = (key: keyof ProfileForm, text: string, extra: object = {}) => <View style={{ gap: 7 }}><Copy style={label}>{text}</Copy>
    <Input testID={'profile-' + key} accessibilityLabel={text} value={form?.[key] ?? ''} onChangeText={value => change({ [key]: value })} autoCapitalize="none" autoCorrect={false} {...extra} /></View>;
  return <Screen title={t('mobile.editProfile')} testID="profile-edit-screen">
    {!data || !form ? <Status loading={loading} error={error} retry={retry} /> : <>
      <Row style={{ gap: 16 }}><Avatar uri={data.avatarUrl} size={72} /><TextLink testID="profile-photo" label={t('mobile.changeAvatar')} disabled={busy} onPress={() => { void photo(); }} /></Row>
      {field('username', t('auth.usernamePlaceholder'), { maxLength: 128 })}
      {field('bio', t('mobile.bio'), { maxLength: bioLimit, multiline: true, style: { minHeight: 90, textAlignVertical: 'top' } })}
      {field('country', t('mobile.country'), { maxLength: 2, autoCapitalize: 'characters' })}
      {field('birthDate', t('mobile.birthDate'), { maxLength: 10, keyboardType: 'numbers-and-punctuation' })}
      {notice && <Copy testID="profile-notice" accessibilityRole="alert" style={{ color: notice.failed ? colors.danger : colors.text }}>{t(notice.key)}</Copy>}
      <Action testID="profile-save" label={t('mobile.save')} disabled={busy} onPress={save} />
    </>}
  </Screen>;
}

export function Password() {
  const { t, user } = useApp();
  const has = Boolean(user?.hasPassword);
  const [input, setInput] = useState({ current: '', next: '', confirm: '' });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<MobileMessageKey>();
  const submit = async () => {
    const problem = passwordProblem(input, has);
    if (problem) { setError(problem); return; }
    if (busy) return;
    setBusy(true); setError(undefined);
    try {
      const body = has ? { currentPassword: input.current, newPassword: input.next, confirmPassword: input.confirm } : { newPassword: input.next, confirmPassword: input.confirm };
      const result = await api.request<{ session: AuthSession }>(has ? '/api/auth/password/change' : '/api/auth/password/set', { method: 'POST', body });
      await api.accept(result.session);
      api.patchUser({ hasPassword: true });
      setInput({ current: '', next: '', confirm: '' }); setDone(true);
    } catch (failure) { setError(accountError(failure)); } finally { setBusy(false); }
  };
  const field = (key: keyof typeof input, text: MobileMessageKey, max: number) => <View style={{ gap: 7 }}><Copy style={label}>{t(text)}</Copy>
    <Input testID={'password-' + key} accessibilityLabel={t(text)} value={input[key]} secureTextEntry autoCapitalize="none" autoCorrect={false} maxLength={max}
      onChangeText={value => { setError(undefined); setDone(false); setInput(current => ({ ...current, [key]: value })); }} /></View>;
  return <Screen title={t(has ? 'mobile.changePassword' : 'mobile.setPassword')} testID="password-screen">
    {has && field('current', 'mobile.currentPassword', PASSWORD_LEGACY_MAX_LENGTH)}
    {field('next', 'mobile.newPassword', PASSWORD_MAX_LENGTH)}
    {field('confirm', 'mobile.confirmPassword', PASSWORD_MAX_LENGTH)}
    <Copy style={styles.muted}>{t('mobile.passwordRule')}</Copy>
    {error && <Copy testID="password-error" accessibilityRole="alert" style={{ color: colors.danger }}>{t(error)}</Copy>}
    {done && <Copy testID="password-done" accessibilityRole="alert">{t('mobile.passwordSaved')}</Copy>}
    <Action testID="password-save" label={t('mobile.save')} disabled={busy || !input.next || !input.confirm || (has && !input.current)} onPress={() => { void submit(); }} />
  </Screen>;
}

function useCooldown() {
  const [left, setLeft] = useState(0);
  useEffect(() => { if (!left) return; const timer = setTimeout(() => setLeft(value => value - 1), 1000); return () => clearTimeout(timer); }, [left]);
  return [left, setLeft] as const;
}

/** Email login and Google: what is on, and the changes that need only an email code. */
export function LoginMethods() {
  const { t, locale, user } = useApp();
  const copy = loginMethodsCopy(locale);
  const { data, loading, error, retry, set } = useResource<Methods>('/api/auth/login-methods', { auth: true, enabled: Boolean(user) });
  const [step, setStep] = useState<Exclude<LoginMethodPurpose, 'link_google'>>();
  const [asking, setAsking] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; failed?: boolean }>();
  const [left, setLeft] = useCooldown();
  const fail = (failure: unknown) => {
    const reason = errorCode(failure);
    setNotice({ failed: true, text: reason === 'AUTH_EMAIL_CODE_INVALID' ? copy.codeInvalid : reason === 'AUTH_EMAIL_CODE_COOLDOWN' ? copy.cooldown
      : reason === 'AUTH_ACCOUNT_CHANGED' ? copy.changed : reason === 'AUTH_ACCOUNT_UNAVAILABLE' ? copy.unavailable : reason === 'AUTH_LAST_LOGIN_METHOD' ? copy.lastMethod : copy.failed });
    if (reason === 'AUTH_ACCOUNT_CHANGED') retry();
  };
  const send = async (purpose: Exclude<LoginMethodPurpose, 'link_google'>) => {
    if (!data || busy) return;
    setBusy(true); setNotice(undefined);
    try {
      const sent = await api.request<{ cooldownSec: number }>('/api/auth/email-code/send', { method: 'POST', body: { email: data.email, purpose, locale } });
      setStep(purpose); setCode(''); setAsking(false); setLeft(sent.cooldownSec);
    } catch (failure) { fail(failure); } finally { setBusy(false); }
  };
  const confirm = async () => {
    if (!data || !step || busy) return;
    setBusy(true); setNotice(undefined);
    try {
      const next = await api.request<Methods>(step === 'link_email' ? '/api/auth/login-methods/email' : '/api/auth/login-methods/google/unlink', { method: 'POST', body: { email: data.email, code } });
      if (step === 'unlink_google') { await api.logout(); router.replace('/login'); return; }
      set(next); setStep(undefined); setCode(''); setNotice({ text: copy.emailTurnedOn });
    } catch (failure) { fail(failure); } finally { setBusy(false); }
  };
  return <Screen title={copy.title} testID="methods-screen">
    {!data ? <Status loading={loading} error={error} retry={retry} /> : step ? <>
      <Copy style={styles.section}>{copy.stepTitle[step]}</Copy>
      <Copy style={styles.muted}>{copy.codeSent(data.email)}</Copy>
      <View style={{ gap: 7 }}><Copy style={label}>{copy.codeLabel}</Copy>
        <Input testID="methods-code" accessibilityLabel={copy.codeLabel} value={code} onChangeText={value => setCode(cleanCode(value))} keyboardType="number-pad" maxLength={6} textContentType="oneTimeCode" /></View>
      <TextLink testID="methods-resend" label={left ? copy.resendIn(left) : copy.resend} disabled={busy || left > 0} onPress={() => { void send(step); }} />
      {notice && <Copy testID="methods-notice" accessibilityRole="alert" style={{ color: notice.failed ? colors.danger : colors.text }}>{notice.text}</Copy>}
      <Row style={{ gap: 12 }}><View style={{ flex: 1 }}><Action testID="methods-cancel" secondary label={copy.cancel} disabled={busy} onPress={() => { setStep(undefined); setNotice(undefined); }} /></View>
        <View style={{ flex: 1 }}><Action testID="methods-confirm" label={busy ? copy.working : copy.confirm} disabled={busy || code.length !== 6} onPress={() => { void confirm(); }} /></View></Row>
    </> : <>
      <Copy style={styles.muted}>{copy.intro}</Copy>
      <View>
        <Row style={{ justifyContent: 'space-between', minHeight: 56, gap: 12 }}><View style={{ flex: 1, gap: 2 }}><Copy style={{ fontSize: 16 }}>{copy.emailLogin}</Copy><Copy style={[label, { writingDirection: 'ltr' }]}>{data.email}</Copy></View>
          {data.emailLinked ? <Copy testID="methods-email-on" style={styles.muted}>{copy.on}</Copy> : <TextLink testID="methods-email-turn-on" label={copy.turnOn} disabled={busy} onPress={() => { void send('link_email'); }} />}</Row>
        {!data.emailLinked && <Copy style={[label, { paddingBottom: 12 }]}>{copy.emailOffHint}</Copy>}
        <View style={styles.divider} />
        <Row style={{ justifyContent: 'space-between', minHeight: 56, gap: 12 }}><View style={{ flex: 1, gap: 2 }}><Copy style={{ fontSize: 16 }}>{copy.google}</Copy><Copy testID="methods-google-state" style={label}>{data.googleLinked ? copy.linked : copy.notLinked}</Copy></View>
          {data.googleLinked && data.canUnlinkGoogle && !asking && <TextLink testID="methods-google-unlink" danger label={copy.unlink} disabled={busy} onPress={() => { setNotice(undefined); setAsking(true); }} />}</Row>
        {data.googleLinked && !data.canUnlinkGoogle && <Copy style={label}>{copy.lastMethod}</Copy>}
        {!data.googleLinked && <Copy style={label}>{t('mobile.googleLinkWeb')}</Copy>}
      </View>
      {asking && <Ask id="methods-unlink" danger text={copy.unlinkTitle} note={copy.unlinkBody} yes={copy.unlink} no={copy.cancel} busy={busy} onYes={() => { void send('unlink_google'); }} onNo={() => setAsking(false)} />}
      {notice && <Copy testID="methods-notice" accessibilityRole="alert" style={{ color: notice.failed ? colors.danger : colors.text }}>{notice.text}</Copy>}
    </>}
  </Screen>;
}

/** Account deletion: what is lost, what blocks it, an email code, then a 7-day period in which it can be cancelled. */
export function DeleteAccount() {
  const { locale, user } = useApp();
  const copy = accountDeletionCopy(locale);
  const { data, loading, error: loadError, retry } = useResource<DeletionPreview>('/api/account/deletion', { auth: true, enabled: Boolean(user) });
  const [coins, setCoins] = useState(false);
  const [diamonds, setDiamonds] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [requested, setRequested] = useState<number>();
  const [left, setLeft] = useCooldown();
  const blocker = deletionBlocker(data);
  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true); setError('');
    try { await action(); } catch (failure) {
      const reason = errorCode(failure);
      if (/^DELETION_(AGENCY_OWNER|BLOCKED_BY_DEBT|BALANCE_CHANGED|ASSETS_CHANGED|MANUAL_REVIEW_REQUIRED)$/.test(reason)) { retry(); setCoins(false); setDiamonds(false); setCode(''); }
      setError(reason === 'AUTH_EMAIL_CODE_COOLDOWN' ? copy.cooldown : reason === 'DELETION_AGENCY_OWNER' ? copy.agencyOwner : reason === 'DELETION_BLOCKED_BY_DEBT' ? copy.debt : copy.failed);
    } finally { setBusy(false); }
  };
  const leave = () => { void api.logout().catch(() => undefined).then(() => router.replace('/login')); };
  if (requested !== undefined) return <SafeAreaView edges={['top']} style={styles.page}><ScrollView testID="delete-requested" contentContainerStyle={[styles.content, { paddingTop: 48 }]}>
    <Copy style={styles.title}>{copy.pending}</Copy><Copy>{copy.frozen}</Copy>
    <Copy style={styles.muted}>{copy.deadline}: {inlineTime(requested)}</Copy>
    <Action testID="delete-exit" secondary label={copy.exit} onPress={leave} />
  </ScrollView></SafeAreaView>;
  return <Screen title={copy.title} testID="delete-screen">
    {!data ? <Status loading={loading} error={loadError} retry={retry} /> : <>
      {(blocker === 'debt' || blocker === 'agencyOwner') && <View testID={'delete-blocker-' + blocker} style={{ gap: 8 }}><Copy accessibilityRole="alert" style={{ color: colors.gold }}>{blocker === 'debt' ? copy.debt : copy.agencyOwner}</Copy>
        <TextLink testID="delete-contact" label={copy.contact} onPress={() => router.push('/support')} /></View>}
      <Copy>{copy.explanation}</Copy><Copy style={styles.muted}>{copy.chat}</Copy><Copy style={styles.muted}>{copy.coins}</Copy><Copy style={styles.muted}>{copy.conditions}</Copy>
      <View><View style={styles.divider} /><Line label={copy.balance} value={formatNumber(locale, data.balance)} ltr /><View style={styles.divider} /><Line label={copy.diamonds} value={formatNumber(locale, data.diamonds)} ltr /><View style={styles.divider} /></View>
      <Copy style={label}>{copy.records}</Copy>
      {blocker && blocker !== 'debt' && blocker !== 'agencyOwner' && <Copy testID={'delete-blocker-' + blocker} accessibilityRole="alert" style={{ color: colors.gold }}>{copy[blocker]}</Copy>}
      <Check testID="delete-coins" checked={coins} onChange={setCoins} text={copy.confirmCoins} />
      {data.diamonds > 0 && <Check testID="delete-diamonds" checked={diamonds} onChange={setDiamonds} text={copy.confirmDiamonds} />}
      <View style={{ gap: 7 }}><Copy style={label}>{copy.code}</Copy>
        <Input testID="delete-code" accessibilityLabel={copy.code} value={code} onChangeText={value => setCode(cleanCode(value))} keyboardType="number-pad" maxLength={6} textContentType="oneTimeCode" />
        <TextLink testID="delete-send" label={copy.send} disabled={busy || Boolean(blocker) || left > 0} onPress={() => { void run(async () => {
          const result = await api.request<{ cooldownSec: number }>('/api/account/deletion/code', { method: 'POST', body: {} });
          setSent(true); setLeft(result.cooldownSec);
        }); }} />
        {sent && <Copy testID="delete-sent" style={label}>{copy.sent}</Copy>}</View>
      {error ? <Copy testID="delete-error" accessibilityRole="alert" style={{ color: colors.danger }}>{error}</Copy> : null}
      <Action testID="delete-submit" danger label={busy ? copy.wait : copy.submit} disabled={busy || !deletionReady(data, coins, diamonds, code)} onPress={() => { void run(async () => {
        const result = await api.request<{ executeAfter: number }>('/api/account/deletion', { method: 'POST', body: { code, confirmCoins: true, abandonDiamonds: diamonds, diamondBalance: data.diamonds, ...(data.revision ? { assetRevision: data.revision } : {}) } });
        setRequested(result.executeAfter);
      }); }} />
    </>}
  </Screen>;
}
