import React, { useCallback, useRef, useState } from 'react';
import { Image, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Action, Copy, Input, PageHeader, Row, Segments, SignInPrompt, Status, TextLink, styles, colors } from '../components/ui';
import { useApp } from '../providers/app-provider';
import { api } from '../lib/runtime';
import { useResource } from '../lib/use-resource';
import { formatOrderTime } from '../lib/locale';
import { pickImage } from '../lib/pick-image';
import { signedUpload, type UploadPurpose } from '../lib/uploads';
import { reportProblemKey, reportReason, reportTypes, supportCopy, supportLimits, ticketCategories, ticketProblem, type ReportType } from '../lib/support';
import { formatTicketSubject } from '../../../shared/ticketCopy';
import type { SupportTicketView, TicketAttachmentView, TicketCategory } from '../../../shared/tickets';

const label = { color: colors.muted, fontSize: 13, fontWeight: '600' } as const;
type Attached = { key: string; uri: string };

/** Images chosen for a ticket, a reply or a report. Each is uploaded when picked, so sending only names its key. */
function useAttachments(purpose: UploadPurpose) {
  const { locale } = useApp();
  const copy = supportCopy(locale);
  const [images, setImages] = useState<Attached[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const add = async () => {
    if (busy) return;
    if (images.length >= supportLimits.images) { setError(copy.tooManyFilesError); return; }
    setError('');
    try {
      const image = await pickImage();
      if (!image) return;
      setBusy(true);
      const key = await signedUpload(api, purpose, image);
      setImages(current => [...current, { key, uri: image.uri }].slice(0, supportLimits.images));
    } catch (failure) { setError(ticketProblem(failure, copy)); } finally { setBusy(false); }
  };
  const remove = (key: string) => { setImages(current => current.filter(image => image.key !== key)); setError(''); };
  const body = () => images.length ? { attachments: images.map(image => ({ key: image.key })) } : {};
  return { images, busy, error, add, remove, body, clear: () => setImages([]) };
}

function Attachments({ state, id, addLabel }: { state: ReturnType<typeof useAttachments>; id: string; addLabel: string }) {
  const { rtl } = useApp();
  return <View style={{ gap: 6 }}>
    {state.images.length > 0 && <Row style={{ flexWrap: 'wrap', gap: 10 }}>{state.images.map((image, index) => <View key={image.key} style={{ alignItems: 'center' }}>
      <Image testID={id + '-image-' + index} source={{ uri: image.uri }} style={{ width: 72, height: 72, borderRadius: 12, backgroundColor: colors.card }} />
      <TextLink testID={id + '-image-remove-' + index} danger label="✕" onPress={() => state.remove(image.key)} /></View>)}</Row>}
    {state.images.length < supportLimits.images && <View style={{ alignItems: rtl ? 'flex-end' : 'flex-start' }}><TextLink testID={id + '-add-image'} label={addLabel} disabled={state.busy} onPress={() => { void state.add(); }} /></View>}
    {state.error ? <Copy accessibilityRole="alert" testID={id + '-image-error'} style={{ color: colors.gold, fontSize: 13 }}>{state.error}</Copy> : null}
  </View>;
}

export function Choice<T extends string>({ value, options, onChange, id }: { value?: T; options: readonly (readonly [T, string])[]; onChange: (value: T) => void; id: string }) {
  return <Row accessibilityRole="radiogroup" style={{ flexWrap: 'wrap', gap: 8 }}>{options.map(([key, text]) => <Pressable key={key} testID={id + '-' + key} accessibilityRole="radio" accessibilityState={{ selected: value === key }} accessibilityLabel={text}
    onPress={() => onChange(key)} style={{ minHeight: 40, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 20, borderWidth: 1, borderColor: value === key ? colors.brand : colors.border, backgroundColor: value === key ? colors.brand : 'transparent' }}>
    <Copy style={{ fontSize: 14, fontWeight: '600', color: value === key ? colors.onBrand : colors.text }}>{text}</Copy></Pressable>)}</Row>;
}

/** Feedback & Support: send a ticket, and follow the tickets already sent. */
export function Support() {
  const { locale, user } = useApp();
  const copy = supportCopy(locale);
  const [tab, setTab] = useState<'submit' | 'mine'>('submit');
  const tickets = useResource<SupportTicketView[]>('/api/tickets', { auth: true, enabled: Boolean(user) });
  const reload = tickets.retry;
  const first = useRef(true);
  useFocusEffect(useCallback(() => { if (first.current) first.current = false; else reload(); }, [reload]));
  const [category, setCategory] = useState<TicketCategory>();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; failed: boolean }>();
  const attachments = useAttachments('ticket_attachment');
  const submit = async () => {
    if (!category || !text.trim() || busy || attachments.busy) return;
    setBusy(true); setNotice(undefined);
    try {
      await api.request<SupportTicketView>('/api/tickets', { method: 'POST', body: { subject: category, body: text.trim(), ...attachments.body() } });
      setText(''); setCategory(undefined); attachments.clear(); setNotice({ text: copy.submittedToast, failed: false }); setTab('mine'); reload();
    } catch (failure) { setNotice({ text: ticketProblem(failure, copy), failed: true }); } finally { setBusy(false); }
  };
  return <SafeAreaView edges={['top']} style={styles.page}><PageHeader title={copy.pageTitle} />
    {!user ? <SignInPrompt /> : <ScrollView testID="support-screen" keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, { paddingTop: 0, gap: 16 }]}
      refreshControl={<RefreshControl refreshing={tab === 'mine' && Boolean(tickets.data) && tickets.loading} onRefresh={reload} tintColor={colors.accent} />}>
      <Segments value={tab} onChange={setTab} options={[['submit', copy.submitTab], ['mine', copy.myTicketsTab]]} />
      {notice && <Copy accessibilityRole="alert" testID="support-notice" style={{ color: notice.failed ? colors.gold : colors.text }}>{notice.text}</Copy>}
      {tab === 'submit' ? <>
        <View style={{ gap: 8 }}><Copy style={label}>{copy.feedbackType}</Copy>
          <Choice id="ticket-category" value={category} onChange={setCategory} options={ticketCategories.map(key => [key, copy.categories[key]] as const)} /></View>
        <View style={{ gap: 8 }}><Copy style={label}>{copy.descriptionLabel}</Copy>
          <Input testID="ticket-body" accessibilityLabel={copy.descriptionLabel} placeholder={copy.descriptionPlaceholder} value={text} onChangeText={setText} maxLength={supportLimits.bodyMax} multiline style={{ minHeight: 130, textAlignVertical: 'top' }} /></View>
        <View style={{ gap: 6 }}><Copy style={label}>{copy.screenshotsLabel}</Copy><Copy style={styles.muted}>{copy.screenshotsHint}</Copy>
          <Attachments state={attachments} id="ticket" addLabel={copy.addScreenshot} /></View>
        <Action testID="ticket-submit" label={busy ? copy.submitting : copy.submitButton} disabled={!category || !text.trim() || busy || attachments.busy} onPress={() => { void submit(); }} />
      </> : <>
        <Status loading={tickets.loading && !tickets.data} error={tickets.error && !tickets.data} retry={reload} />
        {tickets.data && !tickets.data.length && <View style={{ gap: 6 }}><Copy style={{ fontWeight: '700', fontSize: 16 }}>{copy.emptyTicketsTitle}</Copy><Copy style={styles.muted}>{copy.emptyTicketsBody}</Copy></View>}
        <View>{tickets.data?.map(ticket => <Pressable key={ticket.id} testID={'ticket-' + ticket.id} accessibilityRole="button" accessibilityLabel={formatTicketSubject(ticket.subject, copy)}
          onPress={() => router.push({ pathname: '/support/[id]', params: { id: ticket.id } })} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
          <View style={{ paddingVertical: 14, gap: 4 }}><Row style={{ justifyContent: 'space-between', gap: 12 }}><Copy numberOfLines={1} style={{ fontWeight: '700', fontSize: 16, flexShrink: 1 }}>{formatTicketSubject(ticket.subject, copy)}</Copy>
            <Copy style={{ color: ticket.status === 'RESOLVED' ? colors.muted : colors.gold, fontSize: 13, fontWeight: '600' }}>{copy.statuses[ticket.status]}</Copy></Row>
            <Copy numberOfLines={2} style={styles.muted}>{ticket.body}</Copy>
            <Copy style={[styles.muted, { writingDirection: 'ltr' }]}>{formatOrderTime(ticket.updatedAt)}</Copy></View>
          <View style={styles.divider} /></Pressable>)}</View>
      </>}
    </ScrollView>}
  </SafeAreaView>;
}

function Pictures({ list, alt }: { list: TicketAttachmentView[]; alt: string }) {
  if (!list.length) return null;
  return <Row style={{ flexWrap: 'wrap', gap: 10 }}>{list.map(item => <Image key={item.id} accessibilityLabel={item.name || alt} source={{ uri: api.origin + item.url, headers: api.authHeaders() }}
    style={{ width: 96, height: 96, borderRadius: 12, backgroundColor: colors.card }} />)}</Row>;
}

/** One ticket: what was sent, what support answered, and a follow-up reply while it is open. */
export function TicketDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { locale, user } = useApp();
  const copy = supportCopy(locale);
  const path = '/api/tickets/' + encodeURIComponent(id ?? '');
  const ticket = useResource<SupportTicketView>(path, { auth: true, enabled: Boolean(user) && Boolean(id) });
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; failed: boolean }>();
  const attachments = useAttachments('ticket_attachment');
  const data = ticket.data;
  const accept = ticket.set, reload = ticket.retry;
  const send = async () => {
    if ((!reply.trim() && !attachments.images.length) || busy || attachments.busy) return;
    setBusy(true); setNotice(undefined);
    try {
      accept(await api.request<SupportTicketView>(path + '/replies', { method: 'POST', body: { body: reply.trim(), ...attachments.body() } }));
      setReply(''); attachments.clear(); setNotice({ text: copy.replySentToast, failed: false });
    } catch (failure) { setNotice({ text: ticketProblem(failure, copy), failed: true }); reload(); } finally { setBusy(false); }
  };
  return <SafeAreaView edges={['top']} style={styles.page}><PageHeader title={copy.detailTitle} />
    {!user ? <SignInPrompt /> : <ScrollView testID="ticket-screen" keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, { paddingTop: 8, gap: 16 }]}>
      <Status loading={ticket.loading && !data} error={ticket.error && !data} retry={reload} />
      {data && <>
        <View style={{ gap: 6 }}><Row style={{ justifyContent: 'space-between', gap: 12 }}><Copy style={{ fontSize: 20, fontWeight: '800', flexShrink: 1 }}>{formatTicketSubject(data.subject, copy)}</Copy>
          <Copy testID="ticket-status" style={{ color: data.status === 'RESOLVED' ? colors.muted : colors.gold, fontSize: 13, fontWeight: '600' }}>{copy.statuses[data.status]}</Copy></Row>
          <Copy style={styles.muted}>{copy.submittedAtLabel} <Copy style={[styles.muted, { writingDirection: 'ltr' }]}>{formatOrderTime(data.createdAt)}</Copy></Copy></View>
        <Copy style={{ lineHeight: 24 }}>{data.body}</Copy>
        <Pictures list={data.attachments} alt={copy.screenshotsLabel} />
        {data.responses.map(response => <View key={response.id} testID={'ticket-response-' + response.id} style={{ gap: 6 }}><View style={styles.divider} />
          <Row style={{ justifyContent: 'space-between', paddingTop: 10 }}><Copy style={{ fontWeight: '700', color: response.authorRole === 'ADMIN' ? colors.accent : colors.text }}>{response.authorRole === 'ADMIN' ? copy.supportBadge : copy.youBadge}</Copy>
            <Copy style={[styles.muted, { writingDirection: 'ltr' }]}>{formatOrderTime(response.createdAt)}</Copy></Row>
          {response.body ? <Copy style={{ lineHeight: 24 }}>{response.body}</Copy> : null}
          <Pictures list={response.attachments} alt={copy.screenshotsLabel} /></View>)}
        <View style={styles.divider} />
        {notice && <Copy accessibilityRole="alert" testID="ticket-notice" style={{ color: notice.failed ? colors.gold : colors.text }}>{notice.text}</Copy>}
        {data.status === 'RESOLVED' ? <View style={{ gap: 12 }}><Copy style={styles.muted}>{copy.resolvedTitle}</Copy>
          <Action testID="ticket-resubmit" secondary label={copy.resubmit} onPress={() => router.replace('/support')} /></View>
          : <View style={{ gap: 10 }}><Copy style={label}>{copy.replyLabel}</Copy>
            <Input testID="ticket-reply" accessibilityLabel={copy.replyLabel} placeholder={copy.replyPlaceholder} value={reply} onChangeText={setReply} maxLength={supportLimits.bodyMax} multiline style={{ minHeight: 90, textAlignVertical: 'top' }} />
            <Attachments state={attachments} id="reply" addLabel={copy.attachImage} />
            <Action testID="ticket-reply-send" label={busy ? copy.sendingReply : copy.sendReply} disabled={(!reply.trim() && !attachments.images.length) || busy || attachments.busy} onPress={() => { void send(); }} /></View>}
      </>}
    </ScrollView>}
  </SafeAreaView>;
}

/** Report a companion or their account, with up to three screenshots as evidence. */
export function Report() {
  const params = useLocalSearchParams<{ targetType?: string; targetId?: string; name?: string }>();
  const { t, user, locale } = useApp();
  const [type, setType] = useState<ReportType>();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const attachments = useAttachments('report_attachment');
  const targetType = params.targetType === 'USER' ? 'USER' : 'COMPANION';
  const submit = async () => {
    if (!type || !params.targetId || busy || attachments.busy) return;
    setBusy(true); setError('');
    try {
      await api.request('/api/moderation/reports', { method: 'POST', body: { targetType, targetId: params.targetId, reason: reportReason(t(`mobile.report.${type}`), text), ...attachments.body() } });
      setDone(true);
    } catch (failure) { setError(t(reportProblemKey(failure))); } finally { setBusy(false); }
  };
  return <SafeAreaView edges={['top']} style={styles.page}><PageHeader title={t('mobile.reportUser')} />
    {!user ? <SignInPrompt /> : done ? <View testID="report-done" style={[styles.content, { paddingTop: 24, gap: 18 }]}><Copy style={{ fontSize: 16, lineHeight: 24 }}>{t('mobile.reportSubmitted')}</Copy>
      <Action testID="report-close" secondary label={t('mobile.back')} onPress={() => { if (router.canGoBack()) router.back(); else router.replace('/'); }} /></View>
      : <ScrollView testID="report-screen" keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, { paddingTop: 8, gap: 16 }]}>
        {params.name ? <Copy style={{ fontSize: 20, fontWeight: '800' }}>{params.name}</Copy> : null}
        <View style={{ gap: 8 }}><Copy style={label}>{t('mobile.reportType')}</Copy>
          <Choice id="report-type" value={type} onChange={setType} options={reportTypes.map(key => [key, t(`mobile.report.${key}`)] as const)} /></View>
        <View style={{ gap: 8 }}><Copy style={label}>{t('mobile.reportDescription')}</Copy>
          <Input testID="report-text" accessibilityLabel={t('mobile.reportDescription')} placeholder={t('mobile.reportDetails')} value={text} onChangeText={setText} maxLength={900} multiline style={{ minHeight: 110, textAlignVertical: 'top' }} /></View>
        <View style={{ gap: 6 }}><Copy style={label}>{t('mobile.reportEvidence')}</Copy><Attachments state={attachments} id="report" addLabel={supportCopy(locale).addScreenshot} /></View>
        {error ? <Copy accessibilityRole="alert" testID="report-error" style={{ color: colors.gold }}>{error}</Copy> : null}
        <Action testID="report-submit" label={t('mobile.reportSubmit')} disabled={!type || busy || attachments.busy} onPress={() => { void submit(); }} />
      </ScrollView>}
  </SafeAreaView>;
}
