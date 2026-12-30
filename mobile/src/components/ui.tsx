import React from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type StyleProp, type TextInputProps, type TextProps, type TextStyle, type ViewProps, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image, type ImageStyle } from 'expo-image';
import { router } from 'expo-router';
import { useApp } from '../providers/app-provider';
import { assetUrl } from '../lib/runtime';
import { icons, type IconName } from './icons';
import brandMark from '../../assets/art/brand-mark.svg';
import defaultAvatar from '../../assets/art/default-avatar.svg';
import defaultCover from '../../assets/art/default-cover.svg';
import fadeDark from '../../assets/art/fade-dark.svg';
import type { MobileMessageKey } from '../../../shared/mobileMessages';
import type { MobileLocale } from '../lib/locale';

/**
 * The web v4 tokens (client/index.css): canvas, surface-1..3, line, ink, ink-2, ink-3, brand, brand-ink, brand-soft, gold, ok, bad.
 * `brand` is for fills only (buttons, selected marks); coloured text uses `accent` (brand-ink), as on the web.
 */
export const colors = { bg: '#101114', card: '#181A1F', border: '#22252B', surface3: '#2C3038', line: 'rgba(255,255,255,0.08)', text: '#F2F3F5', muted: '#9CA2AD', faint: '#6C727D',
  accent: '#B3A2FF', brand: '#7B5CFF', brandSoft: 'rgba(123,92,255,0.16)', onBrand: '#FFFFFF', purple: '#B3A2FF', gold: '#F2B01E', dia: '#39C6F0', ok: '#2BD576', warn: '#F5B83D', bad: '#F0454B',
  red: '#FF6467', danger: '#FFB4B4', scrim: 'rgba(0,0,0,0.55)', sheet: '#181A1F', sheetRow: '#22252B', grab: '#363B45' };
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
  return <TextInput placeholderTextColor={colors.faint} {...props} style={[styles.input, { textAlign: rtl ? 'right' : 'left', writingDirection: rtl ? 'rtl' : 'ltr' }, fontFor(locale), style]} />;
}
export function Row({ style, ...props }: ViewProps) { return <View {...props} style={[styles.row, style]} />; }
/** One of the web's icons. `flip` mirrors it in right-to-left layouts (arrows and chevrons). */
export function Icon({ name, size = 24, color = colors.text, flip, style }: { name: IconName; size?: number; color?: string; flip?: boolean; style?: StyleProp<ImageStyle> }) {
  const { rtl } = useApp();
  return <Image source={icons[name]} tintColor={color} contentFit="contain" accessibilityElementsHidden importantForAccessibility="no"
    style={[{ width: size, height: size }, flip && rtl ? { transform: [{ scaleX: -1 }] } : null, style]} />;
}
/** The web's page button: 48 high, 14 radius; brand fill, or the grey surface when `secondary`. */
export function Action({ label, onPress, disabled, secondary, danger, testID, icon }: { label: string; onPress: () => void; disabled?: boolean; secondary?: boolean; danger?: boolean; testID?: string; icon?: IconName }) {
  const tint = secondary ? danger ? colors.danger : colors.text : colors.onBrand;
  return <Pressable accessibilityRole="button" accessibilityLabel={label} testID={testID} onPress={onPress} disabled={disabled} style={({ pressed }) => [styles.button, secondary && styles.secondary, { opacity: disabled ? 0.35 : pressed ? 0.7 : 1 }]}>
    {icon && <Icon name={icon} size={18} color={tint} />}<Copy style={[styles.buttonText, { color: tint }]}>{label}</Copy></Pressable>;
}
/** The language choice. It lives in Settings and on the sign-in welcome page, as on the web. */
export function Languages() {
  const { locale, setLocale, t } = useApp();
  const [failed, setFailed] = React.useState(false);
  return <View><Row accessibilityLabel={t('mobile.language')} style={{ gap: 4 }}>{([['en', 'English'], ['ar', 'العربية'], ['tr', 'Türkçe']] as const).map(([value, label]) => <Pressable accessibilityRole="button" accessibilityState={{ selected: locale === value }} accessibilityLabel={label} testID={'language-' + value} key={value} onPress={() => { void setLocale(value).catch(() => setFailed(true)); }} style={[styles.language, locale === value && { backgroundColor: colors.border }]}><Copy style={{ fontSize: 14, fontWeight: '600', color: locale === value ? colors.text : colors.muted }}>{label}</Copy></Pressable>)}</Row>{failed && <Copy accessibilityRole="alert">{t('mobile.restart')}</Copy>}</View>;
}
/** The web's wordmark (client/components/BrandLogo.tsx): always left to right. */
export function BrandLogo() {
  const { locale } = useApp();
  return <View accessibilityRole="image" accessibilityLabel="le3eb" style={{ flexDirection: 'row', alignItems: 'center', gap: 7, direction: 'ltr' }}>
    <Image source={brandMark} contentFit="contain" style={{ width: 36, height: 33 }} />
    <Text style={[{ color: colors.text, fontSize: 29, lineHeight: 33, letterSpacing: -1.65, fontWeight: '900', transform: [{ skewX: '-10deg' }] }, fontFor(locale, '900')]}>le3eb</Text>
  </View>;
}
const goBack = () => router.canGoBack() ? router.back() : router.replace('/');
/** A round 44-point icon button, as in the web's page bars. */
export function IconButton({ name, label, onPress, testID, color, size = 24, flip, style }: { name: IconName; label: string; onPress: () => void; testID?: string; color?: string; size?: number; flip?: boolean; style?: StyleProp<ViewStyle> }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} testID={testID} onPress={onPress} hitSlop={2}
    style={({ pressed }) => [{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 }, style]}><Icon name={name} size={size} color={color} flip={flip} /></Pressable>;
}
export function BackButton({ style, color }: { style?: StyleProp<ViewStyle>; color?: string }) {
  const { t } = useApp();
  return <IconButton name="arrow-left" flip label={t('mobile.back')} testID="header-back" onPress={goBack} style={style} color={color} />;
}
/** Inner-page top, as on the web: a back arrow at the start edge followed by the title. */
export function PageHeader({ title, end }: { title: string; end?: React.ReactNode }) {
  return <Row style={{ height: 52, paddingHorizontal: 4, gap: 6 }}><BackButton />
    <Copy accessibilityRole="header" numberOfLines={1} style={{ flex: 1, fontSize: 18, fontWeight: '700' }}>{title}</Copy>{end}
  </Row>;
}
/** Top of a tab's root page: the page name on its own, with room for one control at the end. */
export function TabTitle({ title, end }: { title: string; end?: React.ReactNode }) {
  return <Row style={{ height: 52, paddingHorizontal: 16, gap: 4 }}>
    <Copy accessibilityRole="header" numberOfLines={1} style={{ flex: 1, fontSize: 22, fontWeight: '800', letterSpacing: -0.55 }}>{title}</Copy>{end}</Row>;
}
/** A person's picture; the web's grey figure stands in while it loads or when there is none. */
export function Avatar({ uri, size = 44, radius, style }: { uri?: string | null; size?: number; radius?: number; style?: StyleProp<ImageStyle> }) {
  return <Image source={assetUrl(uri)} placeholder={defaultAvatar} placeholderContentFit="cover" style={[{ width: size, height: size, borderRadius: radius ?? size / 2, backgroundColor: colors.border }, style]} contentFit="cover" accessibilityIgnoresInvertColors />;
}
/** A game or service picture; the web's outlined controller stands in when there is none. */
export function Cover({ uri, style }: { uri?: string | null; style?: StyleProp<ImageStyle> }) {
  return <Image source={assetUrl(uri)} placeholder={defaultCover} placeholderContentFit="cover" style={[{ backgroundColor: colors.card }, style]} contentFit="cover" accessibilityIgnoresInvertColors />;
}
/** The dark fade the web lays over a picture so the text on it stays readable. */
export function Fade() { return <Image source={fadeDark} contentFit="fill" style={StyleSheet.absoluteFill} />; }
/** The coin mark: a plain gold disc, as on the web. */
export function Coin({ size = 14 }: { size?: number }) {
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.gold, borderWidth: 2, borderColor: 'rgba(0,0,0,0.14)' }} />;
}
/** Plain text tabs of equal width with the brand underline. */
export function Segments<T extends string>({ value, options, onChange }: { value: T; options: readonly (readonly [T, string])[]; onChange: (value: T) => void }) {
  // Scrolls sideways so a long set of labels (four Turkish tabs) is never cut off at the screen edge.
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityRole="tablist" style={{ flexGrow: 0, borderBottomWidth: 1, borderBottomColor: colors.line }} contentContainerStyle={{ flexGrow: 1 }}>{options.map(([key, label]) =>
    <Pressable key={key} accessibilityRole="tab" accessibilityState={{ selected: value === key }} accessibilityLabel={label} testID={'segment-' + key} onPress={() => onChange(key)}
      style={{ flexGrow: 1, height: 44, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center' }}>
      <Copy style={{ fontWeight: '700', color: value === key ? colors.text : colors.faint }}>{label}</Copy>
      {value === key && <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 3, borderTopLeftRadius: 3, borderTopRightRadius: 3, backgroundColor: colors.brand }} />}</Pressable>)}</ScrollView>;
}
/** A label and its value on one line. */
/** `ltr` keeps a value such as an order time in left-to-right order inside Arabic text. */
export function Line({ label, value, strong, ltr }: { label: string; value: string; strong?: boolean; ltr?: boolean }) {
  return <Row style={{ justifyContent: 'space-between', gap: 16 }}><Copy style={styles.muted}>{label}</Copy><Copy selectable style={[{ flexShrink: 1 }, strong && { fontWeight: '700' }, ltr && { writingDirection: 'ltr' }]}>{value}</Copy></Row>;
}
/**
 * The web's list row (MeRow / FlatRow): an outline icon, a label with an optional second line, an optional
 * value and a chevron. Rows after the first carry a hairline that starts at the text edge.
 */
export function ListRow({ icon, iconColor, label, detail, value, onPress, testID, first, chevron = true, start }: { icon?: IconName; iconColor?: string; label: string; detail?: string; value?: React.ReactNode; onPress?: () => void; testID?: string; first?: boolean; chevron?: boolean; start?: React.ReactNode }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} testID={testID} onPress={onPress} disabled={!onPress} style={({ pressed }) => ({ backgroundColor: pressed ? colors.card : 'transparent' })}>
    {!first && <View style={{ height: StyleSheet.hairlineWidth * 2, backgroundColor: colors.line, marginStart: 16 }} />}
    <Row style={{ minHeight: 54, paddingHorizontal: 16, paddingVertical: 10, gap: 12 }}>
      {start}{icon && <Icon name={icon} color={iconColor} />}
      <View style={{ flex: 1 }}><Copy numberOfLines={1} style={{ fontWeight: '600' }}>{label}</Copy>{detail ? <Copy numberOfLines={1} style={{ fontSize: 13.5, color: colors.muted }}>{detail}</Copy> : null}</View>
      {value}{chevron && <Icon name="chevron-right" size={18} color={colors.faint} flip />}
    </Row></Pressable>;
}
/** The web's bottom sheet: grab bar, title, content; closes on a tap outside or the Android back key. */
export function Sheet({ open, title, onClose, children, testID }: { open: boolean; title?: string; onClose: () => void; children: React.ReactNode; testID?: string }) {
  const { rtl } = useApp();
  const insets = useSafeAreaInsets();
  return <Modal visible={open} transparent animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
    <View style={{ flex: 1, justifyContent: 'flex-end', direction: rtl ? 'rtl' : 'ltr' }}>
      <Pressable accessibilityLabel="" style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }]} onPress={onClose} />
      <View testID={testID} accessibilityViewIsModal style={{ maxHeight: '88%', backgroundColor: colors.sheet, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingBottom: 18 + insets.bottom }}>
        <View style={{ height: 22, alignItems: 'center', justifyContent: 'center' }}><View style={{ width: 36, height: 5, borderRadius: 3, backgroundColor: colors.grab }} /></View>
        {title ? <Copy accessibilityRole="header" style={{ fontSize: 18, fontWeight: '700', paddingHorizontal: 16, paddingTop: 2, paddingBottom: 8 }}>{title}</Copy> : null}
        {children}
      </View>
    </View></Modal>;
}
/** The web's confirm dialog: a centred card with Cancel at the start and the action at the end. */
export function Confirm({ open, title, text, yes, no, onYes, onNo, busy, danger, id = 'confirm' }: { open: boolean; title: string; text?: string; yes: string; no: string; onYes: () => void; onNo: () => void; busy?: boolean; danger?: boolean; id?: string }) {
  const { rtl } = useApp();
  const key = (label: string, tone: string, ink: string, onPress: () => void, testID: string) => <Pressable accessibilityRole="button" accessibilityLabel={label} testID={testID} disabled={busy} onPress={onPress}
    style={({ pressed }) => ({ flex: 1, minHeight: 48, borderRadius: 14, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: tone, opacity: busy ? 0.35 : pressed ? 0.7 : 1 })}><Copy style={{ fontWeight: '700', color: ink, textAlign: 'center' }}>{label}</Copy></Pressable>;
  return <Modal visible={open} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onNo}>
    <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 24, backgroundColor: colors.scrim, direction: rtl ? 'rtl' : 'ltr' }}>
      <View accessibilityViewIsModal style={{ backgroundColor: colors.sheet, borderRadius: 20, paddingHorizontal: 18, paddingTop: 22, paddingBottom: 16 }}>
        <Copy accessibilityRole="alert" style={{ fontSize: 18, fontWeight: '700' }}>{title}</Copy>
        {text ? <Copy style={{ paddingTop: 6, fontSize: 14.5, color: colors.muted }}>{text}</Copy> : null}
        <Row style={{ marginTop: 18, gap: 10 }}>{key(no, colors.sheetRow, colors.text, onNo, id + '-no')}{key(yes, danger ? colors.bad : colors.brand, colors.onBrand, onYes, id + '-yes')}</Row>
      </View></View></Modal>;
}
/** Shown in place of personal screens while signed out. */
export function SignInPrompt() {
  const { t } = useApp();
  return <View style={styles.status}><Copy style={{ color: colors.muted }}>{t('mobile.signInRequired')}</Copy><Action testID="sign-in-prompt" label={t('mobile.login')} onPress={() => router.push('/login')} /></View>;
}
export function Status({ loading, error, retry, empty, emptyKey = 'mobile.empty' }: { loading?: boolean; error?: boolean; retry?: () => void; empty?: boolean; emptyKey?: MobileMessageKey }) {
  const { t } = useApp();
  if (error) return <View style={styles.status}><Copy accessibilityRole="alert" style={{ color: colors.muted }}>{t('mobile.error')}</Copy>{retry && <Action label={t('mobile.retry')} onPress={retry} secondary />}</View>;
  if (loading) return <View style={styles.status}><ActivityIndicator color={colors.accent} /><Copy style={{ color: colors.muted }}>{t('mobile.loading')}</Copy></View>;
  return empty ? <Copy style={[styles.status, { color: colors.muted }]}>{t(emptyKey)}</Copy> : null;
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
  page: { flex: 1, backgroundColor: colors.bg }, content: { paddingHorizontal: 16, paddingBottom: 32, gap: 20 },
  language: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 12 },
  title: { fontSize: 22, fontWeight: '800', lineHeight: 28, letterSpacing: -0.55 }, section: { fontSize: 17, fontWeight: '700', letterSpacing: -0.4 }, muted: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  card: { backgroundColor: colors.card, borderRadius: 16, padding: 14 },
  name: { fontSize: 16, fontWeight: '600' },
  button: { minHeight: 48, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 14, backgroundColor: colors.brand, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' },
  secondary: { backgroundColor: colors.border }, buttonText: { color: colors.onBrand, fontWeight: '700', textAlign: 'center' },
  status: { paddingVertical: 16, gap: 14 }, divider: { height: StyleSheet.hairlineWidth * 2, backgroundColor: colors.line },
  input: { borderWidth: 1.5, borderColor: 'transparent', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, color: colors.text, backgroundColor: colors.card, minHeight: 50, fontSize: 16 },
});
