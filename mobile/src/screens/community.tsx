import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import * as Crypto from 'expo-crypto';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Action, Ask, Avatar, Copy, Input, PageHeader, Row, Segments, SignInPrompt, Status, TextLink, styles, colors } from '../components/ui';
import { useApp } from '../providers/app-provider';
import { api } from '../lib/runtime';
import { useResource } from '../lib/use-resource';
import { formatNumber, formatOrderTime, userText } from '../lib/locale';
import { pickImage } from '../lib/pick-image';
import { canAddImage, commentReady, communityError, favoritesPath, feedPath, flatComments, postProblem, postsPath, reportable, takenDown, type Feed, type PickedFile, type PostPage } from '../lib/community';
import { GamePicker, ModerationNotice, PostTools } from './community-more';
import { Choice } from './support';
import { agencyText } from '../lib/agency';
import { communityCommentLimit, communityPostLimit } from '../../../shared/community';
import { communityReportReasons, type CommunityReportReason } from '../../../shared/social';
import type { Post, PostComment } from '../../../shared/types';
import type { MobileMessageKey } from '../../../shared/mobileMessages';

const small = [styles.muted, { fontSize: 13 }];

function Pictures({ post }: { post: Post }) {
  if (!post.images?.length) return null;
  const size = post.images.length === 1 ? 220 : 104;
  return <Row style={{ flexWrap: 'wrap', gap: 6 }}>{post.images.map(path => <Image key={path} source={{ uri: api.origin + path, headers: api.authHeaders() }} contentFit="cover"
    style={{ width: size, height: size, borderRadius: 12, backgroundColor: colors.border }} />)}</Row>;
}

function Author({ name, avatar, time }: { name: string; avatar: string; time: number }) {
  const { t } = useApp();
  return <Row style={{ gap: 10 }}><Avatar uri={avatar || null} size={36} /><View style={{ flex: 1 }}><Copy numberOfLines={1} style={{ fontWeight: '600' }}>{name || t('mobile.deletedUser')}</Copy>
    <Copy style={[small, { writingDirection: 'ltr' }]}>{formatOrderTime(time)}</Copy></View></Row>;
}

/** Likes and comments under a post. The like count changes on the row itself. */
function Counts({ post, onChange, onFail }: { post: Post; onChange: (next: Post) => void; onFail: (key: MobileMessageKey) => void }) {
  const { t, locale } = useApp();
  const [busy, setBusy] = useState(false);
  const like = async () => {
    if (busy) return;
    setBusy(true);
    try { const next = await api.request<Post>(`${postsPath}/${post.id}/like`, { method: 'PUT', body: { liked: !post.isLiked } }); onChange({ ...post, likes: next.likes, isLiked: next.isLiked, comments: next.comments }); }
    catch (failure) { onFail(communityError(failure)); } finally { setBusy(false); }
  };
  return <Row style={{ gap: 22 }}>
    <Pressable testID={'post-like-' + post.id} accessibilityRole="button" accessibilityState={{ selected: Boolean(post.isLiked) }} accessibilityLabel={t(post.isLiked ? 'mobile.unlike' : 'mobile.like')} hitSlop={8} disabled={busy || takenDown(post)} onPress={() => { void like(); }}>
      <Copy style={{ color: post.isLiked ? colors.accent : colors.muted }}>{post.isLiked ? '\u2665\uFE0E' : '\u2661\uFE0E'} {formatNumber(locale, post.likes)}</Copy></Pressable>
    <Copy style={styles.muted}>{t('mobile.commentsTitle')} {formatNumber(locale, post.comments)}</Copy>
  </Row>;
}

/** Community feed: latest, hot, and posts from people the user follows, for all games or one. `favorites` lists the posts the user kept. */
export function Community({ favorites = false }: { favorites?: boolean }) {
  const { t, locale, user } = useApp();
  const [feed, setFeed] = useState<Feed>('latest');
  const [gameId, setGameId] = useState<string | null>(null);
  const [posts, setPosts] = useState<Post[]>();
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [notice, setNotice] = useState<MobileMessageKey>();
  const request = useRef(0);
  const load = useCallback(async (kind: Feed, after?: string, game: string | null = gameId) => {
    const id = ++request.current;
    setLoading(true); setFailed(false);
    try {
      const page = await api.request<PostPage>(favorites ? favoritesPath(after) : feedPath(kind, after, game ?? undefined));
      if (id !== request.current) return;
      setPosts(current => after && current ? [...current, ...page.items.filter(item => !current.some(row => row.id === item.id))] : page.items);
      setCursor(page.nextCursor ?? null);
    } catch { if (id === request.current) { setFailed(true); if (after) setCursor(null); } } finally { if (id === request.current) setLoading(false); }
  }, [favorites, gameId]);
  useFocusEffect(useCallback(() => { if (user) void load(feed); }, [user, feed, load]));
  return <SafeAreaView edges={['top']} style={styles.page}>
    <PageHeader title={t(favorites ? 'mobile.favorites' : 'mobile.community')} end={user && !favorites ? <View style={{ paddingEnd: 12 }}><TextLink testID="community-new" label={t('mobile.newPost')} onPress={() => router.push('/community/new')} /></View> : undefined} />
    {!user ? <SignInPrompt /> : <ScrollView testID="community-screen" contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={loading && Boolean(posts)} onRefresh={() => { void load(feed); }} tintColor={colors.muted} />}>
      {!favorites && <><Segments value={feed} onChange={value => { setPosts(undefined); setNotice(undefined); setFeed(value); }} options={[['latest', t('mobile.feedLatest')], ['hot', t('mobile.feedHot')], ['following', t('mobile.feedFollowing')]]} />
        <GamePicker id="community-game" value={gameId} none={t('mobile.allGames')} onChange={value => { setPosts(undefined); setNotice(undefined); setGameId(value); }} />
        <View style={{ alignItems: 'flex-start' }}><TextLink testID="community-favorites" label={t('mobile.favorites')} onPress={() => router.push('/community/favorites')} /></View></>}
      {notice && <Copy accessibilityRole="alert" style={{ color: colors.danger }}>{t(notice)}</Copy>}
      {!posts ? <Status loading={loading} error={failed} retry={() => { void load(feed); }} /> : !posts.length ? <View testID="community-empty" style={{ gap: 6 }}><Copy style={styles.muted}>{t(favorites ? 'mobile.favoritesEmpty' : 'mobile.emptyPosts')}</Copy>{favorites && <Copy style={small}>{t('mobile.favoritesHint')}</Copy>}</View>
        : <View>{posts.map((post, index) => <View key={post.id} testID={'post-' + post.id}>{index > 0 && <View style={styles.divider} />}
          <View style={{ gap: 10, paddingVertical: 14 }}>
            <Pressable accessibilityRole="button" testID={'post-open-' + post.id} onPress={() => router.push({ pathname: '/community/[id]', params: { id: post.id } })} style={{ gap: 10 }}>
              <Author name={post.userName} avatar={post.userAvatar} time={post.timestamp} />
              {post.content ? <Copy numberOfLines={6} style={{ lineHeight: 22 }}>{userText(post.content)}</Copy> : null}
              <Pictures post={post} />
              {post.gameName ? <Copy style={[small, { color: colors.purple }]}>{post.gameName}</Copy> : null}
            </Pressable>
            <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}><Counts post={post} onFail={setNotice} onChange={next => setPosts(current => current?.map(row => row.id === next.id ? next : row))} />
              <PostTools post={post} onFail={setNotice} onChange={next => setPosts(current => favorites && !next.isFavorited ? current?.filter(row => row.id !== next.id) : current?.map(row => row.id === next.id ? next : row))} /></Row>
          </View></View>)}
          {cursor && <TextLink testID="community-more" label={agencyText(locale, 'agency.loadMore')} disabled={loading} onPress={() => { void load(feed, cursor); }} />}
        </View>}
    </ScrollView>}
  </SafeAreaView>;
}

/** One post with its comments: like, comment, reply, delete your own, report someone else's. */
export function PostDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, locale, user } = useApp();
  const { data: post, loading, error, retry, set } = useResource<Post>(`${postsPath}/${encodeURIComponent(id)}`, { auth: true, enabled: Boolean(user) });
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<PostComment>();
  const [asking, setAsking] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<MobileMessageKey>();
  const clientId = useRef(Crypto.randomUUID());
  useFocusEffect(useCallback(() => { retry(); }, [retry]));
  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true); setNotice(undefined);
    try { await action(); } catch (failure) { setNotice(communityError(failure)); } finally { setBusy(false); }
  };
  const send = () => run(async () => {
    set(await api.request<Post>(`${postsPath}/${id}/comments`, { method: 'POST', body: { clientId: clientId.current, content: text.trim(), ...(replyTo ? { replyToId: replyTo.id } : {}) } }));
    clientId.current = Crypto.randomUUID(); setText(''); setReplyTo(undefined);
  });
  const remove = (commentId?: string) => run(async () => {
    if (commentId) { set(await api.request<Post>(`${postsPath}/${id}/comments/${commentId}`, { method: 'DELETE' })); setAsking(undefined); return; }
    await api.request(`${postsPath}/${id}`, { method: 'DELETE' });
    router.back();
  });
  const likeComment = (comment: PostComment) => run(async () => {
    set(await api.request<Post>(`${postsPath}/${id}/comments/${comment.id}/like`, { method: 'PUT', body: { liked: !comment.isLiked } }));
  });
  const report = (commentId?: string) => router.push({ pathname: '/community/report', params: { postId: id, ...(commentId ? { commentId } : {}) } });
  const comments = post ? flatComments(post) : [];
  return <SafeAreaView edges={['top']} style={styles.page}><PageHeader title={t('mobile.community')} />
    {!user ? <SignInPrompt /> : !post ? <View style={styles.content}>{error ? <Copy testID="post-gone" style={styles.muted}>{t('mobile.postGone')}</Copy> : <Status loading={loading} />}</View>
      : <ScrollView testID="post-screen" contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Author name={post.userName} avatar={post.userAvatar} time={post.timestamp} />
        <ModerationNotice view={post.moderation} postId={post.id} targetId={post.id} onChanged={retry} />
        {post.content ? <Copy style={{ lineHeight: 24, fontSize: 16 }}>{userText(post.content)}</Copy> : null}
        <Pictures post={post} />
        {post.gameName ? <Copy style={[small, { color: colors.purple }]}>{post.gameName}</Copy> : null}
        {!takenDown(post) && <PostTools post={post} onFail={setNotice} onChange={next => set({ ...post, isFavorited: next.isFavorited })} />}
        <Row style={{ justifyContent: 'space-between' }}><Counts post={post} onFail={setNotice} onChange={next => set({ ...post, likes: next.likes, isLiked: next.isLiked })} />
          {post.userId === user.id ? asking !== 'post' && <TextLink testID="post-delete" danger label={t('mobile.delete')} onPress={() => setAsking('post')} />
            : reportable(post, user.id) && <TextLink testID="post-report" label={t('mobile.report')} onPress={() => report()} />}</Row>
        {asking === 'post' && <Ask id="post-delete" danger text={t('mobile.deletePostAsk')} yes={t('mobile.delete')} no={t('mobile.cancel')} busy={busy} onYes={() => { void remove(); }} onNo={() => setAsking(undefined)} />}
        <View style={styles.divider} />
        <Copy style={styles.section}>{t('mobile.commentsTitle')}</Copy>
        {!comments.length && <Copy testID="comments-empty" style={styles.muted}>{t('mobile.emptyComments')}</Copy>}
        {comments.map(comment => <View key={comment.id} testID={'comment-' + comment.id} style={{ gap: 6, marginStart: comment.reply ? 28 : 0 }}>
          <Author name={comment.userName} avatar={comment.userAvatar} time={comment.timestamp} />
          <ModerationNotice comment view={comment.moderation} postId={post.id} targetId={comment.id} onChanged={retry} />
          <Copy style={{ lineHeight: 22 }}>{comment.replyToUserName ? userText('@' + comment.replyToUserName) + ' ' : ''}{takenDown(comment) && !comment.content ? t('mobile.contentRemoved') : userText(comment.content)}</Copy>
          {asking === comment.id ? <Ask id="comment-delete" danger text={t('mobile.deleteCommentAsk')} yes={t('mobile.delete')} no={t('mobile.cancel')} busy={busy} onYes={() => { void remove(comment.id); }} onNo={() => setAsking(undefined)} />
            : <Row style={{ gap: 18 }}>
              <Pressable testID={'comment-like-' + comment.id} accessibilityRole="button" accessibilityLabel={t(comment.isLiked ? 'mobile.unlike' : 'mobile.like')} hitSlop={8} disabled={busy || takenDown(comment)} onPress={() => { void likeComment(comment); }}>
                <Copy style={{ color: comment.isLiked ? colors.accent : colors.muted }}>{comment.isLiked ? '\u2665\uFE0E' : '\u2661\uFE0E'} {formatNumber(locale, comment.likes)}</Copy></Pressable>
              {!takenDown(comment) && !takenDown(post) && <TextLink testID={'comment-reply-' + comment.id} label={t('mobile.reply')} onPress={() => setReplyTo(comment)} />}
              {comment.userId === user.id ? <TextLink testID={'comment-delete-' + comment.id} danger label={t('mobile.delete')} onPress={() => setAsking(comment.id)} />
                : reportable(comment, user.id) && <TextLink testID={'comment-report-' + comment.id} label={t('mobile.report')} onPress={() => report(comment.id)} />}
            </Row>}
        </View>)}
        <View style={styles.divider} />
        {replyTo && !takenDown(post) && <Row style={{ justifyContent: 'space-between', gap: 12 }}><Copy testID="comment-replying" numberOfLines={1} style={[small, { flex: 1 }]}>{t('mobile.replyingTo').replace('{name}', replyTo.userName)}</Copy>
          <TextLink testID="comment-reply-cancel" label={t('mobile.cancel')} onPress={() => setReplyTo(undefined)} /></Row>}
{!takenDown(post) && <><Input testID="comment-input" accessibilityLabel={t('mobile.commentPlaceholder')} placeholder={t('mobile.commentPlaceholder')} value={text} onChangeText={setText} maxLength={communityCommentLimit} multiline style={{ minHeight: 70, textAlignVertical: 'top' }} />
        {notice && <Copy testID="post-notice" accessibilityRole="alert" style={{ color: colors.danger }}>{t(notice)}</Copy>}
        <Action testID="comment-send" label={t('mobile.send')} disabled={busy || !commentReady(text) || takenDown(post)} onPress={() => { void send(); }} /></>}
      </ScrollView>}
  </SafeAreaView>;
}

/** Write a post: text, up to nine images, or both. */
export function NewPost() {
  const { t, user } = useApp();
  const [text, setText] = useState('');
  const [images, setImages] = useState<PickedFile[]>([]);
  const [gameId, setGameId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MobileMessageKey>();
  const clientId = useRef(Crypto.randomUUID());
  const add = async () => {
    const image = await pickImage().catch(() => null);
    if (image) { setError(undefined); setImages(current => canAddImage(current.length) ? [...current, { uri: image.uri, type: image.type, size: image.size }] : current); }
  };
  const publish = async () => {
    const problem = postProblem(text, images);
    if (problem) { setError(problem); return; }
    if (busy) return;
    setBusy(true); setError(undefined);
    try {
      const form = new FormData();
      form.append('metadata', JSON.stringify({ clientId: clientId.current, content: text.trim(), gameId }));
      images.forEach((image, index) => form.append('images', { uri: image.uri, type: image.type, name: `image-${index}.${image.type.split('/')[1]}` } as unknown as Blob));
      const post = await api.request<Post>(postsPath, { method: 'POST', form });
      router.replace({ pathname: '/community/[id]', params: { id: post.id } });
    } catch (failure) { setError(communityError(failure)); } finally { setBusy(false); }
  };
  return <SafeAreaView edges={['top']} style={styles.page}><PageHeader title={t('mobile.newPost')} />
    {!user ? <SignInPrompt /> : <ScrollView testID="new-post-screen" contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Input testID="new-post-text" accessibilityLabel={t('mobile.postPlaceholder')} placeholder={t('mobile.postPlaceholder')} value={text} onChangeText={value => { setError(undefined); setText(value); }} maxLength={communityPostLimit} multiline style={{ minHeight: 160, textAlignVertical: 'top' }} />
      <GamePicker id="new-post-game" value={gameId} none={t('mobile.general')} onChange={setGameId} />
      {images.length > 0 && <Row style={{ flexWrap: 'wrap', gap: 8 }}>{images.map((image, index) => <View key={image.uri + index} style={{ gap: 4, alignItems: 'center' }}>
        <Image source={{ uri: image.uri }} contentFit="cover" style={{ width: 96, height: 96, borderRadius: 12, backgroundColor: colors.border }} />
        <TextLink testID={'new-post-remove-' + index} label={t('mobile.removeImage')} onPress={() => setImages(current => current.filter((_, at) => at !== index))} /></View>)}</Row>}
      {canAddImage(images.length) && <TextLink testID="new-post-add-image" label={t('mobile.addImages')} disabled={busy} onPress={() => { void add(); }} />}
      <Copy style={small}>{t('mobile.postLimits')}</Copy>
      {error && <Copy testID="new-post-error" accessibilityRole="alert" style={{ color: colors.danger }}>{t(error)}</Copy>}
      <Action testID="new-post-publish" label={t('mobile.publish')} disabled={busy || (!text.trim() && !images.length)} onPress={() => { void publish(); }} />
    </ScrollView>}
  </SafeAreaView>;
}

/** Report a post or one of its comments. */
export function CommunityReport() {
  const params = useLocalSearchParams<{ postId: string; commentId?: string }>();
  const { t, user } = useApp();
  const [reason, setReason] = useState<CommunityReportReason>();
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<MobileMessageKey>();
  useEffect(() => { setDone(false); }, [params.postId, params.commentId]);
  const submit = async () => {
    if (!reason || busy) return;
    setBusy(true); setError(undefined);
    try {
      await api.request(`${postsPath}/${params.postId}${params.commentId ? '/comments/' + params.commentId : ''}/report`, { method: 'POST', body: { reason, ...(details.trim() ? { details: details.trim() } : {}) } });
      setDone(true);
    } catch (failure) { setError(communityError(failure)); } finally { setBusy(false); }
  };
  return <SafeAreaView edges={['top']} style={styles.page}><PageHeader title={t(params.commentId ? 'mobile.reportComment' : 'mobile.reportPost')} />
    {!user ? <SignInPrompt /> : done ? <View testID="community-report-done" style={[styles.content, { paddingTop: 24, gap: 18 }]}><Copy style={{ fontSize: 16, lineHeight: 24 }}>{t('mobile.reportSubmitted')}</Copy>
      <Action testID="community-report-back" secondary label={t('mobile.back')} onPress={() => router.back()} /></View>
      : <ScrollView testID="community-report-screen" contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Copy style={small}>{t('mobile.reportType')}</Copy>
        <Choice id="community-reason" value={reason} onChange={setReason} options={communityReportReasons.map(key => [key, t(`mobile.reportReason.${key}`)] as const)} />
        <Copy style={small}>{t('mobile.reportDescription')}</Copy>
        <Input testID="community-report-details" accessibilityLabel={t('mobile.reportDescription')} placeholder={t('mobile.reportDetails')} value={details} onChangeText={setDetails} maxLength={500} multiline style={{ minHeight: 110, textAlignVertical: 'top' }} />
        {error && <Copy accessibilityRole="alert" style={{ color: colors.danger }}>{t(error)}</Copy>}
        <Action testID="community-report-submit" label={t('mobile.reportSubmit')} disabled={!reason || busy} onPress={() => { void submit(); }} />
      </ScrollView>}
  </SafeAreaView>;
}
