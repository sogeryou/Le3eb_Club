import React, { useCallback, useRef, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { Action, Avatar, Copy, Input, Line, PageHeader, Row, SignInPrompt, Status, TextLink, styles, colors } from '../../components/ui';
import { useApp } from '../../providers/app-provider';
import { api } from '../../lib/runtime';
import { formatNumber, formatOrderTime, formatTime } from '../../lib/locale';
import { afterSalesLimits, extraReady, orderActions, orderDeadline, orderErrorKey, orderExtras, orderHint, orderIsLive, orderSteps, reachedStep, reviewView, unitKey, type MobileOrder, type OrderAction, type OrderExtra } from '../../lib/orders';
import type { MobileMessageKey } from '../../../../shared/mobileMessages';
import type { ConversationSummary } from '../../../../shared/directMessages';
import { reviewFeedbackLimit } from '../../../../shared/reviews';
import { pickImage } from '../../lib/pick-image';
import type { PickedImage } from '../../lib/uploads';

type Review = { id: string; orderId: string; userId: string; rating: number; content: string };
const actionLabel: Record<OrderAction, MobileMessageKey> = { accept: 'mobile.accept', reject: 'mobile.decline', start: 'mobile.startService',
  'submit-completion': 'mobile.markComplete', complete: 'mobile.confirmComplete', cancel: 'mobile.cancelOrder' };

export default function OrderDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, locale, user } = useApp();
  const signedIn = Boolean(user);
  const path = '/api/orders/' + encodeURIComponent(id);
  const [order, setOrder] = useState<MobileOrder>();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MobileMessageKey>();
  const [confirming, setConfirming] = useState<OrderAction>();
  const [extra, setExtra] = useState<OrderExtra>();
  const [reason, setReason] = useState('');
  const [files, setFiles] = useState<PickedImage[]>([]);
  const [review, setReview] = useState<Review | null>();
  const [rating, setRating] = useState(5);
  const [feedback, setFeedback] = useState('');
  // The review form opens right after the buyer confirms completion; skipped, it can be opened again from the completed order.
  const [ratingOpen, setRatingOpen] = useState(false);
  const latest = useRef<MobileOrder | undefined>(undefined);
  const load = useCallback(async () => {
    try {
      const next = await api.request<MobileOrder>(path);
      latest.current = next; setOrder(next); setFailed(false);
      if (next.status === 'COMPLETED' && next.viewerRole === 'buyer') {
        const mine = await api.request<Review[]>('/api/reviews');
        setReview(mine.find(item => item.orderId === next.id && item.userId === next.userId) ?? null);
      }
    } catch { setFailed(true); }
  }, [path]);
  // The other side moves the order too, so a live order is refreshed while this screen is open.
  useFocusEffect(useCallback(() => {
    if (!signedIn) return;
    void load();
    const timer = setInterval(() => { if (!latest.current || orderIsLive(latest.current.status)) void load(); }, 5000);
    return () => clearInterval(timer);
  }, [load, signedIn]));

  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true); setError(undefined); setConfirming(undefined);
    try { await work(); setExtra(undefined); setReason(''); setFiles([]); } catch (failure) { setError(orderErrorKey(failure)); await load(); } finally { setBusy(false); }
  };
  const accept = (next: MobileOrder) => { latest.current = next; setOrder(next); };
  const act = (action: OrderAction) => run(async () => {
    if (!order) return;
    if (action === 'submit-completion') {
      const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 });
      const asset = picked.canceled ? undefined : picked.assets[0];
      if (!asset) return;
      const type = asset.mimeType ?? 'image/jpeg';
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(type)) throw new Error('API_UPLOAD_INVALID');
      const data = await (await fetch(asset.uri)).blob();
      accept(await api.request<MobileOrder>(path + '/submit-completion', { method: 'POST', upload: { data, type } }));
      return;
    }
    accept(await api.request<MobileOrder>(path + '/' + action, { method: 'POST', body: action === 'complete' ? { proofId: order.completionProof?.id } : {} }));
    if (action === 'complete') { setReview(null); setRatingOpen(true); }
  });
  const openChat = () => run(async () => {
    const conversation = await api.request<ConversationSummary>('/api/conversations', { method: 'POST', body: { orderId: id } });
    router.push({ pathname: '/chat/[id]', params: { id: conversation.id } });
  });
  const openReview = (open: boolean) => { setRating(5); setFeedback(''); setError(undefined); setRatingOpen(open); };
  const submitReview = async () => {
    if (busy) return;
    setBusy(true); setError(undefined);
    try {
      setReview(await api.request<Review>('/api/reviews', { method: 'POST', body: { orderId: id, rating, content: feedback.trim() } }));
      setRatingOpen(false);
    } catch (failure) {
      const key = orderErrorKey(failure);
      // Already reviewed elsewhere: close the form and read the order again so the page shows that review.
      if (failure instanceof Error && /REVIEW_ALREADY_EXISTS/.test(failure.message)) setRatingOpen(false);
      else setError(key === 'mobile.error' ? 'mobile.reviewFailed' : key);
      await load();
    } finally { setBusy(false); }
  };

  const step = order ? reachedStep(order) : 0;
  const reviewState = order ? reviewView(order, review, ratingOpen) : 'none';
  const serviceStart = order?.serviceStartedAt ?? order?.startedAt;
  const stopped = order?.status === 'CANCELLED' || order?.status === 'DISPUTED';
  const openExtra = (next?: OrderExtra) => { setExtra(next); setReason(''); setFiles([]); setError(undefined); };
  const addFile = async () => {
    if (files.length >= afterSalesLimits.files) return;
    try { const image = await pickImage(); if (image) setFiles(current => [...current, image].slice(0, afterSalesLimits.files)); } catch { setError('mobile.disputeLimits'); }
  };
  const sendExtra = (kind: OrderExtra) => run(async () => {
    if (kind === 'dispute') {
      const form = new FormData();
      form.append('reason', reason.trim());
      // React Native sends a file part from its uri; the server reads the real type from the bytes.
      files.forEach((file, index) => form.append('attachments', { uri: file.uri, type: file.type, name: 'evidence-' + (index + 1) + '.' + (file.type.split('/')[1] ?? 'jpg').replace('jpeg', 'jpg') } as unknown as Blob));
      accept(await api.request<MobileOrder>(path + '/dispute', { method: 'POST', form }));
    } else accept(await api.request<MobileOrder>(path + '/' + kind, { method: 'POST', body: kind === 'abort' ? {} : { reason: reason.trim() } }));
  });
  const extras = order ? orderExtras(order) : [];
  const extraLabel: Record<OrderExtra, MobileMessageKey> = { 'report-start-issue': 'mobile.startIssue', abort: 'mobile.stopService', dispute: 'mobile.dispute' };
  const deadline = order ? orderDeadline(order) : undefined;
  const actions = order ? orderActions(order) : [];
  const coins = (value: number) => formatNumber(locale, value) + ' ' + t(value === 1 ? 'mobile.coin' : 'mobile.coins');
  const stars = (value: number, onPress?: (value: number) => void) => <Row accessibilityLabel={formatNumber(locale, value) + ' ' + t('mobile.stars')} style={{ gap: 4 }}>{[1, 2, 3, 4, 5].map(star =>
    <Pressable key={star} accessibilityRole="button" accessibilityLabel={formatNumber(locale, star) + ' ' + t('mobile.stars')} testID={'star-' + star} disabled={!onPress} onPress={() => onPress?.(star)} style={{ minWidth: 40, minHeight: 44, justifyContent: 'center' }}>
      <Copy style={{ fontSize: 28, color: star <= value ? colors.gold : colors.border }}>★</Copy></Pressable>)}</Row>;

  return <SafeAreaView edges={['top', 'bottom']} style={styles.page}><PageHeader title={t('mobile.order')} />
    {!signedIn ? <SignInPrompt /> : <><ScrollView testID="order-screen" contentContainerStyle={[styles.content, { paddingTop: 8 }]} keyboardShouldPersistTaps="handled">
      <Status loading={!order && !failed} error={failed && !order} retry={() => { void load(); }} />
      {order && <>
        <View style={{ gap: 6 }}>
          <Copy testID="order-status" style={[styles.title, { color: stopped ? colors.muted : colors.text }]}>{t(`mobile.status.${order.status}`)}</Copy>
          <Copy style={styles.muted}>{t(orderHint(order))}</Copy>
          {deadline && <Copy style={styles.muted}>{t(deadline.label)} {formatTime(locale, deadline.at)}</Copy>}
        </View>
        <View accessibilityLabel={t(`mobile.status.${order.status}`)} style={{ gap: 8 }}>
          <Row style={{ gap: 6 }}>{orderSteps.map((name, index) => <View key={name} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: index <= step ? stopped ? colors.muted : colors.brand : colors.border }} />)}</Row>
          <Row style={{ gap: 6 }}>{orderSteps.map((name, index) => <Copy key={name} numberOfLines={1} style={{ flex: 1, fontSize: 11, color: index <= step ? colors.text : colors.muted }}>{t(`mobile.status.${name}`)}</Copy>)}</Row>
        </View>
        <Row style={{ gap: 14 }}><Avatar uri={order.peer.avatarUrl} size={48} />
          <View style={{ flex: 1, gap: 3 }}><Copy style={styles.muted}>{t(order.viewerRole === 'buyer' ? 'mobile.companion' : 'mobile.buyer')}</Copy><Copy style={styles.name}>{order.peer.username ?? t('mobile.deletedUser')}</Copy></View>
          <Pressable accessibilityRole="button" accessibilityLabel={t('mobile.chat')} testID="order-chat" disabled={busy} onPress={() => { void openChat(); }} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 6 }}><Copy style={{ color: colors.accent, fontWeight: '700' }}>{t('mobile.chat')}</Copy></Pressable></Row>
        <View style={styles.divider} />
        <View style={{ gap: 12 }}>
          <Line label={t('mobile.service')} value={order.serviceName} />
          <Line label={t('order.quantity')} value={formatNumber(locale, order.quantity) + ' × ' + t(unitKey(order.serviceUnit))} />
          <Line label={t('mobile.unitPrice')} value={coins(order.unitPrice)} />
          <Line label={t('mobile.total')} value={coins(order.totalPrice)} strong />
          <Line label={t('mobile.placedAt')} value={formatOrderTime(order.createdAt)} ltr />
          {serviceStart ? <Line label={t('mobile.serviceStart')} value={formatOrderTime(serviceStart)} ltr /> : null}
          {order.serviceEndedAt ? <Line label={t('mobile.serviceEnd')} value={formatOrderTime(order.serviceEndedAt)} ltr /> : null}
          <Line label={t('mobile.orderId')} value={order.id.slice(-12)} />
        </View>
        {order.startException && <View testID="order-start-issue" style={{ gap: 4 }}><Copy style={styles.muted}>{t('mobile.startIssueReported')} · {t(order.startException.reportedBy === 'buyer' ? 'mobile.buyer' : 'mobile.companion')}</Copy><Copy>{order.startException.reason}</Copy></View>}
        {order.disputeReason && !order.startException ? <View testID="order-dispute-reason" style={{ gap: 4 }}><Copy style={styles.muted}>{t('mobile.disputeReasonShown')}</Copy><Copy>{order.disputeReason}</Copy>
          <Row style={{ flexWrap: 'wrap', gap: 10 }}>{order.disputeAttachments?.map(file => file.mime.startsWith('image/')
            ? <Image key={file.id} accessibilityLabel={file.name} source={{ uri: api.origin + path + '/dispute-attachments/' + encodeURIComponent(file.id), headers: api.authHeaders() }} contentFit="cover" style={{ width: 96, height: 96, borderRadius: 12, backgroundColor: colors.card }} />
            : <Copy key={file.id} style={styles.muted}>{file.name}</Copy>)}</Row></View> : null}
        {/* Above the screenshot, so the rating is in view without scrolling. */}
        {reviewState !== 'none' && <><View style={styles.divider} />
          {review ? <View testID="order-review" style={{ gap: 8 }}><Copy style={styles.muted}>{t('mobile.rated')}</Copy>{stars(review.rating)}<Copy>{review.content}</Copy></View>
            : reviewState === 'offer' ? <Action testID="review-open" label={t('mobile.rate')} disabled={busy} onPress={() => openReview(true)} />
            : <View testID="review-form" style={{ gap: 12 }}><Copy style={styles.section}>{t('mobile.rate')}</Copy>{stars(rating, setRating)}
              <Input testID="review-feedback" accessibilityLabel={t('mobile.feedback')} placeholder={t('mobile.feedback')} value={feedback} onChangeText={setFeedback} maxLength={reviewFeedbackLimit} multiline style={{ minHeight: 96, textAlignVertical: 'top' }} />
              <Action testID="review-submit" label={t('mobile.submitRating')} disabled={busy || !feedback.trim()} onPress={() => { void submitReview(); }} />
              <View style={{ alignItems: 'center' }}><TextLink testID="review-skip" label={t('mobile.skip')} disabled={busy} onPress={() => openReview(false)} /></View></View>}</>}
        {order.completionProof && order.status !== 'CANCELLED' && <View style={{ gap: 10 }}><Copy style={styles.muted}>{t('mobile.proof')}</Copy>
          <Image testID="order-proof" accessibilityLabel={t('mobile.proof')} source={{ uri: api.origin + path + '/completion-proof?v=' + order.completionProof.id, headers: api.authHeaders() }} contentFit="contain" style={{ width: '100%', height: 220, borderRadius: 14, backgroundColor: colors.card }} /></View>}
        {order.status === 'IN_SERVICE' && order.viewerRole === 'companion' && <Copy style={styles.muted}>{t('mobile.proofHint')}</Copy>}
      </>}
    </ScrollView>
    {order && (actions.length > 0 || extras.length > 0 || error) && <View style={{ paddingHorizontal: 22, paddingVertical: 12, gap: 10 }}>
      {error && <Copy accessibilityRole="alert" testID="order-error" style={{ color: colors.danger }}>{t(error)}</Copy>}
      {extra && extras.includes(extra) ? <View testID={'order-extra-' + extra} style={{ gap: 10 }}>
        <Copy style={{ fontWeight: '700', fontSize: 16 }}>{t(extraLabel[extra])}</Copy>
        <Copy style={styles.muted}>{extra === 'abort' ? t('mobile.stopNote').replace('{coins}', formatNumber(locale, order.totalPrice)) : t(extra === 'dispute' ? 'mobile.disputeNote' : 'mobile.startIssueNote')}</Copy>
        {extra !== 'abort' && <Input testID="order-extra-reason" accessibilityLabel={t(extra === 'dispute' ? 'mobile.disputeReason' : 'mobile.startIssueReason')} placeholder={t(extra === 'dispute' ? 'mobile.disputeReason' : 'mobile.startIssueReason')}
          value={reason} onChangeText={setReason} maxLength={afterSalesLimits.reasonMax} multiline style={{ minHeight: 84, textAlignVertical: 'top' }} />}
        {extra === 'dispute' && <View style={{ gap: 6 }}>
          {files.length > 0 && <Row style={{ flexWrap: 'wrap', gap: 10 }}>{files.map((file, index) => <View key={file.uri} style={{ alignItems: 'center' }}>
            <Image testID={'dispute-file-' + index} source={{ uri: file.uri }} style={{ width: 64, height: 64, borderRadius: 10, backgroundColor: colors.card }} />
            <TextLink testID={'dispute-file-remove-' + index} danger label="✕" onPress={() => setFiles(current => current.filter(other => other !== file))} /></View>)}</Row>}
          {files.length < afterSalesLimits.files && <View style={{ alignItems: 'flex-start' }}><TextLink testID="dispute-add-file" label={t('mobile.disputeFiles')} disabled={busy} onPress={() => { void addFile(); }} /></View>}
          <Copy style={styles.muted}>{t('mobile.disputeLimits')}</Copy></View>}
        <Row style={{ gap: 10 }}><View style={{ flex: 1 }}><Action testID="order-extra-back" label={t('mobile.back')} secondary disabled={busy} onPress={() => openExtra()} /></View>
          <View style={{ flex: 1 }}><Action testID="order-extra-confirm" label={t('mobile.confirm')} secondary={extra !== 'report-start-issue'} danger={extra !== 'report-start-issue'} disabled={busy || !extraReady(extra, reason, files.length)} onPress={() => { void sendExtra(extra); }} /></View></Row>
      </View> : confirming ? <><Copy accessibilityRole="alert">{t('mobile.cancelConfirm')}</Copy>
        <Row style={{ gap: 10 }}><View style={{ flex: 1 }}><Action testID="order-keep" label={t('mobile.keep')} secondary onPress={() => setConfirming(undefined)} /></View>
          <View style={{ flex: 1 }}><Action testID="order-confirm-stop" label={t(actionLabel[confirming])} secondary danger disabled={busy} onPress={() => { void act(confirming); }} /></View></Row></>
        : actions.map(action => { const stop = action === 'cancel' || action === 'reject'; return <Action key={action} testID={'order-' + action}
          label={t(action === 'start' && order.viewerRole === 'buyer' ? 'mobile.ready' : actionLabel[action])} secondary={stop} danger={stop} disabled={busy}
          onPress={() => { if (stop) setConfirming(action); else void act(action); }} />; })}
      {!confirming && !(extra && extras.includes(extra)) && extras.map(kind => <View key={kind} style={{ alignItems: 'center' }}><TextLink testID={'order-' + kind} danger={kind !== 'report-start-issue'} label={t(extraLabel[kind])} disabled={busy} onPress={() => openExtra(kind)} /></View>)}
    </View>}</>}
  </SafeAreaView>;
}
