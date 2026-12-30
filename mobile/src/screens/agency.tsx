import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect, useLocalSearchParams, type Href } from 'expo-router';
import { Action, Ask, Avatar, Copy, Input, Line, PageHeader, Row, Segments, SignInPrompt, Status, TextLink, styles, colors } from '../components/ui';
import { useApp } from '../providers/app-provider';
import { useResource } from '../lib/use-resource';
import { formatDuration, formatNumber, inlineTime } from '../lib/locale';
import { agencyPage, agencyWrite } from '../lib/agency-api';
import { Image } from 'expo-image';
import { api } from '../lib/runtime';
import { pickImage } from '../lib/pick-image';
import { signedUpload } from '../lib/uploads';
import { agencyErrorKey, agencyProfileInput, agencyText, applicationStatusKey, formatRemaining, invitationStatusKey, leaveLine, leaveReasonKey, leaveStatusKey, nonMemberState,
  type AgencyMessageKey } from '../lib/agency';
import type { AgencyEntry, AgencyInvitation, AgencyJoinRequest, AgencyLeaveRequest, AgencyMember, AgencyMemberFilter, AgencyMyApplication, AgencyPerson, AgencyPlayerApplication,
  AgencySearchResult } from '../../../shared/agency';

function useAgencyCopy() {
  const { locale } = useApp();
  return useCallback((key: AgencyMessageKey, vars?: Record<string, string | number>) => agencyText(locale, key, vars), [locale]);
}
/** Runs one write at a time and keeps the sentence to show afterwards; `after` re-reads the latest state either way. */
function useWrite(after: () => void) {
  const a = useAgencyCopy();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; failed: boolean }>();
  const run = async (send: () => Promise<unknown>, done: AgencyMessageKey) => {
    if (busy) return false;
    setBusy(true); setNotice(undefined);
    try { await send(); setNotice({ text: a(done), failed: false }); return true; }
    catch (error) { setNotice({ text: a(agencyErrorKey(error)), failed: true }); return false; }
    finally { setBusy(false); after(); }
  };
  return { busy, notice, run, clear: () => setNotice(undefined) };
}
function Notice({ value }: { value?: { text: string; failed: boolean } }) {
  return value ? <Copy accessibilityRole="alert" testID="agency-notice" style={{ color: value.failed ? colors.gold : colors.text }}>{value.text}</Copy> : null;
}
/** These pages are opened from the agency home with its id; without one (a bare link) there is nothing to load, so go to the home. */
function useAgencyId(id: string | undefined) {
  useEffect(() => { if (!id) router.replace('/agency'); }, [id]);
}
/** A page of a cursor list; `more` appends the next page. */
function usePages<T>(path: string | null, search: Record<string, string | undefined>, id: (item: T) => string) {
  const [items, setItems] = useState<T[]>();
  const [cursor, setCursor] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const turn = useRef(0);
  const query = JSON.stringify(search);
  const load = useCallback(async (after?: string) => {
    if (!path) return;
    const mine = ++turn.current;
    setLoading(true);
    try {
      const page = await agencyPage<T>(path, { ...JSON.parse(query) as Record<string, string | undefined>, cursor: after });
      if (mine !== turn.current) return;
      setItems(current => after && current ? [...current, ...page.items.filter(item => !current.some(row => id(row) === id(item)))] : page.items);
      setCursor(page.nextCursor); setFailed(false);
    } catch { if (mine === turn.current) setFailed(true); }
    finally { if (mine === turn.current) setLoading(false); }
    // `id` is a stable accessor supplied inline by each list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, query]);
  useEffect(() => { void load(); }, [load]);
  return { items, cursor, failed, loading, reload: () => { void load(); }, more: () => { if (cursor) void load(cursor); } };
}
function ListState<T>({ list, empty }: { list: ReturnType<typeof usePages<T>>; empty: AgencyMessageKey }) {
  const a = useAgencyCopy();
  if (list.failed && !list.items) return <View style={{ gap: 12 }}><Copy accessibilityRole="alert" style={styles.muted}>{a('agency.loadFailed')}</Copy><Action label={a('agency.retry')} secondary onPress={list.reload} /></View>;
  if (!list.items) return <Status loading />;
  if (!list.items.length) return <Copy style={[styles.muted, { paddingVertical: 12 }]}>{a(empty)}</Copy>;
  return null;
}
function More<T>({ list }: { list: ReturnType<typeof usePages<T>> }) {
  const a = useAgencyCopy();
  return list.cursor ? <Pressable accessibilityRole="button" accessibilityLabel={a('agency.loadMore')} testID="agency-more" disabled={list.loading} onPress={list.more}
    style={{ minHeight: 44, justifyContent: 'center', opacity: list.loading ? 0.4 : 1 }}><Copy style={{ color: colors.accent, fontWeight: '600', textAlign: 'center' }}>{a('agency.loadMore')}</Copy></Pressable> : null;
}
function Confirm(props: Omit<React.ComponentProps<typeof Ask>, 'no' | 'id'>) {
  const a = useAgencyCopy();
  return <Ask id="agency-confirm" no={a('agency.cancel')} {...props} />;
}
function NavRow({ label, value, href, testID }: { label: string; value?: string; href: Href; testID: string }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label + (value ? ', ' + value : '')} testID={testID} onPress={() => router.push(href)} style={({ pressed }) => ({ minHeight: 54, justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
    <Row style={{ justifyContent: 'space-between', gap: 12 }}><Copy style={{ fontSize: 16, flexShrink: 1 }}>{label}</Copy>
      <Row style={{ gap: 8 }}>{value ? <Copy style={styles.muted}>{value}</Copy> : null}<Copy style={{ color: colors.muted, fontSize: 20 }}>{'›'}</Copy></Row></Row></Pressable>;
}
function Person({ person, detail, end }: { person: AgencyPerson; detail?: string; end?: React.ReactNode }) {
  return <Row style={{ gap: 12, paddingVertical: 12 }}><Avatar uri={person.avatarUrl} />
    <View style={{ flex: 1, gap: 2 }}><Copy numberOfLines={1} style={{ fontWeight: '600', fontSize: 16 }}>{person.nickname}</Copy>{detail ? <Copy numberOfLines={2} style={styles.muted}>{detail}</Copy> : null}</View>{end}</Row>;
}
function Screen({ title, children, onRefresh, refreshing, end }: { title: string; children: React.ReactNode; onRefresh?: () => void; refreshing?: boolean; end?: React.ReactNode }) {
  const { user } = useApp();
  return <SafeAreaView edges={['top']} style={styles.page}><PageHeader title={title} end={end} />
    {!user ? <SignInPrompt /> : <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, { paddingTop: 8, gap: 16 }]}
      refreshControl={onRefresh ? <RefreshControl refreshing={Boolean(refreshing)} onRefresh={onRefresh} tintColor={colors.accent} /> : undefined}>{children}</ScrollView>}
  </SafeAreaView>;
}
const Section = ({ children }: { children: string }) => <Copy style={[styles.muted, { fontWeight: '600', paddingTop: 8 }]}>{children}</Copy>;
function useEntry() {
  const { user } = useApp();
  const entry = useResource<AgencyEntry>('/api/agencies/me', { auth: true, enabled: Boolean(user) });
  const reload = entry.retry;
  const first = useRef(true);
  useFocusEffect(useCallback(() => { if (first.current) first.current = false; else reload(); }, [reload]));
  return entry;
}

export function AgencyCenter() {
  const { locale } = useApp();
  const a = useAgencyCopy();
  const entry = useEntry();
  const data = entry.data;
  return <Screen title={a('agency.center')} onRefresh={entry.retry} refreshing={Boolean(data) && entry.loading}>
    <Status loading={entry.loading && !data} error={entry.error && !data} retry={entry.retry} />
    {data && (data.role === 'NONE' || !data.agency ? <Outside entry={data} reload={entry.retry} /> : <Inside entry={data} reload={entry.retry} locale={locale} />)}
  </Screen>;
}

function Outside({ entry, reload }: { entry: AgencyEntry; reload: () => void }) {
  const { locale } = useApp();
  const a = useAgencyCopy();
  const state = nonMemberState(entry, Date.now());
  const invitations = usePages<AgencyInvitation>(entry.pendingInvitations.count > 0 ? '/api/agencies/me/invitations' : null, {}, item => item.invitationId);
  const write = useWrite(() => { reload(); invitations.reload(); });
  const [asking, setAsking] = useState<string>();
  const latest = entry.latestApplication;
  const respond = (item: AgencyInvitation, action: 'ACCEPT' | 'DECLINE') => {
    setAsking(undefined);
    void write.run(() => agencyWrite('POST', '/api/agencies/invitations/' + encodeURIComponent(item.invitationId) + '/respond', { action, expectedVersion: item.version }),
      action === 'ACCEPT' ? 'agency.invitation.joined' : 'agency.invitation.declined');
  };
  const withdraw = (item: AgencyMyApplication) => {
    setAsking(undefined);
    void write.run(() => agencyWrite('POST', (item.type === 'CREATE_AGENCY' ? '/api/agencies/applications/' : '/api/agencies/join-requests/') + encodeURIComponent(item.applicationId) + '/withdraw',
      { expectedVersion: item.version }), 'agency.withdrawn');
  };
  const pending = (invitations.items ?? []).filter(item => item.status === 'PENDING');
  return <>
    {state.blockedBy === 'COOLDOWN' && entry.cooldownUntil !== null && <Copy testID="agency-cooldown" style={{ color: colors.gold }}>{a('agency.cooldown.line',
      { date: inlineTime(entry.cooldownUntil), remaining: formatRemaining(entry.cooldownUntil, Date.now(), locale) ?? '' })}</Copy>}
    {state.blockedBy === 'CREATION_PENDING' && <Copy style={styles.muted}>{a('agency.blocked.creationPending')}</Copy>}
    {state.blockedBy === 'REGION_UNPLACED' && <Copy style={styles.muted}>{a('agency.blocked.regionUnplaced')}</Copy>}
    <Notice value={write.notice} />
    {(state.canApply || state.canCreate) && <View style={{ gap: 10 }}>
      {state.canApply && <Action testID="agency-join" label={a('agency.join')} onPress={() => router.push('/agency/join')} />}
      {state.canCreate && <Action testID="agency-create" label={a('agency.create')} secondary onPress={() => router.push('/agency/create')} />}
    </View>}
    {pending.length > 0 && <View><Section>{a('agency.invitations')}</Section>
      {pending.map((item, index) => <View key={item.invitationId} testID={'invitation-' + item.invitationId}>{index > 0 && <View style={styles.divider} />}
        <Person person={{ userId: item.agency.id, nickname: item.agency.name, avatarUrl: item.agency.coverUrl }}
          detail={a('agency.id') + ' ' + item.agency.publicId + ' · ' + a('agency.owner') + ' ' + item.agency.owner.nickname} />
        <Copy style={[styles.muted, { writingDirection: 'ltr' }]}>{a('agency.expiresAt')} {inlineTime(item.expiresAt)}</Copy>
        {asking === item.invitationId ? <Confirm text={a('agency.invitation.confirm')} yes={a('agency.invitation.accept')} busy={write.busy} onNo={() => setAsking(undefined)} onYes={() => respond(item, 'ACCEPT')} />
          : state.canAcceptInvitation && item.allowedActions.includes('ACCEPT') ? <Row style={{ gap: 10, paddingVertical: 8 }}>
            <View style={{ flex: 1 }}><Action testID="invitation-decline" label={a('agency.invitation.decline')} secondary disabled={write.busy} onPress={() => respond(item, 'DECLINE')} /></View>
            <View style={{ flex: 1 }}><Action testID="invitation-accept" label={a('agency.invitation.accept')} disabled={write.busy} onPress={() => setAsking(item.invitationId)} /></View></Row> : null}
      </View>)}</View>}
    {latest && <View testID="agency-application"><Section>{a('agency.myApplications')}</Section>
      <View style={{ gap: 4, paddingVertical: 12 }}>
        <Copy style={{ fontWeight: '600', fontSize: 16 }}>{latest.type === 'CREATE_AGENCY' ? latest.profile.name : latest.agency.name}</Copy>
        <Copy style={styles.muted}>{a(latest.type === 'CREATE_AGENCY' ? 'agency.application.create' : 'agency.application.join')}</Copy>
        <Copy testID="agency-application-status" style={{ fontSize: 13, fontWeight: '600', color: latest.status === 'PENDING_REVIEW' ? colors.gold : latest.status === 'APPROVED' ? colors.ok : colors.muted }}>{a(applicationStatusKey[latest.status])}</Copy>
        {latest.decision?.reason ? <Copy style={styles.muted}>{a('agency.reason')}: {latest.decision.reason}</Copy> : null}
        <Copy style={[styles.muted, { writingDirection: 'ltr' }]}>{inlineTime(latest.submittedAt)}</Copy>
      </View>
      {asking === latest.applicationId ? <Confirm text={a('agency.withdraw.confirm')} yes={a('agency.withdraw')} danger busy={write.busy} onNo={() => setAsking(undefined)} onYes={() => withdraw(latest)} />
        : <Row style={{ gap: 16 }}>
          {latest.allowedActions.some(action => action === 'WITHDRAW') && <TextLink testID="agency-application-withdraw" label={a('agency.withdraw')} onPress={() => setAsking(latest.applicationId)} />}
          {latest.type === 'CREATE_AGENCY' && latest.allowedActions.includes('RESUBMIT') && <TextLink testID="agency-application-resubmit" label={a('agency.create.resubmit')}
            onPress={() => router.push({ pathname: '/agency/create', params: { applicationId: latest.applicationId, version: String(latest.version), name: latest.profile.name, intro: latest.profile.intro } })} />}
        </Row>}
    </View>}
  </>;
}

function Inside({ entry, reload, locale }: { entry: AgencyEntry; reload: () => void; locale: 'en' | 'ar' | 'tr' }) {
  const a = useAgencyCopy();
  const agency = entry.agency!;
  const owner = entry.role === 'OWNER';
  const leave = entry.leaveRequest;
  const write = useWrite(reload);
  const [asking, setAsking] = useState<'WITHDRAW' | 'APPEAL'>();
  const n = (value: number) => formatNumber(locale, value);
  const act = (request: AgencyLeaveRequest, action: 'withdraw' | 'appeal') => {
    setAsking(undefined);
    void write.run(() => agencyWrite('POST', '/api/agencies/leave-requests/' + encodeURIComponent(request.requestId) + '/' + action, { expectedVersion: request.version }),
      action === 'withdraw' ? 'agency.withdrawn' : 'agency.leave.appealed');
  };
  return <>
    <Row style={{ gap: 14 }}><Avatar uri={agency.coverUrl} size={58} /><View style={{ flex: 1, gap: 3 }}>
      <Copy testID="agency-name" style={styles.section}>{agency.name}</Copy>{agency.intro ? <Copy style={styles.muted}>{agency.intro}</Copy> : null}</View></Row>
    <View style={{ gap: 12 }}>
      <Line label={a('agency.id')} value={agency.publicId} ltr />
      <Line label={a('agency.owner')} value={agency.owner.nickname} />
      {owner && entry.owner && <Line label={a('agency.players')} value={n(entry.owner.playerCount)} />}
      {entry.membership && <Line label={a('agency.joinedAt')} value={inlineTime(entry.membership.joinedAt)} ltr />}
    </View>
    <Notice value={write.notice} />
    <View>
      <NavRow testID="agency-members" label={a('agency.members')} value={n(agency.memberCount)} href={{ pathname: '/agency/members', params: { agencyId: agency.id, owner: owner ? '1' : '' } }} />
      {owner && entry.owner && <>
        <View style={styles.divider} />{entry.owner.profileChange?.status === 'PENDING_REVIEW'
          ? <Row testID="agency-edit-pending" style={{ justifyContent: 'space-between', minHeight: 54, gap: 12 }}><Copy style={{ fontSize: 16 }}>{a('agency.edit')}</Copy><Copy style={{ color: colors.gold }}>{a('agency.edit.pending')}</Copy></Row>
          : <NavRow testID="agency-edit" label={a('agency.edit')} href={{ pathname: '/agency/edit', params: { agencyId: agency.id, name: agency.name, intro: agency.intro ?? '', hasCover: agency.coverUrl ? '1' : '' } }} />}
        {entry.owner.profileChange?.status === 'REJECTED' && <Copy testID="agency-edit-rejected" style={[styles.muted, { fontSize: 13, paddingBottom: 10 }]}>{a('agency.edit.rejectedLine')}</Copy>}
        <View style={styles.divider} /><NavRow testID="agency-review-join" label={a('agency.review.tabJoin')} value={n(entry.owner.pending.joinRequests)} href={{ pathname: '/agency/review', params: { agencyId: agency.id, tab: 'join' } }} />
        <View style={styles.divider} /><NavRow testID="agency-review-player" label={a('agency.review.tabPlayer')} value={n(entry.owner.pending.playerApplications)} href={{ pathname: '/agency/review', params: { agencyId: agency.id, tab: 'player' } }} />
        <View style={styles.divider} /><NavRow testID="agency-review-leave" label={a('agency.review.tabLeave')} value={n(entry.owner.pending.leaveRequests)} href={{ pathname: '/agency/review', params: { agencyId: agency.id, tab: 'leave' } }} />
        <View style={styles.divider} /><NavRow testID="agency-invite" label={a('agency.invitations')} href={{ pathname: '/agency/invite', params: { agencyId: agency.id } }} />
      </>}
      {!owner && !leave && entry.allowedActions.includes('REQUEST_LEAVE') && <><View style={styles.divider} />
        <NavRow testID="agency-leave" label={a('agency.leave')} href={{ pathname: '/agency/leave', params: { agencyId: agency.id, days: String(entry.leaveCooldownDays) } }} /></>}
    </View>
    {owner && <Copy style={styles.muted}>{a('agency.leave.ownerNotice')}</Copy>}
    {!owner && leave && <View testID="agency-leave-request" style={{ gap: 6 }}><Section>{a('agency.leave.request')}</Section>
      <Copy testID="agency-leave-status" style={{ fontWeight: '600', color: leave.status === 'WAITING_OWNER' || leave.status === 'WAITING_PLATFORM' ? colors.gold : colors.muted }}>{a(leaveStatusKey[leave.status])}</Copy>
      <Copy style={styles.muted}>{a(leaveLine(leave), { date: inlineTime(leave.ownerDeadlineAt) })}</Copy>
      {leave.ownerDecision?.reason ? <Copy style={styles.muted}>{a('agency.reason')}: {leave.ownerDecision.reason}</Copy> : null}
      {leave.status !== 'APPROVED' && <Copy style={styles.muted}>{a('agency.leave.stillMember')}</Copy>}
      {asking === 'WITHDRAW' ? <Confirm text={a('agency.leave.withdrawConfirm')} note={a('agency.leave.withdrawNote')} yes={a('agency.leave.withdraw')} busy={write.busy} onNo={() => setAsking(undefined)} onYes={() => act(leave, 'withdraw')} />
        : asking === 'APPEAL' ? <Confirm text={a('agency.leave.appealConfirm')} note={a('agency.leave.appealNote')} yes={a('agency.leave.appeal')} busy={write.busy} onNo={() => setAsking(undefined)} onYes={() => act(leave, 'appeal')} />
        : <Row style={{ gap: 16 }}>
          {leave.allowedActions.includes('WITHDRAW') && <TextLink testID="agency-leave-withdraw" label={a('agency.leave.withdraw')} onPress={() => setAsking('WITHDRAW')} />}
          {leave.allowedActions.includes('APPEAL') && <TextLink testID="agency-leave-appeal" label={a('agency.leave.appeal')} onPress={() => setAsking('APPEAL')} />}
          {(leave.status === 'PLATFORM_REJECTED' || leave.status === 'WITHDRAWN') && entry.allowedActions.includes('REQUEST_LEAVE') && <TextLink testID="agency-leave" label={a('agency.leave')}
            onPress={() => router.push({ pathname: '/agency/leave', params: { agencyId: agency.id, days: String(entry.leaveCooldownDays) } })} />}
        </Row>}
    </View>}
  </>;
}

export function AgencyJoin() {
  const a = useAgencyCopy();
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const list = usePages<AgencySearchResult>(q ? '/api/agencies/search' : null, { q }, item => item.id);
  const write = useWrite(list.reload);
  const [asking, setAsking] = useState<string>();
  const apply = (item: AgencySearchResult) => { setAsking(undefined); void write.run(() => agencyWrite('POST', '/api/agencies/' + encodeURIComponent(item.id) + '/join-requests'), 'agency.join.submitted'); };
  return <Screen title={a('agency.join')}>
    <Row style={{ gap: 10 }}><Input testID="agency-search-input" accessibilityLabel={a('agency.join.placeholder')} placeholder={a('agency.join.placeholder')} value={text} onChangeText={setText} maxLength={64}
      autoCapitalize="none" autoCorrect={false} returnKeyType="search" onSubmitEditing={() => setQ(text.trim())} style={{ flex: 1 }} />
      <Action testID="agency-search" label={a('agency.search')} disabled={!text.trim()} onPress={() => setQ(text.trim())} /></Row>
    <Notice value={write.notice} />
    {q ? <View><ListState list={list} empty="agency.join.empty" />
      {(list.items ?? []).map((item, index) => <View key={item.id} testID={'agency-result-' + item.publicId}>{index > 0 && <View style={styles.divider} />}
        <Person person={{ userId: item.id, nickname: item.name, avatarUrl: item.coverUrl }} detail={a('agency.id') + ' ' + item.publicId + ' · ' + a('agency.owner') + ' ' + item.owner.nickname}
          end={item.joinRequestPending ? <Copy style={{ fontSize: 13, fontWeight: '600', color: colors.gold }}>{a('agency.status.pending')}</Copy>
            : item.allowedActions.includes('APPLY_JOIN') && asking !== item.id ? <TextLink testID={'agency-apply-' + item.publicId} label={a('agency.join.apply')} onPress={() => { write.clear(); setAsking(item.id); }} /> : undefined} />
        {item.intro ? <Copy style={[styles.muted, { paddingBottom: 10 }]}>{item.intro}</Copy> : null}
        {asking === item.id && <Confirm text={a('agency.join.confirm')} yes={a('agency.join.apply')} busy={write.busy} onNo={() => setAsking(undefined)} onYes={() => apply(item)} />}
      </View>)}<More list={list} /></View> : null}
  </Screen>;
}

const memberFilters = [['ALL', 'agency.members.all'], ['PLAYERS', 'agency.members.players'], ['USERS', 'agency.members.users']] as const;
export function AgencyMembers() {
  const params = useLocalSearchParams<{ agencyId?: string; owner?: string }>();
  useAgencyId(params.agencyId);
  const a = useAgencyCopy();
  const [filter, setFilter] = useState<AgencyMemberFilter>('ALL');
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const base = '/api/agencies/' + encodeURIComponent(params.agencyId ?? '') + '/members';
  const list = usePages<AgencyMember>(params.agencyId ? base : null, { q: q || undefined, filter: filter === 'ALL' ? undefined : filter }, item => item.membershipId);
  const write = useWrite(list.reload);
  const [asking, setAsking] = useState<string>();
  const remove = (item: AgencyMember) => { setAsking(undefined); void write.run(() => agencyWrite('DELETE', base + '/' + encodeURIComponent(item.membershipId)), 'agency.remove.done'); };
  return <Screen title={a('agency.members')}>
    <Input testID="members-search" accessibilityLabel={a('agency.members.search')} placeholder={a('agency.members.search')} value={text} onChangeText={setText} maxLength={64} autoCapitalize="none" autoCorrect={false}
      returnKeyType="search" onSubmitEditing={() => setQ(text.trim())} />
    <Segments value={filter} onChange={setFilter} options={memberFilters.map(([key, label]) => [key, a(label)] as const)} />
    <Notice value={write.notice} />
    <View><ListState list={list} empty="agency.members.empty" />
      {(list.items ?? []).map((item, index) => <View key={item.membershipId} testID={'member-' + item.userId}>{index > 0 && <View style={styles.divider} />}
        <Person person={item} detail={a(item.isOwner ? 'agency.tag.owner' : item.platformRole === 'PLAYER' ? 'agency.tag.player' : 'agency.tag.user') + ' · ' + a('agency.joinedAt') + ' ' + inlineTime(item.joinedAt)}
          end={params.owner === '1' && !item.isOwner && asking !== item.membershipId ? <TextLink testID={'member-remove-' + item.userId} danger label={a('agency.remove')} onPress={() => { write.clear(); setAsking(item.membershipId); }} /> : undefined} />
        {asking === item.membershipId && <Confirm text={a('agency.remove.title')} note={a('agency.remove.consequence')} yes={a('agency.remove')} danger busy={write.busy} onNo={() => setAsking(undefined)} onYes={() => remove(item)} />}
      </View>)}<More list={list} /></View>
  </Screen>;
}

const leaveReasons = ['NO_TIME', 'JOIN_ANOTHER', 'MANAGEMENT', 'OTHER'] as const;
export function AgencyLeave() {
  const params = useLocalSearchParams<{ agencyId?: string; days?: string }>();
  useAgencyId(params.agencyId);
  const { locale } = useApp();
  const a = useAgencyCopy();
  const [reason, setReason] = useState<typeof leaveReasons[number]>();
  const [note, setNote] = useState('');
  const write = useWrite(() => undefined);
  const days = Number(params.days) || 0;
  const duration = formatDuration(locale, days, 'day');
  const submit = async () => {
    if (!reason || !params.agencyId) return;
    if (await write.run(() => agencyWrite('POST', '/api/agencies/' + encodeURIComponent(params.agencyId ?? '') + '/leave-requests', { reasonCode: reason, note: note.trim() }), 'agency.leave.submitted')) {
      if (router.canGoBack()) router.back(); else router.replace('/agency');
    }
  };
  return <Screen title={a('agency.leave')}>
    <View style={{ gap: 6 }}>{(['agency.leave.ruleReview', 'agency.leave.ruleTimeout', 'agency.leave.ruleMember'] as const).map(key => <Copy key={key} style={styles.muted}>{a(key)}</Copy>)}
      {days > 0 && <Copy style={styles.muted}>{a('agency.leave.ruleCooldown', { duration })}</Copy>}</View>
    <View accessibilityRole="radiogroup" style={{ gap: 4 }}><Section>{a('agency.leave.reasonLabel')}</Section>
      {leaveReasons.map(code => <Pressable key={code} accessibilityRole="radio" accessibilityState={{ selected: reason === code }} accessibilityLabel={a(leaveReasonKey[code])} testID={'leave-reason-' + code}
        onPress={() => setReason(code)} style={{ minHeight: 44, justifyContent: 'center' }}><Row style={{ gap: 10 }}>
          <View style={{ width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: reason === code ? colors.brand : colors.border, alignItems: 'center', justifyContent: 'center' }}>
            {reason === code && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.brand }} />}</View>
          <Copy style={{ flexShrink: 1 }}>{a(leaveReasonKey[code])}</Copy></Row></Pressable>)}</View>
    <View style={{ gap: 8 }}><Section>{a('agency.leave.noteLabel')}</Section>
      <Input testID="leave-note" accessibilityLabel={a('agency.leave.noteLabel')} value={note} onChangeText={setNote} maxLength={300} multiline style={{ minHeight: 96, textAlignVertical: 'top' }} /></View>
    <Notice value={write.notice} />
    <Action testID="leave-submit" label={write.busy ? a('agency.submitting') : a('agency.leave.submit')} disabled={!reason || write.busy} onPress={() => { void submit(); }} />
  </Screen>;
}

type ReviewTab = 'join' | 'player' | 'leave';
type ReviewItem = { id: string; version: number; person: AgencyPerson; detail: string; canDecide: boolean };
export function AgencyReview() {
  const params = useLocalSearchParams<{ agencyId?: string; tab?: string }>();
  useAgencyId(params.agencyId);
  const a = useAgencyCopy();
  const [tab, setTab] = useState<ReviewTab>(params.tab === 'player' || params.tab === 'leave' ? params.tab : 'join');
  const base = '/api/agencies/' + encodeURIComponent(params.agencyId ?? '');
  const joins = usePages<AgencyJoinRequest>(params.agencyId && tab === 'join' ? base + '/join-requests' : null, { status: 'PENDING_REVIEW' }, item => item.applicationId);
  const players = usePages<AgencyPlayerApplication>(params.agencyId && tab === 'player' ? base + '/player-applications' : null, { status: 'PENDING_REVIEW' }, item => item.applicationId);
  const leaves = usePages<AgencyLeaveRequest>(params.agencyId && tab === 'leave' ? base + '/leave-requests' : null, { status: 'WAITING_OWNER' }, item => item.requestId);
  const list = tab === 'join' ? joins : tab === 'player' ? players : leaves;
  const write = useWrite(list.reload);
  const [asking, setAsking] = useState<{ id: string; action: 'APPROVE' | 'REJECT' }>();
  const [reason, setReason] = useState('');
  const playerType = { FIRST_PLAYER: 'agency.review.playerFirst', ADD_GAME: 'agency.review.playerAddGame', EDIT_GAME: 'agency.review.playerEdit' } as const satisfies Record<string, AgencyMessageKey>;
  const rows: ReviewItem[] = tab === 'join' ? (joins.items ?? []).map(item => ({ id: item.applicationId, version: item.version, person: item.applicant, canDecide: item.allowedActions.includes('APPROVE'),
      detail: a(item.applicant.platformRole === 'PLAYER' ? 'agency.tag.player' : 'agency.tag.user') + ' · ' + inlineTime(item.submittedAt) }))
    : tab === 'player' ? (players.items ?? []).map(item => ({ id: item.applicationId, version: item.version, person: item.applicant, canDecide: item.allowedActions.includes('APPROVE'),
      detail: (item.type in playerType ? a(playerType[item.type as keyof typeof playerType]) + ' · ' : '') + item.gameName + ' · ' + inlineTime(item.submittedAt) }))
    : (leaves.items ?? []).map(item => ({ id: item.requestId, version: item.version, person: item.member, canDecide: item.allowedActions.includes('APPROVE'),
      detail: a(leaveReasonKey[item.reasonCode]) + (item.note ? ' · ' + item.note : '') + '\n' + a('agency.review.leaveDeadline', { date: inlineTime(item.ownerDeadlineAt) }) }));
  const decide = (item: ReviewItem, action: 'APPROVE' | 'REJECT') => {
    const text = reason.trim();
    if (action === 'REJECT' && !text) return;
    setAsking(undefined); setReason('');
    const path = tab === 'join' ? '/api/agencies/join-requests/' : tab === 'player' ? '/api/player/applications/' : '/api/agencies/leave-requests/';
    void write.run(() => agencyWrite('POST', path + encodeURIComponent(item.id) + '/decision', { action, expectedVersion: item.version, ...(action === 'REJECT' ? { reason: text } : {}) }),
      action === 'REJECT' ? 'agency.review.rejected' : tab === 'leave' ? 'agency.review.leaveForwarded' : 'agency.review.approved');
  };
  const approveText = tab === 'join' ? 'agency.review.approveJoinConfirm' : tab === 'player' ? 'agency.review.approvePlayerConfirm' : 'agency.review.approveLeaveConfirm';
  return <Screen title={a('agency.todo')}>
    <Segments value={tab} onChange={next => { setAsking(undefined); write.clear(); setTab(next); }} options={[['join', a('agency.review.shortJoin')], ['player', a('agency.review.shortPlayer')], ['leave', a('agency.review.shortLeave')]]} />
    <Notice value={write.notice} />
    <View><ListState list={list as ReturnType<typeof usePages<unknown>>} empty={tab === 'join' ? 'agency.review.emptyJoin' : tab === 'player' ? 'agency.review.emptyPlayer' : 'agency.review.emptyLeave'} />
      {rows.map((item, index) => <View key={item.id} testID={'review-' + item.person.userId}>{index > 0 && <View style={styles.divider} />}
        <Person person={item.person} detail={item.detail} />
        {asking?.id === item.id && asking.action === 'APPROVE' ? <Confirm text={a(approveText)} note={tab === 'leave' ? a('agency.review.approveLeaveNote') : undefined} yes={a('agency.review.approve')} busy={write.busy}
            onNo={() => setAsking(undefined)} onYes={() => decide(item, 'APPROVE')} />
          : asking?.id === item.id ? <View style={{ gap: 10, paddingBottom: 8 }}><Copy accessibilityRole="alert">{a('agency.review.rejectTitle')}</Copy>
            <Input testID="review-reason" accessibilityLabel={a('agency.review.reasonLabel')} placeholder={a('agency.review.reasonLabel')} value={reason} onChangeText={setReason} maxLength={300} multiline />
            <Row style={{ gap: 10 }}><View style={{ flex: 1 }}><Action testID="agency-confirm-no" label={a('agency.cancel')} secondary disabled={write.busy} onPress={() => { setAsking(undefined); setReason(''); }} /></View>
              <View style={{ flex: 1 }}><Action testID="agency-confirm-yes" label={a('agency.review.reject')} secondary danger disabled={write.busy || !reason.trim()} onPress={() => decide(item, 'REJECT')} /></View></Row></View>
          : item.canDecide ? <Row style={{ gap: 10, paddingBottom: 12 }}>
            <View style={{ flex: 1 }}><Action testID={'review-reject-' + item.person.userId} label={a('agency.review.reject')} secondary disabled={write.busy} onPress={() => { write.clear(); setReason(''); setAsking({ id: item.id, action: 'REJECT' }); }} /></View>
            <View style={{ flex: 1 }}><Action testID={'review-approve-' + item.person.userId} label={a('agency.review.approve')} disabled={write.busy} onPress={() => { write.clear(); setAsking({ id: item.id, action: 'APPROVE' }); }} /></View></Row> : null}
      </View>)}<More list={list as ReturnType<typeof usePages<unknown>>} /></View>
  </Screen>;
}

export function AgencyInvite() {
  const params = useLocalSearchParams<{ agencyId?: string }>();
  useAgencyId(params.agencyId);
  const a = useAgencyCopy();
  const base = '/api/agencies/' + encodeURIComponent(params.agencyId ?? '');
  const list = usePages<AgencyInvitation>(params.agencyId ? base + '/invitations' : null, {}, item => item.invitationId);
  const write = useWrite(list.reload);
  const [userId, setUserId] = useState('');
  const [asking, setAsking] = useState<string>();
  const send = async () => {
    const id = userId.trim();
    if (!id) return;
    if (await write.run(() => agencyWrite('POST', base + '/invitations', { userId: id }), 'agency.invite.sent')) setUserId('');
  };
  const revoke = (item: AgencyInvitation) => { setAsking(undefined); void write.run(() => agencyWrite('POST', '/api/agencies/invitations/' + encodeURIComponent(item.invitationId) + '/revoke', { expectedVersion: item.version }), 'agency.invite.revokeDone'); };
  return <Screen title={a('agency.invitations')}>
    <Row style={{ gap: 10 }}><Input testID="invite-user" accessibilityLabel={a('agency.invite.placeholder')} placeholder={a('agency.invite.placeholder')} value={userId} onChangeText={setUserId} maxLength={64} autoCapitalize="none" autoCorrect={false} style={{ flex: 1 }} />
      <Action testID="invite-send" label={a('agency.invite.send')} disabled={!userId.trim() || write.busy} onPress={() => { void send(); }} /></Row>
    <Notice value={write.notice} />
    <View><Section>{a('agency.invite.history')}</Section><ListState list={list} empty="agency.invite.empty" />
      {(list.items ?? []).map((item, index) => <View key={item.invitationId} testID={'sent-invitation-' + item.invitee.userId}>{index > 0 && <View style={styles.divider} />}
        <Person person={item.invitee} detail={a(invitationStatusKey[item.status]) + ' · ' + a('agency.invite.sentAt') + ' ' + inlineTime(item.sentAt)}
          end={item.allowedActions.includes('REVOKE') && asking !== item.invitationId ? <TextLink testID={'invite-revoke-' + item.invitee.userId} danger label={a('agency.invite.revoke')} onPress={() => { write.clear(); setAsking(item.invitationId); }} /> : undefined} />
        {asking === item.invitationId && <Confirm text={a('agency.invite.revokeConfirm')} yes={a('agency.invite.revoke')} danger busy={write.busy} onNo={() => setAsking(undefined)} onYes={() => revoke(item)} />}
      </View>)}<More list={list} /></View>
  </Screen>;
}

export function AgencyCreate() {
  const params = useLocalSearchParams<{ applicationId?: string; version?: string; name?: string; intro?: string }>();
  const a = useAgencyCopy();
  const [name, setName] = useState(params.name ?? '');
  const [intro, setIntro] = useState(params.intro ?? '');
  const write = useWrite(() => undefined);
  const valid = name.trim().length >= 2 && name.trim().length <= 30;
  const submit = async () => {
    if (!valid) return;
    const body = { name: name.trim(), intro: intro.trim() };
    const sent = await write.run(() => params.applicationId
      ? agencyWrite('PUT', '/api/agencies/applications/' + encodeURIComponent(params.applicationId), { ...body, expectedVersion: Number(params.version) })
      : agencyWrite('POST', '/api/agencies/applications', body), 'agency.create.submitted');
    if (sent) { if (router.canGoBack()) router.back(); else router.replace('/agency'); }
  };
  return <Screen title={a(params.applicationId ? 'agency.create.resubmit' : 'agency.create')}>
    <View style={{ gap: 8 }}><Section>{a('agency.form.name')}</Section>
      <Input testID="agency-form-name" accessibilityLabel={a('agency.form.name')} value={name} onChangeText={setName} maxLength={30} />
      {name.length > 0 && !valid && <Copy style={{ color: colors.gold, fontSize: 13 }}>{a('agency.error.fieldName')}</Copy>}</View>
    <View style={{ gap: 8 }}><Section>{a('agency.form.intro')}</Section>
      <Input testID="agency-form-intro" accessibilityLabel={a('agency.form.intro')} value={intro} onChangeText={setIntro} maxLength={300} multiline style={{ minHeight: 110, textAlignVertical: 'top' }} /></View>
    <Notice value={write.notice} />
    <Action testID="agency-form-submit" label={write.busy ? a('agency.submitting') : a('agency.create.submit')} disabled={!valid || write.busy} onPress={() => { void submit(); }} />
  </Screen>;
}

/** The owner edits the agency name, introduction and cover. The change goes to platform review; the current profile stays until then. */
export function AgencyEdit() {
  const params = useLocalSearchParams<{ agencyId: string; name?: string; intro?: string; hasCover?: string }>();
  useAgencyId(params.agencyId);
  const a = useAgencyCopy();
  const [name, setName] = useState(params.name ?? '');
  const [intro, setIntro] = useState(params.intro ?? '');
  const [cover, setCover] = useState<{ uri: string; key: string }>();
  const [uploading, setUploading] = useState(false);
  const [coverFailed, setCoverFailed] = useState<AgencyMessageKey>();
  const write = useWrite(() => undefined);
  const valid = name.trim().length >= 2 && name.trim().length <= 30;
  const pick = async () => {
    const image = await pickImage().catch(() => null);
    if (!image || uploading) return;
    setUploading(true); setCoverFailed(undefined);
    try { setCover({ uri: image.uri, key: await signedUpload(api, 'agency_cover', image) }); }
    catch (failure) { setCoverFailed(failure instanceof Error && failure.message === 'UPLOAD_INVALID' ? 'agency.error.fieldCover' : 'agency.form.coverFailed'); }
    finally { setUploading(false); }
  };
  const submit = async () => {
    if (!valid || uploading) return;
    const sent = await write.run(() => agencyWrite('POST', '/api/agencies/' + encodeURIComponent(params.agencyId) + '/profile-changes',
      agencyProfileInput(name, intro, cover?.key)), 'agency.edit.submitted');
    if (sent) { if (router.canGoBack()) router.back(); else router.replace('/agency'); }
  };
  return <Screen title={a('agency.edit')}>
    <Copy style={styles.muted}>{a('agency.edit.pendingNote')}</Copy>
    <View style={{ gap: 8 }}><Section>{a('agency.form.cover')}</Section>
      {cover && <Image source={{ uri: cover.uri }} contentFit="cover" style={{ width: 96, height: 96, borderRadius: 16, backgroundColor: colors.border }} />}
      <TextLink testID="agency-form-cover" label={a(uploading ? 'agency.form.coverUploading' : cover || params.hasCover ? 'agency.form.coverChange' : 'agency.form.coverUpload')} disabled={uploading || write.busy} onPress={() => { void pick(); }} />
      {coverFailed && <Copy accessibilityRole="alert" style={{ color: colors.gold, fontSize: 13 }}>{a(coverFailed)}</Copy>}</View>
    <View style={{ gap: 8 }}><Section>{a('agency.form.name')}</Section>
      <Input testID="agency-form-name" accessibilityLabel={a('agency.form.name')} value={name} onChangeText={setName} maxLength={30} />
      {name.length > 0 && !valid && <Copy style={{ color: colors.gold, fontSize: 13 }}>{a('agency.error.fieldName')}</Copy>}</View>
    <View style={{ gap: 8 }}><Section>{a('agency.form.intro')}</Section>
      <Input testID="agency-form-intro" accessibilityLabel={a('agency.form.intro')} value={intro} onChangeText={setIntro} maxLength={300} multiline style={{ minHeight: 110, textAlignVertical: 'top' }} /></View>
    <Notice value={write.notice} />
    <Action testID="agency-edit-submit" label={write.busy ? a('agency.submitting') : a('agency.edit.submit')} disabled={!valid || write.busy || uploading} onPress={() => { void submit(); }} />
  </Screen>;
}
