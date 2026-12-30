import React, { useCallback, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { Action, Copy, PageHeader, Row, Segments, SignInPrompt, Status, styles, colors } from '../../components/ui';
import { useApp } from '../../providers/app-provider';
import { api } from '../../lib/runtime';
import { useResource } from '../../lib/use-resource';
import { formatNumber, formatOrderTime, formatUsd } from '../../lib/locale';
import { diamondError, mergeWithdrawals, walletDisplay, type Asset, type WalletBalance, type WithdrawalPage, type WithdrawalRow } from '../../lib/wallet';
import { diamondCopy, fill } from '../../../../shared/diamondCopy';
import type { PublicMoneyPolicy } from '../../../../shared/money';

/** Coins for everyone; companions also hold diamonds, which they exchange to coins or withdraw. */
export default function Wallet() {
  const { t, locale, user } = useApp();
  const copy = diamondCopy[locale];
  const player = user?.role === 'PLAYER';
  const [asset, setAsset] = useState<Asset>('coins');
  const wallet = useResource<WalletBalance>('/api/wallet/balance', { auth: true, enabled: Boolean(user) });
  const policy = useResource<PublicMoneyPolicy>('/api/money/policy', { auth: true, enabled: Boolean(user) && player });
  const [revision, setRevision] = useState(0);
  const first = useRef(true);
  const reloadWallet = wallet.retry, reloadPolicy = policy.retry;
  const reload = useCallback(() => { reloadWallet(); reloadPolicy(); setRevision(value => value + 1); }, [reloadWallet, reloadPolicy]);
  // Coming back from a withdrawal or an exchange shows the new balance and the new request.
  useFocusEffect(useCallback(() => { if (first.current) first.current = false; else reload(); }, [reload]));
  const n = (value: number) => formatNumber(locale, value);
  const shown = walletDisplay(wallet.data);
  const diamonds = wallet.data?.diamondAvailable ?? 0;
  const held = wallet.data?.diamondFrozen ?? 0;
  const rules = policy.data;
  return <SafeAreaView edges={['top']} style={styles.page}>
    <PageHeader title={t(player ? 'mobile.assets' : 'mobile.wallet')} end={user ? <Pressable accessibilityRole="button" accessibilityLabel={t('mobile.history')} testID="wallet-history"
      onPress={() => router.push({ pathname: '/wallet/history', params: { asset } })} style={{ minHeight: 44, paddingHorizontal: 14, justifyContent: 'center' }}>
      <Copy style={{ color: colors.accent, fontWeight: '600' }}>{t('mobile.history')}</Copy></Pressable> : undefined} />
    {!user ? <SignInPrompt /> : <ScrollView testID="wallet-screen" contentContainerStyle={[styles.content, { gap: 0 }]}
      refreshControl={<RefreshControl refreshing={Boolean(wallet.data) && wallet.loading} onRefresh={reload} tintColor={colors.accent} />}>
      {player && <Segments value={asset} onChange={setAsset} options={[['coins', t('mobile.walletCoins')], ['diamonds', t('mobile.walletDiamonds')]]} />}
      <Status loading={wallet.loading && !wallet.data} error={wallet.error && !wallet.data} retry={reload} />
      {wallet.data && asset === 'coins' && <View style={{ alignItems: 'center', paddingTop: 36, paddingBottom: 20, gap: 6 }}>
        <Copy testID="wallet-coins" style={{ fontSize: 48, fontWeight: '800', textAlign: 'center' }}>{n(shown.available)}</Copy>
        <Copy style={[styles.muted, { textAlign: 'center' }]}>{t('mobile.coins')}</Copy>
        {shown.blocked && <Copy accessibilityRole="alert" testID="wallet-debt" style={{ color: colors.gold, textAlign: 'center', marginTop: 6 }}>{fill(t('mobile.debtLine'), { n: n(shown.debt) })}</Copy>}
      </View>}
      {wallet.data && asset === 'diamonds' && <>
        <View style={{ alignItems: 'center', paddingTop: 30, paddingBottom: 20, gap: 4 }}>
          <Copy style={[styles.muted, { fontWeight: '600', textAlign: 'center' }]}>{t('mobile.diamondBalance')}</Copy>
          <Copy testID="wallet-diamonds" style={{ fontSize: 48, fontWeight: '800', textAlign: 'center' }}>{n(diamonds)}</Copy>
          <Copy style={[styles.muted, { textAlign: 'center' }]}>≈ {rules ? formatUsd(locale, diamonds / rules.diamondsPerUsd) : '—'}</Copy>
          {held > 0 && <Copy testID="wallet-diamonds-held" style={[styles.muted, { textAlign: 'center' }]}>{fill(copy.frozen, { n: n(held) })}</Copy>}
        </View>
        {/* An action is shown only while the policy enables it. */}
        {rules && (rules.exchangeEnabled || rules.withdrawalsEnabled) && <Row style={{ gap: 10 }}>
          {rules.exchangeEnabled && <View style={{ flex: 1 }}><Action testID="wallet-exchange" label={copy.exchange} onPress={() => router.push('/wallet/exchange')} /></View>}
          {rules.withdrawalsEnabled && <View style={{ flex: 1 }}><Action testID="wallet-withdraw" label={copy.withdraw} secondary onPress={() => router.push('/wallet/withdraw')} /></View>}
        </Row>}
        {policy.error && !rules && <Status error retry={policy.retry} />}
        <Withdrawals revision={revision} onChanged={wallet.retry} />
      </>}
    </ScrollView>}
  </SafeAreaView>;
}

/** Past withdrawal requests, newest first. They stay listed even when new withdrawals are switched off. */
function Withdrawals({ revision, onChanged }: { revision: number; onChanged: () => void }) {
  const { locale } = useApp();
  const copy = diamondCopy[locale];
  const [rows, setRows] = useState<WithdrawalRow[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [target, setTarget] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const latest = useRef(0);
  const load = useCallback(async (after?: string) => {
    const turn = ++latest.current;
    setLoading(true);
    try {
      const page = await api.request<WithdrawalPage>('/api/wallet/withdraw-requests?limit=20' + (after ? '&cursor=' + after : ''));
      if (turn !== latest.current) return;
      setRows(current => after ? mergeWithdrawals(current, page.items) : page.items);
      setCursor(page.nextCursor); setFailed(false);
    } catch { if (turn === latest.current) setFailed(true); }
    finally { if (turn === latest.current) setLoading(false); }
  }, []);
  React.useEffect(() => { void load(); }, [load, revision]);
  const cancel = async (row: WithdrawalRow) => {
    if (busy) return;
    setBusy(true);
    try {
      const done = await api.request<WithdrawalRow>('/api/wallet/withdraw-requests/' + encodeURIComponent(row.id) + '/cancel', { method: 'POST' });
      setNotice(fill(copy.cancelDone, { d: formatNumber(locale, done.diamondAmount) }));
    } catch (error) { setNotice(diamondError(locale, error)); }
    finally { setBusy(false); setTarget(undefined); void load(); onChanged(); }
  };
  if (failed && !rows.length) return <View style={{ paddingTop: 18, gap: 8 }}><Copy accessibilityRole="alert" style={styles.muted}>{copy.recordsFailed}</Copy>
    <Action label={copy.retry} secondary onPress={() => { void load(); }} /></View>;
  if (!rows.length) return null;
  const tone = { PENDING: colors.gold, APPROVED: colors.accent, PAID: colors.ok, REJECTED: colors.danger, CANCELLED: colors.muted } as const;
  return <View accessibilityLabel={copy.recordsTitle} testID="withdrawals">
    <Copy style={[styles.muted, { fontWeight: '600', paddingTop: 26, paddingBottom: 6 }]}>{copy.recordsTitle}</Copy>
    {notice ? <Copy accessibilityRole="alert" testID="withdrawal-notice" style={{ paddingBottom: 8 }}>{notice}</Copy> : null}
    {rows.map((row, index) => <View key={row.id} testID={'withdrawal-' + row.id}>
      {index > 0 && <View style={styles.divider} />}
      <Row style={{ gap: 12, paddingVertical: 12 }}>
        <View style={{ flex: 1, gap: 3 }}>
          <Copy style={{ fontWeight: '600' }}>{fill(copy.recordAmount, { d: formatNumber(locale, row.diamondAmount), usd: formatUsd(locale, row.payoutUsd) })}</Copy>
          <Copy style={{ fontSize: 13, fontWeight: '600', color: tone[row.status] }}>{copy.recordStatus[row.status]}</Copy>
          {row.adminNote ? <Copy style={styles.muted}>{fill(copy.recordReason, { note: row.adminNote })}</Copy> : null}
          <Copy style={[styles.muted, { writingDirection: 'ltr' }]}>{formatOrderTime(row.createdAt)}</Copy>
        </View>
        {row.status === 'PENDING' && target !== row.id && <Pressable accessibilityRole="button" accessibilityLabel={copy.cancelRequest} testID={'withdrawal-cancel-' + row.id}
          onPress={() => { setNotice(''); setTarget(row.id); }} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 6 }}>
          <Copy style={{ color: colors.accent, fontWeight: '600', fontSize: 14 }}>{copy.cancelRequest}</Copy></Pressable>}
      </Row>
      {target === row.id && <View style={{ gap: 10, paddingBottom: 14 }}>
        <Copy accessibilityRole="alert">{copy.cancelTitle} {fill(copy.cancelText, { d: formatNumber(locale, row.diamondAmount) })}</Copy>
        <Row style={{ gap: 10 }}>
          <View style={{ flex: 1 }}><Action testID="withdrawal-keep" label={copy.keepRequest} secondary disabled={busy} onPress={() => setTarget(undefined)} /></View>
          <View style={{ flex: 1 }}><Action testID="withdrawal-cancel-confirm" label={copy.cancelRequest} secondary danger disabled={busy} onPress={() => { void cancel(row); }} /></View>
        </Row>
      </View>}
    </View>)}
    {cursor && <Pressable accessibilityRole="button" accessibilityLabel={copy.showMore} testID="withdrawals-more" disabled={loading} onPress={() => { void load(cursor); }}
      style={{ minHeight: 44, justifyContent: 'center', opacity: loading ? 0.4 : 1 }}><Copy style={{ color: colors.accent, fontWeight: '600', textAlign: 'center' }}>{copy.showMore}</Copy></Pressable>}
  </View>;
}
