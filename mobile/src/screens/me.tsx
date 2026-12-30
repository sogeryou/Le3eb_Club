import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, type Href } from 'expo-router';
import { Action, Avatar, Copy, Header, Row, styles, colors } from '../components/ui';
import { useApp } from '../providers/app-provider';
import { api } from '../lib/runtime';
import { openWebPath } from '../lib/web-links';
import { supportCopy } from '../lib/support';
import { agencyText } from '../lib/agency';
import type { MobileMessageKey } from '../../../shared/mobileMessages';

export default function Me() {
  const { t, locale, user, resumeError, retrySession } = useApp();
  const [error, setError] = React.useState(false);
  const [webError, setWebError] = React.useState<MobileMessageKey>();
  const openLegal = (path: '/privacy' | '/terms') => {
    setWebError(undefined);
    void openWebPath(path).catch(failure => {
      const code = failure instanceof Error ? failure.message : '';
      setWebError(/MOBILE_WEB_UNAVAILABLE/.test(code) ? 'mobile.webUnavailable' : 'mobile.error');
    });
  };
  const link = (label: string, testID: string, onPress: () => void) => <Pressable accessibilityRole="button" accessibilityLabel={label} testID={testID} onPress={onPress} style={({ pressed }) => ({ minHeight: 52, justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
    <Row style={{ justifyContent: 'space-between' }}><Copy style={{ fontSize: 16 }}>{label}</Copy><Copy style={{ color: colors.muted, fontSize: 20 }}>{'›'}</Copy></Row></Pressable>;
  const orders = (role: 'buyer' | 'companion'): Href => ({ pathname: '/orders', params: { role } });
  return <SafeAreaView edges={['top']} style={styles.page}><Header /><ScrollView testID="me-screen" contentContainerStyle={styles.content}>
    <Copy style={styles.title}>{t('mobile.me')}</Copy>
    {user ? <Row style={{ gap: 14 }}><Avatar uri={user.avatarUrl} size={58} /><Copy numberOfLines={1} style={[styles.section, { flex: 1 }]}>{user.username}</Copy></Row>
      : <View style={{ gap: 14 }}><Copy style={styles.muted}>{t('mobile.meBody')}</Copy><Action testID="me-login" label={t('mobile.login')} onPress={() => router.push('/login')} /></View>}
    {(resumeError || error) && <View style={{ gap: 12 }}><Copy accessibilityRole="alert">{t('mobile.resume')}</Copy><Action label={t('mobile.retry')} onPress={() => { void retrySession(); }} secondary /></View>}
    <View>
      {user && <>{link(t(user.role === 'PLAYER' ? 'mobile.assets' : 'mobile.wallet'), 'me-wallet', () => router.push('/wallet'))}<View style={styles.divider} /></>}
      {user && <>{link(t('mobile.myOrders'), 'me-orders', () => router.push(orders('buyer')))}<View style={styles.divider} /></>}
      {(user?.role === 'PLAYER' || user?.agencyAccess) && <>{link(agencyText(locale, 'agency.center'), 'me-agency', () => router.push('/agency'))}<View style={styles.divider} /></>}
      {user && user.role !== 'ADMIN' && <>{link(t(user.role === 'PLAYER' ? 'mobile.playerCenter' : 'mobile.becomePlayer'), 'me-player', () => router.push('/player'))}<View style={styles.divider} /></>}
      {user?.role === 'PLAYER' && <>{link(t('mobile.roleReceived') + ' · ' + t('mobile.tabOrders'), 'me-received-orders', () => router.push(orders('companion')))}<View style={styles.divider} /></>}
      {user && <>{link(t('mobile.community'), 'me-community', () => router.push('/community'))}<View style={styles.divider} /></>}
      {user && <>{link(t('mobile.people'), 'me-people', () => router.push('/people'))}<View style={styles.divider} /></>}
      {user && <>{link(t('mobile.settings'), 'me-settings', () => router.push('/account'))}<View style={styles.divider} /></>}
      {user && <>{link(supportCopy(locale).pageTitle, 'me-support', () => router.push('/support'))}<View style={styles.divider} /></>}
      {link(t('mobile.privacy'), 'me-privacy', () => openLegal('/privacy'))}<View style={styles.divider} />
      {link(t('mobile.terms'), 'me-terms', () => openLegal('/terms'))}
      {webError && <Copy accessibilityRole="alert" style={{ color: colors.danger }}>{t(webError)}</Copy>}
    </View>
    {user && <Action testID="me-logout" label={t('mobile.logout')} secondary onPress={() => { void api.logout().catch(() => setError(true)); }} />}
  </ScrollView></SafeAreaView>;
}
