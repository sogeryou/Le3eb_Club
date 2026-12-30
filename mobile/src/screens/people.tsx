import React, { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Action, Ask, Avatar, Copy, PageHeader, Row, Segments, SignInPrompt, Status, TextLink, styles, colors } from '../components/ui';
import { useApp } from '../providers/app-provider';
import { api } from '../lib/runtime';
import { useResource } from '../lib/use-resource';
import { formatOrderTime } from '../lib/locale';
import { peopleTabs, relation, relationError, reportStatusKey, reportTargetKey, rowAction, type PeopleTab } from '../lib/social';
import type { RelationshipAction, RelationshipSnapshot } from '../../../shared/social';
import type { MyReportView } from '../../../shared/moderation';
import type { MobileMessageKey } from '../../../shared/mobileMessages';

/** Follow and block for one account, as shown on a profile. Blocking asks first and then leaves the profile. */
export function RelationActions({ userId, name, onBlocked }: { userId: string; name: string; onBlocked: () => void }) {
  const { t, user } = useApp();
  const { data, set } = useResource<RelationshipSnapshot>('/api/relationships', { auth: true, enabled: Boolean(user) });
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<MobileMessageKey>();
  if (!user || !data) return null;
  const state = relation(data, userId);
  const change = async (action: RelationshipAction) => {
    if (busy) return;
    setBusy(true); setError(undefined);
    try {
      set(await api.request<RelationshipSnapshot>('/api/relationships', { method: 'PUT', body: { userId, action } }));
      setAsking(false);
      if (action === 'block') onBlocked();
    } catch (failure) { setError(relationError(failure)); } finally { setBusy(false); }
  };
  return <View style={{ gap: 10 }}>
    {!state.blocked && <Action testID="relation-follow" secondary={state.following} disabled={busy} label={t(state.following ? 'mobile.unfollow' : state.followsMe ? 'mobile.followBack' : 'mobile.follow')} onPress={() => { void change(state.following ? 'unfollow' : 'follow'); }} />}
    {asking ? <Ask id="relation-block" danger text={t('mobile.blockAsk').replace('{name}', name)} note={t('mobile.blockNote')} yes={t('mobile.block')} no={t('mobile.cancel')} busy={busy} onYes={() => { void change('block'); }} onNo={() => setAsking(false)} />
      : <View style={{ alignItems: 'center' }}><TextLink testID="relation-block" danger={!state.blocked} disabled={busy} label={t(state.blocked ? 'mobile.unblock' : 'mobile.block')} onPress={() => { if (state.blocked) void change('unblock'); else { setError(undefined); setAsking(true); } }} /></View>}
    {error && <Copy accessibilityRole="alert" style={{ color: colors.danger }}>{t(error)}</Copy>}
  </View>;
}

/** Friends, following, followers and blocked accounts. */
export function People() {
  const params = useLocalSearchParams<{ tab?: string }>();
  const { t, user } = useApp();
  const [tab, setTab] = useState<PeopleTab>(peopleTabs.includes(params.tab as PeopleTab) ? params.tab as PeopleTab : 'friends');
  const { data, loading, error, retry, set } = useResource<RelationshipSnapshot>('/api/relationships', { auth: true, enabled: Boolean(user) });
  const [busy, setBusy] = useState<string>();
  const [failed, setFailed] = useState<MobileMessageKey>();
  useFocusEffect(useCallback(() => { retry(); }, [retry]));
  const change = async (userId: string, action: RelationshipAction) => {
    if (busy) return;
    setBusy(userId); setFailed(undefined);
    try { set(await api.request<RelationshipSnapshot>('/api/relationships', { method: 'PUT', body: { userId, action } })); }
    catch (failure) { setFailed(relationError(failure)); } finally { setBusy(undefined); }
  };
  const list = data?.[tab] ?? [];
  return <SafeAreaView edges={['top']} style={styles.page}><PageHeader title={t('mobile.people')} />
    {!user ? <SignInPrompt /> : <ScrollView testID="people-screen" contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={loading && Boolean(data)} onRefresh={retry} tintColor={colors.muted} />}>
      <Segments value={tab} onChange={value => { setFailed(undefined); setTab(value); }} options={[['friends', t('mobile.tabFriends')], ['following', t('mobile.tabFollowing')], ['followers', t('mobile.tabFollowers')], ['blocked', t('mobile.tabBlocked')]]} />
      {failed && <Copy accessibilityRole="alert" style={{ color: colors.danger }}>{t(failed)}</Copy>}
      {!data ? <Status loading={loading} error={error} retry={retry} /> : !list.length ? <Copy testID="people-empty" style={styles.muted}>{t(tab === 'blocked' ? 'mobile.emptyBlocked' : 'mobile.emptyPeople')}</Copy>
        : <View>{list.map((person, index) => {
          const action = rowAction(tab, data, person.id);
          const open = tab !== 'blocked' && person.companionId ? () => router.push({ pathname: '/companion/[id]', params: { id: person.companionId! } }) : undefined;
          return <View key={person.id} testID={'person-' + person.id}>{index > 0 && <View style={styles.divider} />}
            <Row style={{ gap: 12, minHeight: 64 }}><Avatar uri={person.avatarUrl} size={44} />
              <Copy numberOfLines={1} onPress={open} style={{ flex: 1, fontSize: 16 }}>{person.name}</Copy>
              {action && <TextLink testID={'person-' + action.action + '-' + person.id} label={t(action.label)} disabled={Boolean(busy)} onPress={() => { void change(person.id, action.action); }} />}</Row></View>;
        })}</View>}
    </ScrollView>}
  </SafeAreaView>;
}

/** Every report the signed-in user has filed and its status, newest first. */
export function MyReports() {
  const { t, user } = useApp();
  const { data, loading, error, retry } = useResource<MyReportView[]>('/api/moderation/reports', { auth: true, enabled: Boolean(user) });
  useFocusEffect(useCallback(() => { retry(); }, [retry]));
  return <SafeAreaView edges={['top']} style={styles.page}><PageHeader title={t('mobile.myReports')} />
    {!user ? <SignInPrompt /> : <ScrollView testID="my-reports-screen" contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={loading && Boolean(data)} onRefresh={retry} tintColor={colors.muted} />}>
      {!data ? <Status loading={loading} error={error} retry={retry} /> : !data.length ? <Copy testID="my-reports-empty" style={styles.muted}>{t('mobile.emptyReports')}</Copy>
        : <View>{data.map((report, index) => <View key={report.id} testID={'my-report-' + report.id}>{index > 0 && <View style={styles.divider} />}
          <View style={{ gap: 4, paddingVertical: 12 }}>
            <Row style={{ justifyContent: 'space-between', gap: 12 }}><Copy style={{ fontSize: 16 }}>{t(reportTargetKey(report.targetType))}</Copy>
              <Copy style={{ color: report.status === 'PENDING' ? colors.gold : colors.muted }}>{t(reportStatusKey(report.status))}</Copy></Row>
            <Copy numberOfLines={3} style={styles.muted}>{report.reason}</Copy>
            <Copy style={[styles.muted, { fontSize: 13, writingDirection: 'ltr' }]}>{formatOrderTime(report.createdAt)}</Copy>
          </View></View>)}</View>}
    </ScrollView>}
  </SafeAreaView>;
}
