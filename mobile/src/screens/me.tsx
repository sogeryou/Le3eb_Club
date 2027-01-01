import React, { useCallback } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect, type Href } from 'expo-router';
import { Action, Avatar, Coin, Copy, Icon, ListRow, Row, Sheet, TabTitle, Toast, styles, colors } from '../components/ui';
import { useApp } from '../providers/app-provider';
import { api } from '../lib/runtime';
import { useResource } from '../lib/use-resource';
import { formatNumber } from '../lib/locale';
import { walletDisplay, type WalletBalance } from '../lib/wallet';
import { agencyText } from '../lib/agency';
import type { RelationshipSnapshot } from '../../../shared/social';
import type { MobileMessageKey } from '../../../shared/mobileMessages';

type Presence = 'ONLINE' | 'OFFLINE' | 'PLAYING' | 'RESTING';
type OwnListing = { id: string; availability: 'ONLINE' | 'OFFLINE' | 'BUSY' } | null;
const presenceKeys: Record<Presence, MobileMessageKey> = { ONLINE: 'mobile.online', OFFLINE: 'mobile.offline', PLAYING: 'v4.playing', RESTING: 'v4.resting' };
function PresenceMark({ value }: { value: Presence }) {
  if (value === 'PLAYING') return <Icon name="gamepad" size={14} color="#00BCFF" />;
  if (value === 'RESTING') return <Icon name="moon" size={14} color={colors.warn} />;
  return <View style={[{ width: 9, height: 9, borderRadius: 5 }, value === 'ONLINE' ? { backgroundColor: colors.ok } : { borderWidth: 2, borderColor: colors.faint }]} />;
}

/** The Me tab, as on the web (client/original/pages/MePage.tsx): the profile row with the status chip, the follow counts and two groups of rows. */
export default function Me() {
  const { t, locale, user, resumeError, retrySession } = useApp();
  const signedIn = Boolean(user);
  const wallet = useResource<WalletBalance>('/api/wallet/balance', { auth: true, enabled: signedIn });
  const relations = useResource<RelationshipSnapshot>('/api/relationships', { auth: true, enabled: signedIn });
  const listing = useResource<OwnListing>('/api/companions/me', { auth: true, enabled: user?.role === 'PLAYER' });
  const [sheet, setSheet] = React.useState(false);
  const [notice, setNotice] = React.useState<MobileMessageKey>();
  const clearNotice = React.useCallback(() => setNotice(undefined), []);
  const refreshWallet = wallet.retry, refreshRelations = relations.retry;
  useFocusEffect(useCallback(() => { if (signedIn) { refreshWallet(); refreshRelations(); } }, [signedIn, refreshWallet, refreshRelations]));
  const presence: Presence = listing.data?.availability === 'BUSY' ? 'PLAYING' : listing.data?.availability ?? 'OFFLINE';
  const choose = (value: Presence) => {
    setSheet(false); setNotice(undefined);
    // As on the web: only a companion has a status to change, and "Resting" is not offered by the server yet.
    if (!listing.data || value === 'RESTING') { setNotice('v4.notAvailableYet'); return; }
    void api.request<NonNullable<OwnListing>>('/api/companions/' + encodeURIComponent(listing.data.id) + '/availability', { method: 'PATCH', body: { availability: value === 'PLAYING' ? 'BUSY' : value } })
      .then(saved => listing.set(saved), () => setNotice('mobile.error'));
  };
  const open = (path: Href) => () => router.push(signedIn ? path : '/login');
  const openProfile = () => router.push(signedIn ? '/account/profile' : '/login');
  const money = walletDisplay(wallet.data);
  const people = (tab: 'followers' | 'following', count: number, label: string) => <Pressable accessibilityRole="button" testID={'me-' + tab} onPress={() => router.push({ pathname: '/people', params: { tab } })} style={{ minHeight: 44, minWidth: 44, marginVertical: -12, justifyContent: 'center' }}>
    <Copy style={{ fontSize: 13, color: colors.muted }}><Copy style={{ fontSize: 13, fontWeight: '700' }}>{formatNumber(locale, count)}</Copy> {label}</Copy></Pressable>;
  return <SafeAreaView edges={['top']} style={styles.page}><TabTitle title={t('mobile.me')} />
    <ScrollView testID="me-screen" contentContainerStyle={{ paddingBottom: 20 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={t('v4.myProfile')} testID="me-profile" onPress={openProfile}>
        <Row style={{ gap: 12, paddingHorizontal: 16, paddingTop: 6, paddingBottom: 10 }}>
          <Avatar uri={user?.avatarUrl} size={68} />
          <View style={{ flex: 1 }}>
            <Row style={{ gap: 8 }}><Copy numberOfLines={1} style={{ flexShrink: 1, fontSize: 19, fontWeight: '600', lineHeight: 24 }}>{user?.username ?? t('v4.guest')}</Copy>
              {!signedIn && <Pressable accessibilityRole="button" testID="me-login" onPress={() => router.push('/login')} style={{ minHeight: 44, justifyContent: 'center' }}><Copy style={{ fontSize: 14, fontWeight: '700', color: colors.accent }}>{t('v4.loginSignup')}</Copy></Pressable>}</Row>
            <Row style={{ marginTop: 4, gap: 8 }}>
              <Copy numberOfLines={1} style={{ flexShrink: 1, fontSize: 13.5, color: colors.muted, writingDirection: 'ltr' }}>{t('v4.idLabel')} {user?.id ?? '—'}</Copy>
              <Pressable accessibilityRole="button" accessibilityLabel={t('v4.adjustStatus')} testID="me-status" onPress={() => { if (signedIn) setSheet(true); else router.push('/login'); }} style={{ minHeight: 44, minWidth: 44, marginVertical: -9, justifyContent: 'center' }}>
                <Row style={{ height: 26, borderRadius: 13, paddingHorizontal: 10, gap: 6, backgroundColor: colors.card }}><PresenceMark value={presence} /><Copy style={{ fontSize: 12.5, fontWeight: '600', color: colors.muted }}>{t(presenceKeys[presence])}</Copy><Icon name="chevron-down" size={14} color={colors.muted} /></Row></Pressable>
            </Row>
          </View>
          <Icon name="chevron-right" size={18} color={colors.faint} flip />
        </Row></Pressable>
      {signedIn && <Row style={{ gap: 18, paddingHorizontal: 16, paddingBottom: 6, flexWrap: 'wrap' }}>
        {people('followers', relations.data?.followers.length ?? 0, t('v4.followers'))}{people('following', relations.data?.following.length ?? 0, t('v4.followingCount'))}</Row>}
      {resumeError && <View style={{ gap: 12, paddingHorizontal: 16, paddingVertical: 8 }}><Copy accessibilityRole="alert" style={{ color: colors.muted }}>{t('mobile.resume')}</Copy>{resumeError && <Action label={t('mobile.retry')} onPress={() => { void retrySession(); }} secondary />}</View>}

      <View style={{ marginTop: 8 }}>
        <ListRow first icon="row-wallet" label={t('v4.walletBalance')} testID="me-wallet" onPress={open('/wallet')} value={<Row style={{ gap: 8 }}>
          <Row style={{ gap: 4 }}><Coin size={14} /><Copy style={{ fontWeight: '700' }}>{formatNumber(locale, money.available)}</Copy></Row>
          {money.debt > 0 && <Copy style={{ fontSize: 12, fontWeight: '600', color: '#FFA1AD' }}>{t('v4.refundDebt')}: {formatNumber(locale, money.debt)}</Copy>}
          {user?.role === 'PLAYER' && <Row style={{ gap: 4 }}><Icon name="gem" size={14} color="#00BCFF" /><Copy style={{ fontWeight: '700', color: '#00BCFF' }}>{formatNumber(locale, wallet.data?.diamondAvailable ?? 0)}</Copy></Row>}</Row>} />
        <ListRow icon="row-file" label={t('v4.purchaseHistory')} testID="me-orders" onPress={open({ pathname: '/orders', params: { role: 'buyer' } })} />
        <ListRow icon="row-bookmark" label={t('v4.myFavourites')} testID="me-favorites" onPress={open('/community/favorites')} />
        {user?.role === 'PLAYER' ? <ListRow icon="row-chart" label={t('mobile.playerCenter')} testID="me-player" onPress={open('/player')} />
          : user?.role !== 'ADMIN' ? <ListRow icon="row-zap" iconColor={colors.accent} label={t('v4.becomePlayer')} detail={t('v4.earnDiamonds')} testID="me-player" onPress={open('/player')} /> : null}
        {user?.role === 'PLAYER' && <ListRow icon="row-file" label={t('mobile.roleReceived') + ' · ' + t('mobile.tabOrders')} testID="me-received-orders" onPress={open({ pathname: '/orders', params: { role: 'companion' } })} />}
        <ListRow icon="row-users" label={agencyText(locale, 'agency.center')} testID="me-agency" onPress={open('/agency')} />
      </View>
      <View style={{ marginTop: 14 }}>
        <ListRow first icon="row-gear" label={t('mobile.settings')} testID="me-settings" onPress={() => router.push('/account')} />
        <ListRow icon="row-ban" iconColor={colors.red} label={t('v4.blacklist')} testID="me-blocked" onPress={open({ pathname: '/people', params: { tab: 'blocked' } })} />
        <ListRow icon="row-flag" label={t('v4.myReports')} testID="me-reports" onPress={open('/reports')} />
        <ListRow icon="row-help" label={t('v4.feedback')} testID="me-support" onPress={open('/support')} />
      </View>
    </ScrollView>
    <Toast tabs text={notice && t(notice)} onDone={clearNotice} />
    <Sheet open={sheet} title={t('v4.adjustStatus')} onClose={() => setSheet(false)} testID="me-status-sheet">
      {(['ONLINE', 'OFFLINE', 'PLAYING', 'RESTING'] as const).map((value, index) => <ListRow key={value} first={index === 0} chevron={false} label={t(presenceKeys[value])} testID={'me-status-' + value} onPress={() => choose(value)}
        start={<View style={{ width: 16, alignItems: 'center' }}><PresenceMark value={value} /></View>} value={presence === value ? <Icon name="check" color={colors.accent} /> : undefined} />)}
      <View style={{ paddingHorizontal: 16, paddingTop: 12 }}><Action testID="me-status-cancel" secondary label={t('mobile.cancel')} onPress={() => setSheet(false)} /></View>
    </Sheet>
  </SafeAreaView>;
}
