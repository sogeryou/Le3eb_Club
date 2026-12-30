import React, { useState } from 'react';
import { FlatList, Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { Action, Avatar, BackButton, Coin, Confirm, Copy, Cover, Fade, Icon, IconButton, PageHeader, Row, Segments, Sheet, Status, Toast, styles, colors } from '../../components/ui';
import { useApp } from '../../providers/app-provider';
import { useResource } from '../../lib/use-resource';
import { api, assetUrl } from '../../lib/runtime';
import { orderErrorKey } from '../../lib/orders';
import { chatAllowed, relation, relationError } from '../../lib/social';
import { serviceCover, unitKey } from '../../lib/discovery';
import { GiftPanel } from '../../screens/gifts';
import fadeCover from '../../../assets/art/fade-cover.svg';
import type { ProfilePerson, RelationshipAction, RelationshipSnapshot } from '../../../../shared/social';
import type { ConversationSummary } from '../../../../shared/directMessages';
import type { MobileMessageKey } from '../../../../shared/mobileMessages';
import { formatDate, formatNumber, formatOrderTime, userText } from '../../lib/locale';
import type { DirectoryGame, PublicCompanion } from '../../../../shared/contracts';
import type { Post } from '../../../../shared/types';

type Tab = 'playlink' | 'service' | 'post';
const detailKeys = [['rank', 'v4.rank'], ['server', 'v4.server'], ['role', 'v4.main'], ['style', 'v4.style'], ['platform', 'v4.platform']] as const;

/** A companion's profile, as on the web (client/original/pages/CompanionProfilePage.tsx): cover, identity, three tabs and the fixed gift, chat and play keys. */
export default function CompanionDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, locale, user } = useApp();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const resource = useResource<PublicCompanion>('/api/companions/' + encodeURIComponent(id), { auth: Boolean(user) });
  const companion = resource.data;
  // A companion cannot order from, follow or message their own listing.
  const own = Boolean(user && companion?.userId === user.id);
  const person = useResource<ProfilePerson>('/api/community/people/' + encodeURIComponent(companion?.userId ?? ''), { auth: true, enabled: Boolean(user && companion?.userId) });
  const relations = useResource<RelationshipSnapshot>('/api/relationships', { auth: true, enabled: Boolean(user && !own) });
  const games = useResource<DirectoryGame[]>('/api/games', { auth: Boolean(user) });
  const services = companion?.services ?? [];
  const [chosenTab, setTab] = useState<Tab>();
  const tab: Tab = chosenTab ?? (services.length ? 'service' : 'post');
  const posts = useResource<{ items: Post[] }>('/api/community/posts?feed=latest&limit=20&author=' + encodeURIComponent(companion?.userId ?? ''), { auth: true, enabled: Boolean(user && companion?.userId && tab === 'post') });
  const [active, setActive] = useState(0);
  const [solid, setSolid] = useState(false);
  const [menu, setMenu] = useState(false);
  const [gift, setGift] = useState(false);
  const [more, setMore] = useState(false);
  const [asking, setAsking] = useState<'block' | 'unfollow'>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<MobileMessageKey>();
  const clearNotice = React.useCallback(() => setNotice(undefined), []);
  const service = services[Math.min(active, services.length - 1)];
  const state = relation(relations.data, companion?.userId ?? '');
  const order = (serviceId?: string) => router.push(user ? { pathname: '/order/confirm', params: serviceId ? { companionId: id, serviceId } : { companionId: id } } : '/login');
  const chat = () => {
    if (!user) { router.push('/login'); return; }
    setNotice(undefined);
    void api.request<ConversationSummary>('/api/conversations', { method: 'POST', body: { companionId: id } })
      .then(conversation => router.push({ pathname: '/chat/[id]', params: { id: conversation.id } }), failure => setNotice(orderErrorKey(failure)));
  };
  const change = async (action: RelationshipAction) => {
    if (!user) { router.push('/login'); return; }
    if (busy || !companion?.userId) return;
    setBusy(true); setNotice(undefined);
    try {
      relations.set(await api.request<RelationshipSnapshot>('/api/relationships', { method: 'PUT', body: { userId: companion.userId, action } }));
      setAsking(undefined); person.retry();
      if (action === 'block') router.back();
    } catch (failure) { setAsking(undefined); setNotice(relationError(failure)); } finally { setBusy(false); }
  };
  if (!companion) return <View style={[styles.page, { paddingTop: insets.top }]}><PageHeader title={t('v4.profile')} />
    <View style={{ paddingHorizontal: 16 }}>{resource.error ? <Status error retry={resource.retry} /> : <Copy style={{ paddingVertical: 32, fontSize: 14, color: colors.muted }}>{t('v4.loadingProfile')}</Copy>}</View></View>;

  const cover = serviceCover(games.data, services[0]?.name ?? companion.gameName, companion.gameId) ?? person.data?.playlinks[0]?.posterUrl ?? companion.avatarUrl;
  const canChat = !own && chatAllowed(person.data);
  const showBar = !own && (canChat || services.length > 0);
  const cardWidth = services.length > 1 ? Math.min(300, Math.round(width * 0.82)) : width - 32;
  const details = detailKeys.flatMap(([field, key]) => companion.gamePreferences?.[field] ? [[key, companion.gamePreferences[field]] as const] : []);
  const count = (value: number | undefined, label: string) => <Row style={{ minHeight: 44, gap: 4 }}><Copy style={{ fontSize: 13, fontWeight: '700' }}>{value === undefined ? '—' : formatNumber(locale, value)}</Copy><Copy style={{ fontSize: 13, color: colors.muted }}>{label}</Copy></Row>;
  const price = (value: number, unit: unknown, size: number, ink: string) => <Row style={{ gap: 4 }}><Coin size={size - 1} /><Copy style={{ fontSize: size, color: ink }}>{formatNumber(locale, value)} / {t(unitKey(unit, 'name'))}</Copy></Row>;
  const statusTag = companion.availability === 'ONLINE' ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: '#00D492' }} />
    : companion.availability === 'BUSY' ? <Icon name="circle-minus" size={14} color={colors.red} /> : <View style={{ width: 10, height: 10, borderRadius: 5, borderWidth: 2.5, borderColor: colors.faint }} />;
  const tabs: (readonly [Tab, string])[] = [['playlink', t('v4.tabPlaylink')], ...(services.length ? [['service', t('v4.tabService')] as const] : []), ['post', t('v4.tabPost')]];
  const playlinks = person.data?.playlinks ?? [];
  const tile = Math.floor((width - 32 - 10) / 2);
  const menuItem = (icon: 'flag' | 'ban', label: string, ink: string, testID: string, onPress: () => void) => <Pressable accessibilityRole="button" accessibilityLabel={label} testID={testID} onPress={() => { setMenu(false); onPress(); }}
    style={({ pressed }) => ({ minHeight: 44, borderRadius: 12, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: pressed ? colors.surface3 : 'transparent' })}>
    <Icon name={icon} size={18} color={ink === colors.text ? colors.muted : ink} /><Copy style={{ fontSize: 14, fontWeight: '600', color: ink }}>{label}</Copy></Pressable>;

  return <View style={styles.page}>
    <ScrollView testID="companion-screen" contentContainerStyle={{ paddingBottom: showBar ? 24 : 40 + insets.bottom }} scrollEventThrottle={32}
      onScroll={(event: NativeSyntheticEvent<NativeScrollEvent>) => { const next = event.nativeEvent.contentOffset.y > 150; if (next !== solid) setSolid(next); }}>
      <View style={{ height: 140 + insets.top, backgroundColor: colors.card }}><Cover uri={cover} style={StyleSheet.absoluteFill} /><Image source={fadeCover} contentFit="fill" style={StyleSheet.absoluteFill} /></View>
      <View style={{ marginTop: -46, paddingHorizontal: 16 }}>
        <Row style={{ alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 }}>
          <Avatar uri={companion.avatarUrl} size={96} style={{ borderWidth: 4, borderColor: colors.bg }} />
          {!own && companion.userId && !state.blocked ? <Pressable accessibilityRole="button" testID="relation-follow" disabled={busy} accessibilityLabel={t(state.following ? 'v4.following' : state.followsMe ? 'mobile.followBack' : 'mobile.follow')}
            onPress={() => { if (state.following) setAsking('unfollow'); else void change('follow'); }}
            style={{ minHeight: 44, minWidth: 92, borderRadius: 22, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: state.following ? colors.border : colors.brand, opacity: busy ? 0.6 : 1 }}>
            <Copy style={{ fontSize: 14, fontWeight: '700', color: '#FFFFFF' }}>{t(state.following ? 'v4.following' : state.followsMe ? 'mobile.followBack' : 'mobile.follow')}</Copy></Pressable> : null}
        </Row>
        <Copy accessibilityRole="header" style={{ marginTop: 10, fontSize: 22, fontWeight: '800', lineHeight: 28, letterSpacing: -0.55 }}>{companion.displayName}</Copy>
        <Row style={{ minHeight: 32 }}><Copy selectable style={{ fontSize: 13, color: colors.muted, writingDirection: 'ltr' }}>{t('v4.idLabel')} {companion.id.slice(0, 8)}</Copy></Row>
        <Row style={{ gap: 16, marginVertical: -6 }}>{count(person.data?.followers, t('v4.profileFollowers'))}{count(person.data?.following, t('v4.profileFollowing'))}</Row>
        <Row style={{ marginTop: 6, gap: 6 }}>{statusTag}<Copy style={{ fontSize: 13, color: colors.muted }}>{t(companion.availability === 'ONLINE' ? 'mobile.online' : companion.availability === 'BUSY' ? 'mobile.busy' : 'mobile.offline')}</Copy></Row>
        {person.data?.bio ? <Copy style={{ marginTop: 10, marginBottom: 4, lineHeight: 21 }}>{userText(person.data.bio)}</Copy> : null}
      </View>
      <View style={{ marginTop: 8, paddingHorizontal: 16 }}><Segments value={tab} onChange={setTab} options={tabs} /></View>

      {tab === 'service' && service && <View style={{ paddingTop: 14 }}>
        <FlatList horizontal showsHorizontalScrollIndicator={false} data={services} keyExtractor={item => item.id} scrollEnabled={services.length > 1} contentContainerStyle={{ gap: 12, paddingHorizontal: 16 }} snapToInterval={cardWidth + 12} decelerationRate="fast" scrollEventThrottle={32}
          onScroll={event => setActive(Math.max(0, Math.min(services.length - 1, Math.round(Math.abs(event.nativeEvent.contentOffset.x) / (cardWidth + 12)))))}
          renderItem={({ item }) => <View style={{ width: cardWidth, aspectRatio: 16 / 9, borderRadius: 16, overflow: 'hidden', backgroundColor: colors.card }}>
            <Cover uri={serviceCover(games.data, item.name, companion.gameId)} style={StyleSheet.absoluteFill} /><Fade />
            <View style={{ position: 'absolute', left: 14, right: 14, bottom: 14, gap: 2 }}><Copy numberOfLines={2} style={{ fontSize: 20, fontWeight: '700', lineHeight: 25 }}>{item.name}</Copy>
              <Row style={{ gap: 6, flexWrap: 'wrap' }}>{companion.rating ? <><Copy style={{ fontSize: 13, color: colors.gold }}>★</Copy><Copy style={{ fontSize: 13 }}>{companion.rating.toFixed(1)}</Copy><Copy style={{ fontSize: 13 }}>·</Copy></> : null}
                <Copy style={{ fontSize: 13 }}>{formatNumber(locale, companion.completedOrderCount)} {t('v4.ordersCount')}</Copy><Copy style={{ fontSize: 13 }}>·</Copy>{price(item.unitPrice, item.unit, 13, colors.text)}</Row></View></View>} />
        {services.length > 1 && <Row style={{ justifyContent: 'center', gap: 6, paddingTop: 10 }}>{services.map((item, index) => <View key={item.id} style={{ height: 6, width: index === active ? 18 : 6, borderRadius: 3, backgroundColor: index === active ? colors.brand : colors.surface3 }} />)}</Row>}
        <View style={{ paddingHorizontal: 16 }}>
          {companion.intro ? <Copy style={{ marginTop: 12, lineHeight: 21 }}>{userText(companion.intro)}</Copy> : null}
          {(more ? details : details.slice(0, 2)).map(([key, value], index) => <View key={key}>{index > 0 && <View style={styles.divider} />}<Row style={{ justifyContent: 'space-between', gap: 12, paddingVertical: 10 }}><Copy style={{ fontSize: 14, color: colors.muted }}>{t(key)}</Copy><Copy style={{ flexShrink: 1, fontSize: 14 }}>{value}</Copy></Row></View>)}
          {details.length > 2 && <Pressable accessibilityRole="button" onPress={() => setMore(!more)} style={{ minHeight: 44, justifyContent: 'center' }}><Copy style={{ fontSize: 14, fontWeight: '600', color: colors.accent }}>{t(more ? 'v4.viewLess' : 'v4.viewMore')}</Copy></Pressable>}
          <Copy style={{ paddingTop: 16, paddingBottom: 4, fontSize: 13, fontWeight: '600', color: colors.muted }}>{t('v4.serviceTypes')}</Copy>
          <Pressable accessibilityRole="button" accessibilityLabel={service.name} testID={'order-service-' + service.id} disabled={own} onPress={() => order(service.id)}>
            <Row style={{ minHeight: 54, paddingVertical: 8, gap: 12 }}><View style={{ flex: 1 }}><Copy numberOfLines={1} style={{ fontWeight: '600' }}>{service.name}</Copy>{price(service.unitPrice, service.unit, 13.5, colors.muted)}</View>
              {!own && <Icon name="chevron-right" size={18} color={colors.faint} flip />}</Row></Pressable>
          <Copy accessibilityRole="header" style={{ paddingTop: 16, paddingBottom: 6, fontSize: 17, fontWeight: '700' }}>{t('v4.userReviews')}</Copy>
          {!companion.reviews?.length && <Copy style={{ paddingVertical: 16, fontSize: 14, color: colors.muted }}>{t('mobile.emptyReviews')}</Copy>}
          {companion.reviews?.map((review, index) => <View key={review.id}>{index > 0 && <View style={styles.divider} />}<View style={{ paddingVertical: 12, gap: 6 }}>
            <Row style={{ gap: 10 }}><Avatar uri={review.avatarUrl} size={36} /><View style={{ flex: 1 }}><Copy numberOfLines={1} style={{ fontSize: 14, fontWeight: '600' }}>{review.displayName ?? '—'}</Copy><Copy style={{ fontSize: 12, color: colors.faint }}>{formatDate(locale, review.createdAt)}</Copy></View>
              <Copy style={{ fontSize: 13, color: colors.gold }}>★ {formatNumber(locale, review.rating)}</Copy></Row>
            {review.content ? <Copy style={{ lineHeight: 21 }}>{review.content}</Copy> : null}</View></View>)}
        </View>
      </View>}

      {tab === 'playlink' && <View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
        {!user ? <Copy style={{ paddingVertical: 40, fontSize: 14, color: colors.muted, textAlign: 'center' }}>{t('mobile.signInRequired')}</Copy>
          : !person.data ? <Status loading={person.loading} error={person.error} retry={person.retry} />
          : !playlinks.length ? <Copy testID="playlinks-empty" style={{ paddingVertical: 40, fontSize: 14, color: colors.muted, textAlign: 'center' }}>{t('v4.noPlaylinks')}</Copy>
          : <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>{playlinks.map(link => <View key={link.id} style={{ width: tile, height: Math.round(tile * 5 / 4), borderRadius: 14, overflow: 'hidden' }}>
            <Cover uri={link.posterUrl} style={StyleSheet.absoluteFill} /><Fade />
            <View style={{ position: 'absolute', left: 10, right: 10, bottom: 10 }}><Copy numberOfLines={1} style={{ fontSize: 12, opacity: 0.8 }}>{link.gameName}</Copy>
              <Copy numberOfLines={2} style={{ marginTop: 2, fontSize: 17, fontWeight: '700', lineHeight: 21 }}>{link.nickname ?? ''}</Copy>
              <Copy numberOfLines={1} style={{ marginTop: 2, fontSize: 11.5, fontWeight: '600', opacity: 0.8 }}>{[link.rank, link.server, link.role, link.platform, link.style].filter(Boolean).slice(0, 2).join(' · ')}</Copy></View></View>)}</View>}
      </View>}

      {tab === 'post' && <View style={{ paddingHorizontal: 16 }}>
        {!user ? <Copy style={{ paddingVertical: 40, fontSize: 14, color: colors.muted, textAlign: 'center' }}>{t('mobile.signInRequired')}</Copy>
          : posts.error && !posts.data ? <Status error retry={posts.retry} />
          : !posts.data ? <Copy style={{ paddingVertical: 40, fontSize: 14, color: colors.muted, textAlign: 'center' }}>{t('mobile.loading')}</Copy>
          : !posts.data.items.length ? <Copy testID="profile-posts-empty" style={{ paddingVertical: 40, fontSize: 14, color: colors.muted, textAlign: 'center' }}>{t('v4.noPosts')}</Copy>
          : posts.data.items.map((post, index) => <View key={post.id}>{index > 0 && <View style={styles.divider} />}
            <Pressable accessibilityRole="button" accessibilityLabel={post.content} testID={'profile-post-' + post.id} onPress={() => router.push({ pathname: '/community/[id]', params: { id: post.id } })} style={{ paddingVertical: 14, gap: 10 }}>
              <Row style={{ gap: 10 }}><Avatar uri={post.userAvatar} size={36} /><View style={{ flex: 1 }}><Copy numberOfLines={1} style={{ fontSize: 14, fontWeight: '600' }}>{post.userName}</Copy><Copy style={{ fontSize: 12, color: colors.faint, writingDirection: 'ltr' }}>{formatOrderTime(post.timestamp)}</Copy></View></Row>
              {post.content ? <Copy numberOfLines={3}>{post.content}</Copy> : null}
              {post.images?.length ? <Row style={{ gap: 8 }}>{post.images.slice(0, 2).map(path => <Image key={path} source={{ uri: assetUrl(path), headers: api.authHeaders() }} contentFit="cover" style={{ flex: 1, aspectRatio: 16 / 9, borderRadius: 12, backgroundColor: colors.card }} />)}</Row> : null}
            </Pressable></View>)}
      </View>}
    </ScrollView>

    <Row style={{ position: 'absolute', top: 0, left: 0, right: 0, paddingTop: insets.top, height: 52 + insets.top, paddingHorizontal: 4, gap: 6, backgroundColor: solid ? colors.bg : 'transparent', borderBottomWidth: solid ? 1 : 0, borderBottomColor: colors.line }}>
      <BackButton color="#FFFFFF" style={solid ? undefined : { backgroundColor: 'rgba(0,0,0,0.3)' }} />
      <Copy numberOfLines={1} style={{ flex: 1, fontSize: 18, fontWeight: '700', opacity: solid ? 1 : 0 }}>{companion.displayName}</Copy>
      {own ? <IconButton name="pen" size={20} color="#FFFFFF" label={t('mobile.editProfile')} testID="companion-edit" onPress={() => router.push('/account/profile')} style={solid ? undefined : { backgroundColor: 'rgba(0,0,0,0.3)' }} />
        : user && companion.userId ? <IconButton name="more" color="#FFFFFF" label={t('v4.more')} testID="companion-more" onPress={() => setMenu(true)} style={solid ? undefined : { backgroundColor: 'rgba(0,0,0,0.3)' }} /> : null}
    </Row>

    {showBar && <Row style={{ gap: 10, paddingHorizontal: 16, paddingTop: 10, paddingBottom: Math.max(16, insets.bottom), borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.bg }}>
      {services.length > 0 && <Pressable accessibilityRole="button" accessibilityLabel={t('v4.sendGift')} testID="companion-gift" onPress={() => { if (user) setGift(true); else router.push('/login'); }}
        style={{ width: 48, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brandSoft }}><Icon name="gift" size={23} color={colors.accent} /></Pressable>}
      {canChat && <View style={{ flex: 1 }}><Action testID="companion-chat" secondary icon="message" label={t('v4.chat')} onPress={chat} /></View>}
      {services.length > 0 && <View style={{ flex: 1 }}><Action testID="companion-play" icon="play" label={t('v4.play')} onPress={() => order(service?.id)} /></View>}
    </Row>}

    <Modal visible={menu} transparent animationType="fade" statusBarTranslucent onRequestClose={() => setMenu(false)}>
      <Pressable accessibilityLabel="" style={{ flex: 1 }} onPress={() => setMenu(false)}>
        <View style={{ position: 'absolute', top: insets.top + 48, end: 4, width: 176, padding: 6, borderRadius: 16, backgroundColor: colors.sheetRow }}>
          {menuItem('flag', t('mobile.report'), colors.text, 'companion-report', () => router.push({ pathname: '/report', params: { targetType: companion.userId ? 'USER' : 'COMPANION', targetId: companion.userId ?? companion.id, name: companion.displayName } }))}
          {menuItem('ban', t(state.blocked ? 'mobile.unblock' : 'mobile.block'), colors.red, 'relation-block', () => { if (state.blocked) void change('unblock'); else setAsking('block'); })}
        </View></Pressable></Modal>
    <Toast text={notice && t(notice)} onDone={clearNotice} />
    <Confirm open={asking === 'block'} id="relation-block" danger title={t('v4.blockTitle')} text={t('mobile.blockNote')} yes={t('mobile.block')} no={t('mobile.cancel')} busy={busy} onYes={() => { void change('block'); }} onNo={() => setAsking(undefined)} />
    <Confirm open={asking === 'unfollow'} id="relation-unfollow" title={t('v4.unfollowAsk').replace('{0}', companion.displayName)} yes={t('mobile.unfollow')} no={t('mobile.cancel')} busy={busy} onYes={() => { void change('unfollow'); }} onNo={() => setAsking(undefined)} />
    <Sheet open={gift} onClose={() => setGift(false)} testID="companion-gift-sheet"><GiftPanel companionId={id} onSent={() => setGift(false)} onClose={() => setGift(false)} /></Sheet>
  </View>;
}
