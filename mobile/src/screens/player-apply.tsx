import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Image, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { Action, Copy, Input, PageHeader, Row, SignInPrompt, Status, TextLink, styles, colors } from '../components/ui';
import { useApp } from '../providers/app-provider';
import { api } from '../lib/runtime';
import { useResource } from '../lib/use-resource';
import { MobileApiError } from '../lib/client';
import { pickImage } from '../lib/pick-image';
import { signedUpload } from '../lib/uploads';
import { applyFields, applyFormFrom, applyInput, applyProblem, playerErrorKey, serviceLimits, type ApplyForm, type ApplyProblem, type ApplyType, type PlayerMessageKey } from '../lib/player';
import { ServiceFields, playerWrite, usePlayerCopy } from './player';
import type { DirectoryGame } from '../../../shared/contracts';
import type { PlayerDraftDetail, PlayerGameEdit, PlayerGamePolicy, PlayerGameSummary } from '../../../shared/playerApplications';

const types: readonly ApplyType[] = ['FIRST_PLAYER', 'ADD_GAME', 'EDIT_GAME_PROFILE'];
const titles = { FIRST_PLAYER: 'player.apply.titleFirst', ADD_GAME: 'player.apply.titleAdd', EDIT_GAME_PROFILE: 'player.apply.titleEdit' } as const;
const fieldLabels = { rank: 'player.apply.rank', server: 'player.apply.server', role: 'player.apply.role', platform: 'player.apply.platform', style: 'player.apply.style' } as const;
const label = { color: colors.muted, fontSize: 13, fontWeight: '600' } as const;
const privateImage = (key: string) => ({ uri: api.origin + '/api/player/me/images/' + encodeURIComponent(key), headers: api.authHeaders() });

/** A companion's application for one game: choose the game, then fill in the form the game's policy asks for. */
export function PlayerApply() {
  const params = useLocalSearchParams<{ type?: string; gameId?: string; reason?: string }>();
  const { user } = useApp();
  const p = usePlayerCopy();
  const type = types.find(value => value === params.type) ?? 'FIRST_PLAYER';
  return <SafeAreaView edges={['top']} style={styles.page}><PageHeader title={p(params.gameId ? titles[type] : type === 'ADD_GAME' ? 'player.games.pickTitle' : 'player.first.chooseTitle')} />
    {!user ? <SignInPrompt /> : params.gameId ? <GameForm key={type + params.gameId} type={type} gameId={params.gameId} reason={params.reason} /> : <GamePicker type={type === 'ADD_GAME' ? type : 'FIRST_PLAYER'} />}
  </SafeAreaView>;
}

function GamePicker({ type }: { type: 'FIRST_PLAYER' | 'ADD_GAME' }) {
  const p = usePlayerCopy();
  const games = useResource<DirectoryGame[]>('/api/games', { auth: true });
  const mine = useResource<{ games: PlayerGameSummary[] }>('/api/player/me/games', { auth: true, enabled: type === 'ADD_GAME' });
  const [query, setQuery] = useState('');
  const taken = new Set(mine.data?.games.map(game => game.gameId));
  const ready = games.data && (type !== 'ADD_GAME' || mine.data);
  const open = ready ? games.data!.filter(game => !taken.has(game.id)) : [];
  const shown = open.filter(game => game.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const retry = () => { games.retry(); mine.retry(); };
  return <ScrollView testID="apply-games" keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, { paddingTop: 8, gap: 12 }]}>
    {type === 'FIRST_PLAYER' && <Copy style={styles.muted}>{p('player.first.chooseSubtitle')}</Copy>}
    <Status loading={!ready && (games.loading || mine.loading)} error={!ready && (games.error || mine.error)} retry={retry} />
    {ready && open.length > 6 && <Input testID="apply-search" accessibilityLabel={p('player.first.search')} placeholder={p('player.first.search')} value={query} onChangeText={setQuery} autoCorrect={false} />}
    {ready && !shown.length && <Copy style={styles.muted}>{p(open.length || type === 'FIRST_PLAYER' ? 'player.first.noGames' : 'player.games.pickEmpty')}</Copy>}
    <View>{shown.map(game => <Pressable key={game.id} testID={'apply-game-' + game.id} accessibilityRole="button" accessibilityLabel={game.name}
      onPress={() => router.push({ pathname: '/player/apply', params: { type, gameId: game.id } })} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
      <Row style={{ gap: 14, minHeight: 60 }}><Image source={{ uri: game.imageUrl.startsWith('/') ? api.origin + game.imageUrl : game.imageUrl }} style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: colors.card }} />
        <Copy style={{ fontSize: 16, fontWeight: '600', flex: 1 }}>{game.name}</Copy></Row>
      <View style={styles.divider} /></Pressable>)}</View>
  </ScrollView>;
}

type Loaded = { policy: PlayerGamePolicy; draft: PlayerDraftDetail | null };
type Slot = ApplyProblem['field'] | 'page';

function GameForm({ type, gameId, reason }: { type: ApplyType; gameId: string; reason?: string }) {
  const { rtl } = useApp();
  const p = usePlayerCopy();
  const [load, setLoad] = useState<{ state: 'loading' | 'error' | 'closed' } | ({ state: 'ready' } & Loaded)>({ state: 'loading' });
  const [form, setForm] = useState<ApplyForm>();
  const [problem, setProblem] = useState<{ field: Slot; text: string }>();
  const [busy, setBusy] = useState<'submit' | 'cover' | 'screenshot'>();
  const [done, setDone] = useState(false);
  const previews = useRef(new Map<string, string>());
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const offsets = useRef(new Map<Slot, number>());
  const game = encodeURIComponent(gameId);

  const read = useCallback(async () => {
    setLoad({ state: 'loading' });
    try {
      const [policy, draft] = await Promise.all([
        api.request<PlayerGamePolicy>('/api/player/games/' + game + '/policy'),
        api.request<PlayerDraftDetail>('/api/player/me/drafts/' + type + '/' + game).catch(error => { if (error instanceof MobileApiError && error.status === 404) return null; throw error; }),
      ]);
      if (!policy.enabled) { setLoad({ state: 'closed' }); return; }
      const edit = !draft && type === 'EDIT_GAME_PROFILE' ? await api.request<PlayerGameEdit>('/api/player/me/games/' + game + '/edit') : null;
      setForm(applyFormFrom(policy, draft?.form ?? edit));
      setLoad({ state: 'ready', policy, draft });
    } catch (error) {
      setLoad({ state: error instanceof MobileApiError && (error.status === 404 || error.code === 'PLAYER_GAME_NOT_FOUND') ? 'closed' : 'error' });
    }
  }, [game, type]);
  useEffect(() => { void read(); }, [read]);

  const show = (field: Slot, key: PlayerMessageKey, vars?: Record<string, number>) => {
    setProblem({ field, text: p(key, vars) });
    const y = offsets.current.get(field);
    if (y !== undefined) scroll.current?.scrollTo({ y: Math.max(0, y - 16), animated: true });
  };
  const at = (field: Slot) => (event: { nativeEvent: { layout: { y: number } } }) => { offsets.current.set(field, event.nativeEvent.layout.y); };
  const errorAt = (field: Slot) => problem?.field === field ? <Copy accessibilityRole="alert" testID={'apply-error-' + field} style={{ color: colors.gold, fontSize: 13 }}>{problem.text}</Copy> : null;
  const change = (next: Partial<ApplyForm>, field?: Slot) => { setForm(current => current && { ...current, ...next }); if (!field || problem?.field === field) setProblem(undefined); };
  const detail = (name: keyof ApplyForm['details'], value: string) => form && change({ details: { ...form.details, [name]: value } }, name === 'gameAccountId' ? undefined : name);

  const add = async (purpose: 'player_cover' | 'player_game_screenshot') => {
    if (busy || !form) return;
    const field = purpose === 'player_cover' ? 'cover' : 'screenshots';
    try {
      const image = await pickImage();
      if (!image) return;
      setBusy(purpose === 'player_cover' ? 'cover' : 'screenshot');
      if (problem?.field === field) setProblem(undefined);
      const key = await signedUpload(api, purpose, image);
      previews.current.set(key, image.uri);
      setForm(current => current && (purpose === 'player_cover' ? { ...current, coverImageKey: key } : { ...current, screenshotKeys: [...current.screenshotKeys, key].slice(0, serviceLimits.screenshots) }));
    } catch (error) {
      show(field, error instanceof MobileApiError && error.code === 'API_NETWORK' ? 'player.error.network' : 'player.error.image');
    } finally { setBusy(undefined); }
  };
  const source = (key: string) => previews.current.has(key) ? { uri: previews.current.get(key) } : privateImage(key);

  const submit = async () => {
    if (busy || !form || load.state !== 'ready') return;
    const invalid = applyProblem(form, load.policy, type);
    if (invalid) { show(invalid.field, invalid.key, invalid.vars); return; }
    setBusy('submit'); setProblem(undefined);
    try {
      await playerWrite('POST', '/api/player/applications', applyInput(form, { type, gameId, policyVersion: load.policy.policyVersion, draft: load.draft }));
      setDone(true);
    } catch (error) {
      const key = playerErrorKey(error);
      // The rules or the draft moved on: show the latest form, then say why nothing was sent.
      if (key === 'player.error.stale' || key === 'player.error.conflict') await read();
      show('page', key);
    } finally { setBusy(undefined); }
  };

  if (done) return <View testID="apply-done" style={[styles.content, { paddingTop: 24, gap: 18 }]}><Copy style={{ fontSize: 16, lineHeight: 24 }}>{p('player.apply.submitted')}</Copy>
    <Action testID="apply-open-center" label={p('player.first.openCenter')} onPress={() => { router.dismissTo('/player'); }} /></View>;
  if (load.state !== 'ready' || !form) return <View style={{ paddingTop: 8 }}>
    {load.state === 'closed' ? <Copy testID="apply-closed" accessibilityRole="alert" style={[styles.muted, { paddingHorizontal: 22 }]}>{p('player.apply.closed')}</Copy>
      : <Status loading={load.state === 'loading' || !form} error={load.state === 'error'} retry={() => { void read(); }} />}</View>;

  const { policy } = load;
  const editing = type === 'EDIT_GAME_PROFILE';
  return <ScrollView ref={scroll} testID="apply-form" keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, { paddingTop: 8, gap: 16, paddingBottom: 48 }]}>
    <View onLayout={at('page')} style={{ gap: 6 }}><Copy style={{ fontSize: 22, fontWeight: '800' }}>{policy.gameName}</Copy>
      {reason ? <Copy testID="apply-reason" style={{ color: colors.gold }}>{p('player.apply.rejectedReason', { reason })}</Copy> : null}
      {load.draft && <Copy style={styles.muted}>{p('player.apply.restored')}</Copy>}
      {editing && <Copy style={styles.muted}>{p('player.apply.editNote')}</Copy>}
      {errorAt('page')}</View>

    <Copy style={styles.section}>{p('player.apply.details')}</Copy>
    <View style={{ gap: 8 }}><Copy style={label}>{p('player.apply.account')} · {p('player.apply.optional')}</Copy>
      <Input testID="apply-account" accessibilityLabel={p('player.apply.account')} value={form.details.gameAccountId} onChangeText={value => detail('gameAccountId', value)} maxLength={serviceLimits.accountMax} autoCapitalize="none" autoCorrect={false} /></View>
    {applyFields.map(name => {
      const rule = policy.fields.find(field => field.field === name);
      if (!rule?.visible) return null;
      const value = form.details[name];
      return <View key={name} onLayout={at(name)} style={{ gap: 8 }}><Copy style={label}>{p(fieldLabels[name])}{rule.required ? '' : ' · ' + p('player.apply.optional')}</Copy>
        {rule.options?.length ? <Row style={{ flexWrap: 'wrap', gap: 8 }}>{rule.options.map(option => <Pressable key={option} testID={'apply-' + name + '-' + option} accessibilityRole="radio" accessibilityState={{ selected: value === option }} accessibilityLabel={option}
          onPress={() => detail(name, value === option && !rule.required ? '' : option)} style={{ minHeight: 40, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 20, borderWidth: 1, borderColor: value === option ? colors.brand : colors.border, backgroundColor: value === option ? colors.brand : 'transparent' }}>
          <Copy style={{ fontSize: 14, fontWeight: '600', color: value === option ? colors.onBrand : colors.text }}>{option}</Copy></Pressable>)}</Row>
          : <Input testID={'apply-' + name} accessibilityLabel={p(fieldLabels[name])} value={value} onChangeText={next => detail(name, next)} maxLength={64} />}
        {errorAt(name)}</View>;
    })}
    <View onLayout={at('introduction')} style={{ gap: 8 }}><Copy style={label}>{p('player.apply.intro')}</Copy>
      <Input testID="apply-intro" accessibilityLabel={p('player.apply.intro')} value={form.details.introduction} onChangeText={value => detail('introduction', value)} maxLength={serviceLimits.introMax} multiline style={{ minHeight: 110, textAlignVertical: 'top' }} />
      <Copy style={styles.muted}>{p('player.apply.introHint', { min: serviceLimits.introMin, max: serviceLimits.introMax })}</Copy>{errorAt('introduction')}</View>
    <View onLayout={at('screenshots')} style={{ gap: 8 }}><Copy style={label}>{p('player.apply.screenshots')}{policy.screenshotRequired ? '' : ' · ' + p('player.apply.optional')}</Copy>
      <Copy style={styles.muted}>{p('player.apply.screenshotsHint', { max: serviceLimits.screenshots })}</Copy>
      {form.screenshotKeys.length > 0 && <Row style={{ flexWrap: 'wrap', gap: 10 }}>{form.screenshotKeys.map((key, index) => <View key={key} style={{ alignItems: 'center' }}>
        <Image testID={'apply-screenshot-' + index} accessibilityLabel={p('player.apply.screenshotAlt', { index: index + 1 })} source={source(key)} style={{ width: 72, height: 72, borderRadius: 12, backgroundColor: colors.card }} />
        <TextLink testID={'apply-screenshot-remove-' + index} danger label="✕" disabled={Boolean(busy)} onPress={() => change({ screenshotKeys: form.screenshotKeys.filter(other => other !== key) })} /></View>)}</Row>}
      {form.screenshotKeys.length < serviceLimits.screenshots && <View style={{ alignItems: rtl ? 'flex-end' : 'flex-start' }}>
        <TextLink testID="apply-add-screenshot" label={p(busy === 'screenshot' ? 'player.apply.uploading' : 'player.apply.addScreenshot')} disabled={Boolean(busy)} onPress={() => { void add('player_game_screenshot'); }} /></View>}
      {errorAt('screenshots')}</View>

    <View style={styles.divider} /><Copy style={styles.section}>{p('player.apply.cover')}</Copy>
    <View onLayout={at('cover')} style={{ gap: 8 }}>
      {form.coverImageKey ? <Image testID="apply-cover" accessibilityLabel={p('player.apply.coverImage')} source={source(form.coverImageKey)} style={{ width: '100%', aspectRatio: 16 / 9, borderRadius: 14, backgroundColor: colors.card }} />
        : editing ? <Copy style={styles.muted}>{p('player.apply.coverMissing')}</Copy> : null}
      <View style={{ alignItems: rtl ? 'flex-end' : 'flex-start' }}><TextLink testID="apply-add-cover" label={p(busy === 'cover' ? 'player.apply.uploading' : form.coverImageKey ? 'player.apply.changeCover' : 'player.apply.uploadCover')} disabled={Boolean(busy)} onPress={() => { void add('player_cover'); }} /></View>
      {errorAt('cover')}</View>
    <View onLayout={at('coverIntro')} style={{ gap: 8 }}><Copy style={label}>{p('player.apply.coverIntro')}</Copy>
      <Input testID="apply-cover-intro" accessibilityLabel={p('player.apply.coverIntro')} value={form.coverIntro} onChangeText={coverIntro => change({ coverIntro }, 'coverIntro')} maxLength={serviceLimits.coverIntroMax} />{errorAt('coverIntro')}</View>

    {!editing && <><View style={styles.divider} /><Copy style={styles.section}>{p('player.apply.service')}</Copy>
      <View onLayout={at('service')} style={{ gap: 8 }}><ServiceFields draft={form.service} onChange={service => change({ service }, 'service')} policy={policy} />{errorAt('service')}</View></>}

    <View style={styles.divider} />
    <View onLayout={at('rules')} style={{ gap: 8 }}><Pressable testID="apply-rules" accessibilityRole="checkbox" accessibilityState={{ checked: form.rulesAccepted }} accessibilityLabel={p('player.apply.rules')} onPress={() => change({ rulesAccepted: !form.rulesAccepted }, 'rules')}>
      <Row style={{ gap: 12, minHeight: 44 }}><View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: form.rulesAccepted ? colors.brand : colors.muted, backgroundColor: form.rulesAccepted ? colors.brand : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
        {form.rulesAccepted && <Copy style={{ color: colors.onBrand, fontSize: 14, fontWeight: '800', lineHeight: 18 }}>✓</Copy>}</View>
        <Copy style={{ flex: 1 }}>{p('player.apply.rules')}</Copy></Row></Pressable>{errorAt('rules')}</View>
    <Action testID="apply-submit" label={p(busy === 'submit' ? 'player.apply.submitting' : 'player.apply.submit')} disabled={Boolean(busy)} onPress={() => { void submit(); }} />
  </ScrollView>;
}
