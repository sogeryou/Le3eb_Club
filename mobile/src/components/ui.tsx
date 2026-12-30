import React from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps, type TextProps, type TextStyle, type ViewProps } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useApp } from '../providers/app-provider';
import { assetUrl } from '../lib/runtime';
import { formatNumber } from '../lib/locale';
import type { PublicCompanion } from '../../../shared/contracts';
import type { MobileMessageKey } from '../../../shared/mobileMessages';
import type { MobileLocale } from '../lib/locale';

/**
 * The web v4 tokens (client/index.css): canvas, surface-1, surface-2, ink, ink-2, brand-ink, brand, gold, ok.
 * `brand` is for fills only (buttons, selected marks); coloured text uses `accent` (brand-ink), as on the web.
 */
export const colors = { bg: '#101114', card: '#181A1F', border: '#22252B', text: '#F2F3F5', muted: '#9CA2AD', accent: '#B3A2FF', brand: '#7B5CFF', onBrand: '#FFFFFF',
  purple: '#B3A2FF', gold: '#F2B01E', ok: '#2BD576', danger: '#FFB4B4' };
const figtree: Record<string, string> = { '500': 'Figtree_500Medium', '600': 'Figtree_600SemiBold', '700': 'Figtree_700Bold', bold: 'Figtree_700Bold', '800': 'Figtree_800ExtraBold', '900': 'Figtree_800ExtraBold' };
/**
 * Figtree for English and Turkish, as on the web (v4). Arabic keeps the system typeface. Each weight
 * is its own font file, so the weight selects the family and the synthetic weight is switched off.
 */
export function fontFor(locale: MobileLocale, weight?: TextStyle['fontWeight']): TextStyle {
  return locale === 'ar' ? {} : { fontFamily: figtree[String(weight)] ?? 'Figtree_400Regular', fontWeight: 'normal' };
}
export function Copy({ style, ...props }: TextProps) {
  const { rtl, locale } = useApp();
  // 'left' means the start edge: React Native flips it when the layout direction is right to left.
  const flat = StyleSheet.flatten([styles.text, { textAlign: 'left', writingDirection: rtl ? 'rtl' : 'ltr' }, style]) as TextStyle;
  return <Text {...props} style={[flat, fontFor(locale, flat.fontWeight)]} />;
}
export function Input({ style, ...props }: TextInputProps) {
  const { rtl, locale } = useApp();
  return <TextInput placeholderTextColor={colors.muted} {...props} style={[styles.input, { textAlign: rtl ? 'right' : 'left', writingDirection: rtl ? 'rtl' : 'ltr' }, fontFor(locale), style]} />;
}
export function Row({ style, ...props }: ViewProps) { return <View {...props} style={[styles.row, style]} />; }
export function Action({ label, onPress, disabled, secondary, danger, testID }: { label: string; onPress: () => void; disabled?: boolean; secondary?: boolean; danger?: boolean; testID?: string }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} testID={testID} onPress={onPress} disabled={disabled} style={({ pressed }) => [styles.button, secondary && styles.secondary, { opacity: disabled ? 0.4 : pressed ? 0.7 : 1 }]}><Copy style={[styles.buttonText, secondary && { color: danger ? colors.danger : colors.text }]}>{label}</Copy></Pressable>;
}
export function Languages() {
  const { locale, setLocale, t } = useApp();
  const [failed, setFailed] = React.useState(false);
  return <View><Row accessibilityLabel={t('mobile.language')} style={{ gap: 4 }}>{([['en', 'EN'], ['ar', 'العربية'], ['tr', 'Türkçe']] as const).map(([value, label]) => <Pressable accessibilityRole="button" accessibilityState={{ selected: locale === value }} accessibilityLabel={label} testID={'language-' + value} key={value} onPress={() => { void setLocale(value).catch(() => setFailed(true)); }} style={[styles.language, locale === value && { backgroundColor: colors.border }]}><Copy style={{ fontSize: 12, color: locale === value ? colors.accent : colors.muted }}>{label}</Copy></Pressable>)}</Row>{failed && <Copy accessibilityRole="alert">{t('mobile.restart')}</Copy>}</View>;
}
export function Header({ back = false }: { back?: boolean }) {
  const { rtl, t } = useApp();
  return <Row style={styles.header}>{back ? <Pressable accessibilityRole="button" accessibilityLabel={t('mobile.back')} testID="header-back" onPress={goBack} style={{ padding: 8 }}><Copy style={{ fontSize: 28 }}>{rtl ? '→' : '←'}</Copy></Pressable> : <Copy style={styles.logo}>le3eb<Copy style={{ color: colors.accent }}>●</Copy></Copy>}<Languages /></Row>;
}
const goBack = () => router.canGoBack() ? router.back() : router.replace('/');
/** Inner-page top, as on the web: a back arrow at the start edge followed by the title. */
export function PageHeader({ title, end }: { title: string; end?: React.ReactNode }) {
  const { rtl, t } = useApp();
  return <Row style={{ height: 52, paddingHorizontal: 4, gap: 6 }}>
    <Pressable accessibilityRole="button" accessibilityLabel={t('mobile.back')} testID="header-back" onPress={goBack} style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}><Copy style={{ fontSize: 24 }}>{rtl ? '→' : '←'}</Copy></Pressable>
    <Copy accessibilityRole="header" numberOfLines={1} style={{ flex: 1, fontSize: 18, fontWeight: '700' }}>{title}</Copy>{end}
  </Row>;
}
export function Avatar({ uri, size = 44 }: { uri?: string | null; size?: number }) {
  return <Image source={assetUrl(uri)} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.border }} contentFit="cover" accessibilityIgnoresInvertColors />;
}
/** Two or three plain text tabs with an underline; no pills or badges. */
export function Segments<T extends string>({ value, options, onChange }: { value: T; options: readonly (readonly [T, string])[]; onChange: (value: T) => void }) {
  // Scrolls sideways so a long set of labels (four Turkish tabs) is never cut off at the screen edge.
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityRole="tablist" style={{ flexGrow: 0, borderBottomWidth: 1, borderBottomColor: colors.border }} contentContainerStyle={{ gap: 22 }}>{options.map(([key, label]) =>
    <Pressable key={key} accessibilityRole="tab" accessibilityState={{ selected: value === key }} accessibilityLabel={label} testID={'segment-' + key} onPress={() => onChange(key)}
      style={{ paddingVertical: 12, borderBottomWidth: 2, borderBottomColor: value === key ? colors.brand : 'transparent', marginBottom: -1 }}>
      <Copy style={{ fontWeight: '700', color: value === key ? colors.text : colors.muted }}>{label}</Copy></Pressable>)}</ScrollView>;
}
/** A label and its value on one line. */
/** `ltr` keeps a value such as an order time in left-to-right order inside Arabic text. */
export function Line({ label, value, strong, ltr }: { label: string; value: string; strong?: boolean; ltr?: boolean }) {
  return <Row style={{ justifyContent: 'space-between', gap: 16 }}><Copy style={styles.muted}>{label}</Copy><Copy selectable style={[{ flexShrink: 1 }, strong && { fontWeight: '700' }, ltr && { writingDirection: 'ltr' }]}>{value}</Copy></Row>;
}
/** Shown in place of personal screens while signed out. */
export function SignInPrompt() {
  const { t } = useApp();
  return <View style={styles.status}><Copy>{t('mobile.signInRequired')}</Copy><Action testID="sign-in-prompt" label={t('mobile.login')} onPress={() => router.push('/login')} /></View>;
}
export function Status({ loading, error, retry, empty, emptyKey = 'mobile.empty' }: { loading?: boolean; error?: boolean; retry?: () => void; empty?: boolean; emptyKey?: MobileMessageKey }) {
  const { t } = useApp();
  if (error) return <View style={styles.status}><Copy accessibilityRole="alert">{t('mobile.error')}</Copy>{retry && <Action label={t('mobile.retry')} onPress={retry} secondary />}</View>;
  if (loading) return <View style={styles.status}><ActivityIndicator color={colors.accent} /><Copy>{t('mobile.loading')}</Copy></View>;
  return empty ? <Copy style={styles.status}>{t(emptyKey)}</Copy> : null;
}
export function CompanionCard({ companion, compact = false }: { companion: PublicCompanion; compact?: boolean }) {
  const { t, locale } = useApp();
  return <Pressable accessibilityRole="button" accessibilityLabel={companion.displayName} testID={'companion-' + companion.id} onPress={() => router.push({ pathname: '/companion/[id]', params: { id: companion.id } })} style={[styles.card, compact && { width: 250 }]}>
    <Row style={{ alignItems: 'flex-start', gap: 14 }}><Image source={assetUrl(companion.avatarUrl)} style={styles.avatar} contentFit="cover" accessibilityIgnoresInvertColors /><View style={{ flex: 1, gap: 5 }}><Copy style={styles.name}>{companion.displayName}</Copy><Copy style={styles.muted}>{companion.gameName}</Copy><Copy style={{ color: companion.availability === 'ONLINE' ? colors.ok : colors.muted, fontSize: 12 }}>● {t(companion.availability === 'ONLINE' ? 'mobile.online' : companion.availability === 'BUSY' ? 'mobile.busy' : 'mobile.offline')}</Copy></View></Row>
    <Copy numberOfLines={2} style={[styles.muted, { marginTop: 14, minHeight: 36 }]}>{companion.intro}</Copy>
    <Row style={{ justifyContent: 'space-between', marginTop: 14 }}><Copy style={{ color: companion.rating === null ? colors.muted : colors.gold, fontSize: 12 }}>{companion.rating === null ? t('mobile.unrated') : '★ ' + formatNumber(locale, companion.rating)}</Copy><Copy style={{ fontWeight: '700' }}>{formatNumber(locale, companion.hourlyRate)} <Copy style={styles.muted}>/ {t('mobile.hour')}</Copy></Copy></Row>
  </Pressable>;
}
/** A question with its two answers, shown in place instead of a dialog. */
export function Ask({ text, note, yes, no, onYes, onNo, busy, danger, id = 'confirm' }: { text: string; note?: string; yes: string; no: string; onYes: () => void; onNo: () => void; busy: boolean; danger?: boolean; id?: string }) {
  return <View style={{ gap: 10, paddingVertical: 8 }}><Copy accessibilityRole="alert">{text}</Copy>{note ? <Copy style={styles.muted}>{note}</Copy> : null}
    <Row style={{ gap: 10 }}><View style={{ flex: 1 }}><Action testID={id + '-no'} label={no} secondary disabled={busy} onPress={onNo} /></View>
      <View style={{ flex: 1 }}><Action testID={id + '-yes'} label={yes} secondary={danger} danger={danger} disabled={busy} onPress={onYes} /></View></Row></View>;
}
/** A text action inside a row. */
export function TextLink({ label, onPress, testID, danger, disabled }: { label: string; onPress: () => void; testID: string; danger?: boolean; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} testID={testID} disabled={disabled} onPress={onPress} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 4, opacity: disabled ? 0.4 : 1 }}>
    <Copy style={{ color: danger ? colors.danger : colors.accent, fontWeight: '600', fontSize: 14 }}>{label}</Copy></Pressable>;
}
export const styles = StyleSheet.create({
  text: { color: colors.text, fontSize: 15 }, row: { flexDirection: 'row', alignItems: 'center' },
  page: { flex: 1, backgroundColor: colors.bg }, content: { paddingHorizontal: 22, paddingBottom: 32, gap: 22 },
  header: { paddingHorizontal: 16, paddingVertical: 10, justifyContent: 'space-between', minHeight: 60 },
  logo: { fontSize: 31, fontWeight: '900', letterSpacing: -1, writingDirection: 'ltr' }, language: { paddingVertical: 10, paddingHorizontal: 8, borderRadius: 10 },
  title: { fontSize: 29, fontWeight: '800', lineHeight: 37 }, section: { fontSize: 20, fontWeight: '700' }, muted: { color: colors.muted, fontSize: 13, lineHeight: 20 },
  card: { backgroundColor: colors.card, borderRadius: 20, borderWidth: 1, borderColor: colors.border, padding: 17 },
  avatar: { width: 62, height: 72, borderRadius: 15, backgroundColor: colors.border }, name: { fontSize: 18, fontWeight: '700' },
  button: { minHeight: 50, paddingHorizontal: 18, paddingVertical: 14, borderRadius: 14, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' },
  secondary: { backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1 }, buttonText: { color: colors.onBrand, fontWeight: '700', textAlign: 'center' },
  status: { padding: 20, gap: 16 }, divider: { height: 1, backgroundColor: colors.border }, input: { borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 16, color: colors.text, backgroundColor: colors.card, minHeight: 52, fontSize: 15 },
});
