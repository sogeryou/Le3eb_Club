import React, { useCallback, useState } from 'react';
import { Platform, Pressable, Share, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Action, Avatar, Copy, Input, Row, Status, TextLink, styles, colors } from '../components/ui';
import { useApp } from '../providers/app-provider';
import { api } from '../lib/runtime';
import { useResource } from '../lib/use-resource';
import { webDestination } from '../lib/config';
import { formatOrderTime, userText } from '../lib/locale';
import { appealLimit, appealReady, appealStale, communityError, moderationState, postsPath, shareLink, socialTarget } from '../lib/community';
import { Choice } from './support';
import { moderationCopy } from '../../../shared/moderationCopy';
import type { ContentModerationView } from '../../../shared/moderation';
import type { SocialNotification } from '../../../shared/social';
import type { DirectoryGame } from '../../../shared/contracts';
import type { Post } from '../../../shared/types';
import type { MobileMessageKey } from '../../../shared/mobileMessages';

const small = [styles.muted, { fontSize: 13 }];

/** Shown to the author only: why the content was removed, one appeal per removal, and the result. */
export function ModerationNotice({ view, comment, postId, targetId, onChanged }: { view?: ContentModerationView; comment?: boolean; postId: string; targetId: string; onChanged: () => void }) {
  const { locale } = useApp();
  const copy = moderationCopy(locale);
  const state = moderationState(view);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!state || !view) return null;
  const id = 'moderation-' + targetId;
  const appeal = state.appeal;
  const submit = async () => {
    if (busy || !appealReady(reason)) return;
    setBusy(true); setFailed(false);
    try {
      await api.request('/api/community/appeals', { method: 'POST', body: { targetType: comment ? 'COMMUNITY_COMMENT' : 'COMMUNITY_POST', targetId, postId, reason: reason.trim() } });
      setOpen(false); setReason(''); onChanged();
    } catch (failure) { if (appealStale(failure)) { setOpen(false); onChanged(); } else setFailed(true); } finally { setBusy(false); }
  };
  const result = appeal && <View style={{ gap: 4 }}>
    <Copy testID={id + '-appeal'} style={{ fontWeight: '700' }}>{appeal.status === 'PENDING' ? copy.appealStatusPending : appeal.status === 'APPROVED' ? copy.appealStatusApproved : copy.appealStatusRejected}</Copy>
    <Copy style={small}>{copy.appealYourReason}: {userText(appeal.reason)}</Copy>
    {appeal.reviewNote ? <Copy style={small}>{copy.appealReviewNoteLabel}: {userText(appeal.reviewNote)}</Copy> : null}
    <Copy style={[small, { writingDirection: 'ltr' }]}>{formatOrderTime(appeal.reviewedAt ?? appeal.createdAt)}</Copy>
  </View>;
  if (state.restored) return <View testID={id} style={{ borderStartWidth: 2, borderStartColor: colors.brand, paddingStart: 12, gap: 6 }}>
    <Copy style={{ fontWeight: '700' }}>{copy.restoredBadge}</Copy><Copy style={small}>{copy.restoredHint}</Copy>{result}</View>;
  return <View testID={id} style={{ borderStartWidth: 2, borderStartColor: colors.danger, paddingStart: 12, gap: 8 }}>
    <Copy accessibilityRole="alert" style={{ fontWeight: '700', color: colors.danger }}>{comment ? copy.commentRemovedTitle : copy.postRemovedTitle}</Copy>
    <Copy style={small}>{comment ? copy.commentRemovedDescription : copy.postRemovedDescription}</Copy>
    <Copy>{copy.reasonLabel}: {copy.takedownReasons[view.reasonCode ?? 'OTHER']}</Copy>
    {view.supportNote ? <Copy>{copy.supportNoteLabel}: {userText(view.supportNote)}</Copy> : null}
    {view.takenDownAt ? <Copy style={[small, { writingDirection: 'ltr' }]}>{formatOrderTime(view.takenDownAt)}</Copy> : null}
    {result}
    {state.canAppeal && !open && <View style={{ alignItems: 'flex-start' }}><TextLink testID={id + '-appeal-open'} label={copy.submitAppeal} onPress={() => setOpen(true)} /></View>}
    {state.canAppeal && open && <View style={{ gap: 10 }}>
      <Copy style={small}>{copy.appealDialogHint}</Copy>
      <Input testID={id + '-appeal-reason'} accessibilityLabel={copy.appealReasonLabel} placeholder={copy.appealReasonPlaceholder} value={reason} onChangeText={setReason} maxLength={appealLimit} multiline style={{ minHeight: 100, textAlignVertical: 'top' }} />
      {failed && <Copy accessibilityRole="alert" style={{ color: colors.danger }}>{copy.appealError}</Copy>}
      <Action testID={id + '-appeal-send'} label={busy ? copy.appealSubmitting : copy.appealSubmitAction} disabled={busy || !appealReady(reason)} onPress={() => { void submit(); }} />
      <View style={{ alignItems: 'center' }}><TextLink testID={id + '-appeal-cancel'} label={copy.appealCancel} disabled={busy} onPress={() => setOpen(false)} /></View>
    </View>}
    <Copy style={small}>{comment ? copy.originalCommentLabel : copy.originalPostLabel}</Copy>
  </View>;
}

/** Choose a game, or none. `none` is the label for no game: "All games" on the feed, "General" on a new post. */
export function GamePicker({ id, value, none, onChange }: { id: string; value: string | null; none: string; onChange: (gameId: string | null) => void }) {
  const { t } = useApp();
  const games = useResource<DirectoryGame[]>('/api/games', { auth: true });
  const [open, setOpen] = useState(false);
  const current = value ? games.data?.find(game => game.id === value)?.name ?? value : none;
  return <View style={{ gap: 10 }}>
    <Pressable testID={id} accessibilityRole="button" accessibilityLabel={t('mobile.selectGame')} accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={{ minHeight: 44, justifyContent: 'center' }}>
      <Row style={{ gap: 8 }}><Copy style={styles.muted}>{t('mobile.gameLabel')}</Copy><Copy style={{ color: colors.accent, fontWeight: '700' }}>{current}</Copy></Row></Pressable>
    {open && (games.data ? <Choice id={id + '-option'} value={value ?? ''} onChange={key => { onChange(key || null); setOpen(false); }}
      options={[['', none] as const, ...[...games.data].sort((a, b) => a.name.localeCompare(b.name)).map(game => [game.id, game.name] as const)]} />
      : <Status loading={games.loading} error={games.error} retry={games.retry} />)}
  </View>;
}

/** Favourite and share, under a post that is still shown to everyone. */
export function PostTools({ post, onChange, onFail }: { post: Post; onChange: (next: Post) => void; onFail: (key: MobileMessageKey | undefined) => void }) {
  const { t } = useApp();
  const [busy, setBusy] = useState(false);
  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true); onFail(undefined);
    try { await action(); } catch (failure) { onFail(communityError(failure)); } finally { setBusy(false); }
  };
  const favorite = () => run(async () => {
    const next = await api.request<{ isFavorited: boolean }>(`${postsPath}/${post.id}/favorite`, { method: 'PUT', body: { favorited: !post.isFavorited } });
    onChange({ ...post, isFavorited: next.isFavorited });
  });
  const share = () => run(async () => {
    const { url: path } = await api.request<{ url: string }>(`${postsPath}/${post.id}/share`);
    const url = shareLink(webDestination(process.env.EXPO_PUBLIC_WEB_URL, __DEV__, api.origin, '/'), path);
    if (!url) throw new Error('MOBILE_WEB_UNAVAILABLE');
    await Share.share(Platform.OS === 'ios' ? { url } : { message: url });
  });
  return <Row style={{ gap: 18 }}>
    <TextLink testID={'post-favorite-' + post.id} disabled={busy} label={t(post.isFavorited ? 'mobile.unfavorite' : 'mobile.favorite')} onPress={() => { void favorite(); }} />
    <TextLink testID={'post-share-' + post.id} disabled={busy} label={t('mobile.share')} onPress={() => { void share(); }} />
  </Row>;
}

/** Likes, comments, replies and new followers. Opening a row marks it read. */
export function SocialNotifications() {
  const { t } = useApp();
  const { data, loading, error, retry, set } = useResource<SocialNotification[]>('/api/community/notifications', { auth: true });
  const [failed, setFailed] = useState(false);
  useFocusEffect(useCallback(() => { retry(); }, [retry]));
  const read = async (event?: SocialNotification) => {
    setFailed(false);
    try {
      if (!event || !event.read) {
        await api.request('/api/community/notifications/read', { method: 'PUT', body: event ? { id: event.id } : {} });
        if (data) set(data.map(row => !event || row.id === event.id ? { ...row, read: true } : row));
      }
      const target = event && socialTarget(event);
      if (target) router.push(target);
    } catch { setFailed(true); }
  };
  if (!data) return <View style={{ paddingHorizontal: 22 }}><Status loading={loading} error={error} retry={retry} /></View>;
  return <View testID="social-screen" style={{ paddingHorizontal: 22, paddingBottom: 32 }}>
    {data.some(row => !row.read) && <Pressable accessibilityRole="button" testID="social-read-all" onPress={() => { void read(); }} style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'flex-end' }}>
      <Copy style={{ color: colors.accent, fontSize: 13, fontWeight: '700' }}>{t('mobile.markAllRead')}</Copy></Pressable>}
    {failed && <Copy accessibilityRole="alert" style={{ color: colors.danger }}>{t('mobile.error')}</Copy>}
    {!data.length && <View style={styles.status}><Copy testID="social-empty">{t('mobile.socialEmpty')}</Copy></View>}
    {data.map((event, index) => <View key={event.id}>{index > 0 && <View style={styles.divider} />}
      <Pressable accessibilityRole="button" testID={'social-' + event.id} onPress={() => { void read(event); }} style={({ pressed }) => ({ paddingVertical: 14, opacity: pressed ? 0.7 : 1 })}>
        <Row style={{ gap: 12 }}><Avatar uri={event.actor?.avatarUrl} size={44} />
          <View style={{ flex: 1, gap: 4 }}>
            <Copy style={{ fontWeight: event.read ? '500' : '700', lineHeight: 22 }}>{event.actor ? userText(event.actor.name) + ' ' + t(`mobile.social.${event.kind}`) : t('mobile.socialUnavailable')}</Copy>
            <Copy style={{ fontSize: 12, color: colors.muted, writingDirection: 'ltr' }}>{formatOrderTime(event.timestamp)}</Copy></View>
          <View accessibilityLabel={event.read ? undefined : t('mobile.unread')} style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: event.read ? 'transparent' : colors.brand }} /></Row>
      </Pressable></View>)}
  </View>;
}
