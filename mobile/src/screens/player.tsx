import React, { useCallback, useRef, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Action, Ask, Copy, Input, PageHeader, Row, Segments, SignInPrompt, Status, TextLink, styles, colors } from '../components/ui';
import { WorkStats } from '../components/WorkStats';
import type { PlayerWork } from '../../../shared/playerWork';
import { useApp } from '../providers/app-provider';
import { api } from '../lib/runtime';
import { useResource } from '../lib/use-resource';
import { formatNumber } from '../lib/locale';
import { unitKey } from '../lib/orders';
import { playerErrorKey, playerText, priceRange, serviceInput, serviceLimits, serviceProblem, type PlayerMessageKey, type ServiceDraft } from '../lib/player';
import { newIdempotencyKey } from '../../../shared/diamondMoney';
import type { PlayerCenterEntry, PlayerGamePolicy, PlayerGameSummary, PlayerServiceItem, PlayerWorkStatus } from '../../../shared/playerApplications';

export function usePlayerCopy() {
  const { locale } = useApp();
  return useCallback((key: PlayerMessageKey, vars?: Record<string, string | number>) => playerText(locale, key, vars), [locale]);
}
/** Every player write carries an Idempotency-Key. */
export const playerWrite = <T,>(method: 'POST' | 'PATCH' | 'PUT' | 'DELETE', path: string, body?: object) =>
  api.request<T>(path, { method, body: body ?? {}, headers: { 'Idempotency-Key': newIdempotencyKey('pl') } });
type Games = { playerId: string; games: PlayerGameSummary[] };
const statusKeys = { ONLINE: 'mobile.online', BUSY: 'mobile.busy', OFFLINE: 'mobile.offline' } as const;

/** A companion's own page: whether they take orders now, and the services of each game. */
export function PlayerCenter() {
  const { user } = useApp();
  return <PlayerCenterContent key={user?.id} />;
}

function PlayerCenterContent() {
  const { t, locale, user } = useApp();
  const p = usePlayerCopy();
  const signedIn = Boolean(user);
  const center = useResource<PlayerCenterEntry>('/api/player/me/center', { auth: true, enabled: signedIn });
  const games = useResource<Games>('/api/player/me/games', { auth: true, enabled: signedIn });
  const work = useResource<PlayerWork>('/api/player/me/work-stats', { auth: true, enabled: signedIn && center.data?.eligibilityStatus === 'APPROVED' });
  const reloadCenter = center.retry, reloadGames = games.retry, reloadWork = work.retry;
  const reload = useCallback(() => { reloadCenter(); reloadGames(); reloadWork(); }, [reloadCenter, reloadGames, reloadWork]);
  const first = useRef(true);
  useFocusEffect(useCallback(() => { if (first.current) first.current = false; else reload(); }, [reload]));
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; failed: boolean }>();
  const [asking, setAsking] = useState<string>();
  const run = async (send: () => Promise<unknown>, done?: PlayerMessageKey) => {
    if (busy) return;
    setBusy(true); setNotice(undefined); setAsking(undefined);
    try { await send(); if (done) setNotice({ text: p(done), failed: false }); }
    catch (error) { setNotice({ text: p(playerErrorKey(error)), failed: true }); }
    finally { setBusy(false); reload(); }
  };
  const data = center.data;
  const allowed = (status: PlayerWorkStatus) => data?.allowedActions.includes(('SET_' + status) as 'SET_ONLINE') ?? false;
  const setStatus = (workStatus: PlayerWorkStatus) => { if (workStatus !== data?.workStatus && allowed(workStatus)) void run(() => playerWrite('PATCH', '/api/player/me/work-status', { workStatus })); };
  const approved = data?.eligibilityStatus === 'APPROVED';
  return <SafeAreaView edges={['top']} style={styles.page}><PageHeader title={t('mobile.playerCenter')} />
    {!signedIn ? <SignInPrompt /> : <ScrollView testID="player-center" contentContainerStyle={[styles.content, { paddingTop: 8, gap: 16 }]}
      refreshControl={<RefreshControl refreshing={Boolean(data) && (center.loading || games.loading || work.loading)} onRefresh={reload} tintColor={colors.accent} />}>
      <Status loading={center.loading && !data} error={center.error && !data} retry={reload} />
      {data && !approved && <FirstApplication data={data} busy={busy} asking={asking} setAsking={setAsking} run={run} />}
      {data && !approved && notice && <Copy accessibilityRole="alert" testID="player-notice" style={{ color: notice.failed ? colors.gold : colors.text }}>{notice.text}</Copy>}
      {data && approved && <>
        <View style={{ gap: 6 }}><Copy style={[styles.muted, { fontWeight: '600' }]}>{t('mobile.workStatus')}</Copy>
          <Segments value={data.workStatus ?? 'OFFLINE'} onChange={setStatus} options={(['ONLINE', 'BUSY', 'OFFLINE'] as const).map(status => [status, t(statusKeys[status])] as const)} /></View>
        {notice && <Copy accessibilityRole="alert" testID="player-notice" style={{ color: notice.failed ? colors.gold : colors.text }}>{notice.text}</Copy>}
        <Status loading={work.loading && !work.data} error={work.error} retry={reloadWork} />
        {work.data && !work.error && <WorkStats data={work.data} />}
        <Row style={{ justifyContent: 'space-between' }}><Copy style={styles.section}>{p('player.games.title')}</Copy>
          {data.allowedActions.includes('ADD_GAME') && <TextLink testID="player-add-game" label={p('player.games.add')} onPress={() => apply('ADD_GAME')} />}</Row>
        <Status loading={games.loading && !games.data} error={games.error && !games.data} retry={reload} />
        {games.data && !games.data.games.length && <Copy style={styles.muted}>{p('player.games.empty')}</Copy>}
        {games.data?.games.map(game => {
          const live = game.services.filter(service => !service.deletedAt);
          return <View key={game.playerGameId} testID={'player-game-' + game.gameId} style={{ gap: 4 }}>
            <View style={styles.divider} />
            <Row style={{ justifyContent: 'space-between', paddingTop: 12 }}><Copy style={{ fontSize: 17, fontWeight: '700', flexShrink: 1 }}>{game.gameName}</Copy>
              <Copy style={styles.muted}>{p('player.service.slots', { used: formatNumber(locale, live.length), max: formatNumber(locale, game.maxServicesPerGame) })}</Copy></Row>
            {game.status === 'PENDING_REVIEW' && <Copy style={{ color: colors.gold, fontSize: 13, fontWeight: '600' }}>{p('player.games.pending')}</Copy>}
            {game.status === 'REJECTED' && <Copy style={styles.muted}>{game.latestRejectionReason ? p('player.games.rejected', { reason: game.latestRejectionReason }) : p('player.games.rejectedNoReason')}</Copy>}
            {game.status === 'REJECTED' && <TextLink testID={'game-resubmit-' + game.gameId} label={p('player.games.resubmit')} onPress={() => apply('ADD_GAME', game.gameId, game.latestRejectionReason)} />}
            {game.status === 'APPROVED' && game.pendingApplicationId && <Copy style={{ color: colors.gold, fontSize: 13, fontWeight: '600' }}>{p('player.games.editPending')}</Copy>}
            {game.status === 'APPROVED' && !game.pendingApplicationId && game.latestRejectionReason && <Copy style={styles.muted}>{p('player.games.editRejected', { reason: game.latestRejectionReason })}</Copy>}
            {game.status === 'APPROVED' && !game.pendingApplicationId && <TextLink testID={'game-edit-' + game.gameId} label={p(game.latestRejectionReason ? 'player.games.resubmit' : 'player.apply.titleEdit')}
              onPress={() => apply('EDIT_GAME_PROFILE', game.gameId, game.latestRejectionReason)} />}
            {game.status === 'APPROVED' && !live.length && <Copy style={styles.muted}>{p('player.games.noServices')}</Copy>}
            {live.map(service => <ServiceRow key={service.serviceId} service={service} last={live.length === 1} game={game.gameName} asking={asking} setAsking={setAsking} busy={busy} run={run} />)}
            {game.status === 'APPROVED' && live.length < game.maxServicesPerGame && <TextLink testID={'service-add-' + game.gameId} label={p('player.service.addService')}
              onPress={() => router.push({ pathname: '/player/service', params: { gameId: game.gameId } })} />}
          </View>;
        })}
      </>}
    </ScrollView>}
  </SafeAreaView>;
}

const apply = (type: 'FIRST_PLAYER' | 'ADD_GAME' | 'EDIT_GAME_PROFILE', gameId?: string, reason?: string | null) =>
  router.push({ pathname: '/player/apply', params: { type, ...(gameId ? { gameId } : {}), ...(reason ? { reason } : {}) } });

/** Before approval: start, continue or resubmit the first application, or withdraw it while it waits. */
function FirstApplication({ data, busy, asking, setAsking, run }: { data: PlayerCenterEntry; busy: boolean; asking?: string; setAsking: (id?: string) => void; run: (send: () => Promise<unknown>, done?: PlayerMessageKey) => Promise<void> }) {
  const p = usePlayerCopy();
  const first = data.firstApplication;
  const can = (action: PlayerCenterEntry['allowedActions'][number]) => data.allowedActions.includes(action);
  const reason = first?.decision?.reason ?? null;
  if (data.blockedReason) return <Copy accessibilityRole="alert" style={styles.muted}>{p('player.first.blocked')}</Copy>;
  if (first?.status === 'PENDING_REVIEW') return <View testID="first-pending" style={{ gap: 8 }}><Copy style={styles.section}>{p('player.first.pendingTitle')}</Copy>
    <Copy style={styles.muted}>{p('player.first.pending', { game: first.gameName })}</Copy>
    {can('WITHDRAW_FIRST_APPLICATION') && (asking === first.applicationId
      ? <Ask id="first-withdraw" text={p('player.first.withdrawConfirm')} yes={p('player.first.withdraw')} no={p('player.first.cancel')} danger busy={busy} onNo={() => setAsking(undefined)}
        onYes={() => { void run(() => playerWrite('POST', '/api/player/applications/' + encodeURIComponent(first.applicationId) + '/withdraw', { expectedVersion: first.version }), 'player.first.withdrawn'); }} />
      : <TextLink testID="first-withdraw" danger label={p('player.first.withdraw')} disabled={busy} onPress={() => setAsking(first.applicationId)} />)}</View>;
  if (first && can('RESUBMIT_FIRST_APPLICATION')) return <View testID="first-rejected" style={{ gap: 12 }}>
    <Copy style={styles.muted}>{reason ? p('player.first.rejected', { game: first.gameName, reason }) : p('player.first.rejectedNoReason', { game: first.gameName })}</Copy>
    <Action testID="player-apply-first" label={p('player.first.resubmit')} onPress={() => apply('FIRST_PLAYER', first.gameId, reason)} /></View>;
  if (first && can('CONTINUE_DRAFT')) return <View style={{ gap: 12 }}><Action testID="player-apply-first" label={p('player.first.continue', { game: first.gameName })} onPress={() => apply('FIRST_PLAYER', first.gameId)} />
    {can('START_FIRST_APPLICATION') && <TextLink testID="player-apply-other" label={p('player.first.chooseTitle')} onPress={() => apply('FIRST_PLAYER')} />}</View>;
  return <View style={{ gap: 12 }}><Copy style={styles.muted}>{p('player.first.chooseSubtitle')}</Copy>
    {(can('START_FIRST_APPLICATION') || can('CONTINUE_DRAFT')) && <Action testID="player-apply-first" label={p('player.first.title')} onPress={() => apply('FIRST_PLAYER')} />}</View>;
}

function ServiceRow({ service, last, game, asking, setAsking, busy, run }: { service: PlayerServiceItem; last: boolean; game: string; asking?: string; setAsking: (id?: string) => void; busy: boolean;
  run: (send: () => Promise<unknown>, done?: PlayerMessageKey) => Promise<void> }) {
  const { t, locale } = useApp();
  const p = usePlayerCopy();
  const path = '/api/player/services/' + encodeURIComponent(service.serviceId);
  return <View testID={'service-' + service.serviceId} style={{ paddingVertical: 8, gap: 2 }}>
    <Row style={{ justifyContent: 'space-between', gap: 12 }}><Copy numberOfLines={1} style={{ fontWeight: '600', flexShrink: 1 }}>{service.name}</Copy>
      <Copy style={{ fontWeight: '700' }}>{formatNumber(locale, service.unitPrice)} {t(service.unitPrice === 1 ? 'mobile.coin' : 'mobile.coins')} / {t(unitKey(service.unit))}</Copy></Row>
    <Copy numberOfLines={2} style={styles.muted}>{service.description}</Copy>
    {!service.listed && <Copy style={{ color: colors.gold, fontSize: 13, fontWeight: '600' }}>{p('player.service.paused')}</Copy>}
    {asking === service.serviceId ? <Ask id="service-delete" text={last ? p('player.service.deleteLastTitle') : p('player.service.deleteConfirm')} note={last ? p('player.service.deleteLastConfirm', { game }) : undefined}
        yes={p('player.service.delete')} no={p('player.service.cancel')} danger busy={busy} onNo={() => setAsking(undefined)} onYes={() => { void run(() => playerWrite('DELETE', path), 'player.service.deleted'); }} />
      : <Row style={{ gap: 18 }}>
        <TextLink testID={'service-edit-' + service.serviceId} label={p('player.games.edit')} disabled={busy} onPress={() => router.push({ pathname: '/player/service', params: { gameId: service.gameId, serviceId: service.serviceId } })} />
        <TextLink testID={'service-toggle-' + service.serviceId} label={p(service.listed ? 'player.service.pause' : 'player.service.resume')} disabled={busy}
          onPress={() => { void run(() => playerWrite('PATCH', path, { listed: !service.listed }), service.listed ? 'player.service.pausedDone' : 'player.service.resumedDone'); }} />
        <TextLink testID={'service-delete-' + service.serviceId} danger label={p('player.service.delete')} disabled={busy} onPress={() => setAsking(service.serviceId)} />
      </Row>}
  </View>;
}

/** The four fields of a service; used here and inside a game application. */
export function ServiceFields({ draft, onChange, policy }: { draft: ServiceDraft; onChange: (next: ServiceDraft) => void; policy: PlayerGamePolicy }) {
  const { t, locale } = useApp();
  const p = usePlayerCopy();
  const range = priceRange(policy, draft.unit);
  const label = { color: colors.muted, fontSize: 13, fontWeight: '600' } as const;
  return <View style={{ gap: 14 }}>
    <View style={{ gap: 8 }}><Copy style={label}>{p('player.apply.serviceName')}</Copy>
      <Input testID="service-name" accessibilityLabel={p('player.apply.serviceName')} value={draft.name} onChangeText={name => onChange({ ...draft, name })} maxLength={serviceLimits.nameMax} /></View>
    <View style={{ gap: 8 }}><Copy style={label}>{p('player.apply.serviceDescription')}</Copy>
      <Input testID="service-description" accessibilityLabel={p('player.apply.serviceDescription')} value={draft.description} onChangeText={description => onChange({ ...draft, description })}
        maxLength={serviceLimits.descriptionMax} multiline style={{ minHeight: 84, textAlignVertical: 'top' }} /></View>
    {policy.allowedUnits.length > 1 && <View style={{ gap: 2 }}><Copy style={label}>{p('player.apply.unit')}</Copy>
      <Segments value={draft.unit} onChange={unit => onChange({ ...draft, unit })} options={policy.allowedUnits.map(unit => [unit, t(unitKey(unit))] as const)} /></View>}
    <View style={{ gap: 8 }}><Copy style={label}>{p('player.apply.price')}</Copy>
      <Input testID="service-price" accessibilityLabel={p('player.apply.price')} value={draft.price} onChangeText={price => onChange({ ...draft, price: price.replace(/\D/g, '').slice(0, 7) })} keyboardType="number-pad" inputMode="numeric"
        style={{ textAlign: 'left', writingDirection: 'ltr' }} />
      {range && <Copy style={styles.muted}>{p('player.apply.priceRange', { min: formatNumber(locale, range.minCoins), max: formatNumber(locale, range.maxCoins) })}</Copy>}</View>
  </View>;
}

export function ServiceForm() {
  const params = useLocalSearchParams<{ gameId?: string; serviceId?: string }>();
  const { user } = useApp();
  const p = usePlayerCopy();
  const signedIn = Boolean(user) && Boolean(params.gameId);
  const policy = useResource<PlayerGamePolicy>('/api/player/games/' + encodeURIComponent(params.gameId ?? '') + '/policy', { auth: true, enabled: signedIn });
  const games = useResource<Games>('/api/player/me/games', { auth: true, enabled: signedIn && Boolean(params.serviceId) });
  const current = games.data?.games.flatMap(game => game.services).find(service => service.serviceId === params.serviceId);
  const [draft, setDraft] = useState<ServiceDraft>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const ready = policy.data && (!params.serviceId || current);
  const value: ServiceDraft | undefined = draft ?? (policy.data ? current ? { name: current.name, description: current.description, unit: current.unit, price: String(current.unitPrice) }
    : params.serviceId ? undefined : { name: '', description: '', unit: policy.data.allowedUnits[0] ?? 'hour', price: '' } : undefined);
  const save = async () => {
    if (!policy.data || !value || busy) return;
    const problem = serviceProblem(value, policy.data);
    if (problem) { setError(p(problem.key, problem.vars)); return; }
    setBusy(true); setError('');
    try {
      const body = { ...serviceInput(value), policyVersion: policy.data.policyVersion };
      if (params.serviceId) await playerWrite('PATCH', '/api/player/services/' + encodeURIComponent(params.serviceId), body);
      else await playerWrite('POST', '/api/player/games/' + encodeURIComponent(params.gameId ?? '') + '/services', body);
      if (router.canGoBack()) router.back(); else router.replace('/player');
    } catch (failure) {
      const key = playerErrorKey(failure);
      if (key === 'player.error.stale') policy.retry();
      setError(p(key === 'player.error.field' ? 'player.service.priceRejected' : key));
      setBusy(false);
    }
  };
  return <SafeAreaView edges={['top', 'bottom']} style={styles.page}><PageHeader title={p(params.serviceId ? 'player.service.titleEdit' : 'player.service.titleAdd')} />
    {!user ? <SignInPrompt /> : <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, { paddingTop: 8, gap: 16 }]}>
      <Status loading={!ready && (policy.loading || games.loading)} error={!ready && (policy.error || games.error || (Boolean(games.data) && !current))} retry={() => { policy.retry(); games.retry(); }} />
      {ready && policy.data && value && <>
        <ServiceFields draft={value} onChange={next => { setDraft(next); setError(''); }} policy={policy.data} />
        {error ? <Copy accessibilityRole="alert" testID="service-error" style={{ color: colors.gold }}>{error}</Copy> : null}
        <Action testID="service-save" label={busy ? p('player.service.saving') : p('player.service.save')} disabled={busy} onPress={() => { void save(); }} />
      </>}
    </ScrollView>}
  </SafeAreaView>;
}
