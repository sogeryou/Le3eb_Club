import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type TextProps, type ViewProps } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useApp } from '../providers/app-provider';
import { assetUrl } from '../lib/runtime';
import { formatNumber } from '../lib/locale';
import type { PublicCompanion } from '../../../shared/contracts';
import type { MobileMessageKey } from '../../../shared/mobileMessages';

export const colors = { bg: '#101019', card: '#1D1D2B', border: '#333342', text: '#FAF9FF', muted: '#AEABBF', accent: '#D4FF62', purple: '#BBA2FF' };
export function Copy({ style, ...props }: TextProps) { const { rtl } = useApp(); return <Text {...props} style={[styles.text, { textAlign: rtl ? 'right' : 'left', writingDirection: rtl ? 'rtl' : 'ltr' }, style]} />; }
export function Row({ style, ...props }: ViewProps) { return <View {...props} style={[styles.row, style]} />; }
export function Action({ label, onPress, disabled, secondary, testID }: { label: string; onPress: () => void; disabled?: boolean; secondary?: boolean; testID?: string }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} testID={testID} onPress={onPress} disabled={disabled} style={({ pressed }) => [styles.button, secondary && styles.secondary, { opacity: disabled ? 0.4 : pressed ? 0.7 : 1 }]}><Copy style={[styles.buttonText, secondary && { color: colors.text }]}>{label}</Copy></Pressable>;
}
export function Languages() {
  const { locale, setLocale, t } = useApp();
  const [failed, setFailed] = React.useState(false);
  return <View><Row accessibilityLabel={t('mobile.language')} style={{ gap: 4 }}>{([['en', 'EN'], ['ar', 'العربية'], ['tr', 'Türkçe']] as const).map(([value, label]) => <Pressable accessibilityRole="button" accessibilityState={{ selected: locale === value }} accessibilityLabel={label} testID={'language-' + value} key={value} onPress={() => { void setLocale(value).catch(() => setFailed(true)); }} style={[styles.language, locale === value && { backgroundColor: colors.border }]}><Copy style={{ fontSize: 12, color: locale === value ? colors.accent : colors.muted }}>{label}</Copy></Pressable>)}</Row>{failed && <Copy accessibilityRole="alert">{t('mobile.restart')}</Copy>}</View>;
}
export function Header({ back = false }: { back?: boolean }) {
  const { rtl, t } = useApp();
  return <Row style={styles.header}>{back ? <Pressable accessibilityRole="button" accessibilityLabel={t('mobile.back')} onPress={() => router.canGoBack() ? router.back() : router.replace('/')} style={{ padding: 8 }}><Copy style={{ fontSize: 28 }}>{rtl ? '→' : '←'}</Copy></Pressable> : <Copy style={styles.logo}>le3eb<Copy style={{ color: colors.accent }}>●</Copy></Copy>}<Languages /></Row>;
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
    <Row style={{ alignItems: 'flex-start', gap: 14 }}><Image source={assetUrl(companion.avatarUrl)} style={styles.avatar} contentFit="cover" accessibilityIgnoresInvertColors /><View style={{ flex: 1, gap: 5 }}><Copy style={styles.name}>{companion.displayName}</Copy><Copy style={styles.muted}>{companion.gameName}</Copy><Copy style={{ color: companion.availability === 'ONLINE' ? colors.accent : colors.muted, fontSize: 12 }}>● {t(companion.availability === 'ONLINE' ? 'mobile.online' : companion.availability === 'BUSY' ? 'mobile.busy' : 'mobile.offline')}</Copy></View></Row>
    <Copy numberOfLines={2} style={[styles.muted, { marginTop: 14, minHeight: 36 }]}>{companion.intro}</Copy>
    <Row style={{ justifyContent: 'space-between', marginTop: 14 }}><Copy style={{ color: colors.purple, fontSize: 12 }}>{companion.rating === null ? t('mobile.unrated') : '★ ' + formatNumber(locale, companion.rating)}</Copy><Copy style={{ fontWeight: '700' }}>{formatNumber(locale, companion.hourlyRate)} <Copy style={styles.muted}>/ {t('mobile.hour')}</Copy></Copy></Row>
  </Pressable>;
}
export const styles = StyleSheet.create({
  text: { color: colors.text, fontSize: 15 }, row: { flexDirection: 'row', alignItems: 'center' },
  page: { flex: 1, backgroundColor: colors.bg }, content: { paddingHorizontal: 22, paddingBottom: 32, gap: 22 },
  header: { paddingHorizontal: 16, paddingVertical: 10, justifyContent: 'space-between', minHeight: 60 },
  logo: { fontSize: 31, fontWeight: '900', letterSpacing: -1 }, language: { paddingVertical: 10, paddingHorizontal: 8, borderRadius: 10 },
  title: { fontSize: 29, fontWeight: '800', lineHeight: 37 }, section: { fontSize: 20, fontWeight: '700' }, muted: { color: colors.muted, fontSize: 13, lineHeight: 20 },
  card: { backgroundColor: colors.card, borderRadius: 20, borderWidth: 1, borderColor: colors.border, padding: 17 },
  avatar: { width: 62, height: 72, borderRadius: 15, backgroundColor: colors.border }, name: { fontSize: 18, fontWeight: '700' },
  button: { minHeight: 50, paddingHorizontal: 18, paddingVertical: 14, borderRadius: 14, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  secondary: { backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1 }, buttonText: { color: '#101019', fontWeight: '700', textAlign: 'center' },
  status: { padding: 20, gap: 16 }, input: { borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 16, color: colors.text, backgroundColor: colors.card, minHeight: 52, fontSize: 15 },
});
