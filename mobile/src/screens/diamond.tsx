import React, { useCallback, useRef, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Action, Copy, Input, Line, PageHeader, Row, SignInPrompt, Status, styles, colors } from '../components/ui';
import { useApp } from '../providers/app-provider';
import { api } from '../lib/runtime';
import { MobileApiError } from '../lib/client';
import { useResource } from '../lib/use-resource';
import { formatNumber, formatUsd } from '../lib/locale';
import { diamondError, walletDisplay, type ExchangeReceipt, type WalletBalance, type WithdrawalRow } from '../lib/wallet';
import { diamondCopy, fill } from '../../../shared/diamondCopy';
import { exchangeCoins, newIdempotencyKey, parseDiamonds, withdrawLimits, withdrawProblem, withdrawQuote } from '../../../shared/diamondMoney';
import type { PublicMoneyPolicy } from '../../../shared/money';

/**
 * The amount field and the request state of both forms. One Idempotency-Key covers one amount:
 * a retry after a lost reply repeats the same request, a new amount starts a new one.
 */
function useDiamondForm(prefix: string) {
  const { user } = useApp();
  const signedIn = Boolean(user);
  const wallet = useResource<WalletBalance>('/api/wallet/balance', { auth: true, enabled: signedIn });
  const policy = useResource<PublicMoneyPolicy>('/api/money/policy', { auth: true, enabled: signedIn });
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const key = useRef(newIdempotencyKey(prefix));
  const change = useCallback((value: string) => {
    setText(value.replace(/\D/g, '').slice(0, 15)); setError('');
    key.current = newIdempotencyKey(prefix);
  }, [prefix]);
  /** Sends the request; a changed quote reloads the policy so the amounts on screen are current again. */
  const send = async <T,>(path: string, body: object, message: (result: T) => string) => {
    setBusy(true); setError('');
    try {
      setDone(message(await api.request<T>(path, { method: 'POST', body, headers: { 'Idempotency-Key': key.current } })));
      setText(''); key.current = newIdempotencyKey(prefix); wallet.retry();
    } catch (failure) {
      const code = failure instanceof MobileApiError ? failure.code : '';
      if (code === 'DIAMOND_POLICY_CONFLICT') policy.retry();
      if (code === 'WALLET_DEBT_BLOCKED' || code === 'WALLET_INSUFFICIENT_DIAMONDS') wallet.retry();
      throw failure;
    } finally { setBusy(false); }
  };
  return { signedIn, wallet, policy, text, change, busy, error, setError, done, setDone, send };
}

function Amount({ value, onChange, available, onAll }: { value: string; onChange: (value: string) => void; available: string; onAll: () => void }) {
  const { locale } = useApp();
  const copy = diamondCopy[locale];
  return <View style={{ gap: 8 }}>
    <Copy style={[styles.muted, { fontWeight: '600' }]}>{copy.amount}</Copy>
    <Row style={{ gap: 8 }}>
      <Input testID="diamond-amount" accessibilityLabel={copy.amount} value={value} onChangeText={onChange} keyboardType="number-pad" inputMode="numeric" placeholder="0" maxLength={15}
        style={{ flex: 1, fontSize: 24, fontWeight: '700', textAlign: 'left', writingDirection: 'ltr' }} />
      <Pressable accessibilityRole="button" accessibilityLabel={copy.all} testID="diamond-all" onPress={onAll} style={{ minHeight: 44, minWidth: 44, justifyContent: 'center', paddingHorizontal: 8 }}>
        <Copy style={{ color: colors.accent, fontWeight: '600' }}>{copy.all}</Copy></Pressable>
    </Row>
    <Copy style={styles.muted}>{available}</Copy>
  </View>;
}

function Frame({ title, form, children }: { title: string; form: ReturnType<typeof useDiamondForm>; children: React.ReactNode }) {
  const { locale } = useApp();
  const ready = form.wallet.data && form.policy.data;
  return <SafeAreaView edges={['top', 'bottom']} style={styles.page}><PageHeader title={title} />
    {!form.signedIn ? <SignInPrompt /> : <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, { paddingTop: 12, gap: 16 }]}>
      <Status loading={!ready && (form.wallet.loading || form.policy.loading)} error={!ready && (form.wallet.error || form.policy.error)}
        retry={() => { form.wallet.retry(); form.policy.retry(); }} />
      {ready ? form.done ? <View style={{ gap: 16, paddingTop: 12 }}>
        <Copy accessibilityRole="alert" testID="diamond-done" style={{ fontSize: 17, fontWeight: '600' }}>{form.done}</Copy>
        <Action testID="diamond-finish" label={diamondCopy[locale].close} onPress={() => router.canGoBack() ? router.back() : router.replace('/wallet')} />
      </View> : children : null}
    </ScrollView>}
  </SafeAreaView>;
}

export function WithdrawScreen() {
  const { locale } = useApp();
  const copy = diamondCopy[locale];
  const form = useDiamondForm('wd');
  const policy = form.policy.data;
  const n = (value: number) => formatNumber(locale, value);
  const usd = (value: number) => formatUsd(locale, value);
  let body: React.ReactNode = null;
  if (policy && form.wallet.data) {
    const available = form.wallet.data.diamondAvailable ?? 0;
    const debt = walletDisplay(form.wallet.data).debt;
    const limits = withdrawLimits(policy);
    const vars = { min: n(limits.min), step: n(limits.step), max: n(limits.max), limit: n(policy.withdrawWeeklyLimit) };
    const diamonds = parseDiamonds(form.text);
    const problem = form.text ? withdrawProblem(diamonds, policy, available) : null;
    const quote = withdrawQuote(problem ? 0 : diamonds, policy);
    const blocked = debt > 0;
    const closed = !policy.withdrawalsEnabled;
    const message = form.error || (blocked ? fill(copy.debtBlocksWithdraw, { n: n(debt) }) : problem ? diamondError(locale, problem, vars) : '');
    // The largest amount the rules and the balance allow, on the step grid.
    const most = limits.step > 0 ? Math.floor(Math.min(available, limits.max) / limits.step) * limits.step : 0;
    const submit = () => {
      if (!form.text || problem || blocked || closed || form.busy) return;
      void form.send<WithdrawalRow>('/api/wallet/withdraw-requests', { diamondAmount: diamonds, policyId: policy.policyId },
        row => fill(copy.withdrawDone, { d: n(row.diamondAmount), usd: usd(row.payoutUsd) })).catch(failure => form.setError(diamondError(locale, failure, vars)));
    };
    body = <>
      <Amount value={form.text} onChange={form.change} available={fill(copy.available, { n: n(available) })} onAll={() => form.change(String(Math.max(0, most)))} />
      <View style={{ gap: 12 }}>
        <Line label={copy.youReceive} value={usd(quote.payoutUsd)} strong ltr />
        {policy.withdrawPlatformFeeRate > 0 && <Line label={copy.fee} value={usd(quote.feeUsd)} ltr />}
      </View>
      <View style={{ gap: 6 }}>
        <Copy style={styles.muted}>{fill(copy.rate, { d: n(policy.diamondsPerUsd), usd: usd(1) })}</Copy>
        <Copy style={styles.muted}>{fill(copy.rules, vars)}</Copy>
        <Copy style={styles.muted}>{copy.manual}</Copy>
      </View>
      {message ? <Copy accessibilityRole="alert" testID="diamond-error" style={{ color: colors.gold }}>{message}</Copy> : null}
      <Action testID="diamond-submit" label={form.busy ? copy.sending : copy.submitWithdraw} disabled={!form.text || Boolean(problem) || blocked || closed || form.busy} onPress={submit} />
    </>;
  }
  return <Frame title={copy.withdrawTitle} form={form}>{body}</Frame>;
}

export function ExchangeScreen() {
  const { locale } = useApp();
  const copy = diamondCopy[locale];
  const form = useDiamondForm('ex');
  const policy = form.policy.data;
  const n = (value: number) => formatNumber(locale, value);
  let body: React.ReactNode = null;
  if (policy && form.wallet.data) {
    const available = form.wallet.data.diamondAvailable ?? 0;
    const debt = walletDisplay(form.wallet.data).debt;
    const diamonds = parseDiamonds(form.text);
    const coins = exchangeCoins(diamonds, policy);
    const problem = !form.text ? null : diamonds > available ? 'WALLET_INSUFFICIENT_DIAMONDS' : coins < 1 ? 'EXCHANGE_AMOUNT_INVALID' : null;
    const repays = Math.min(coins, debt);
    const closed = !policy.exchangeEnabled;
    const message = form.error || (problem ? diamondError(locale, problem) : '');
    const submit = () => {
      if (!form.text || problem || closed || form.busy) return;
      void form.send<ExchangeReceipt>('/api/wallet/exchange', { diamondAmount: diamonds, policyId: policy.policyId },
        result => fill(result.repaidDebt > 0 ? copy.exchangeDoneDebt : copy.exchangeDone, { d: n(result.diamonds), c: n(result.coins), r: n(result.repaidDebt) }))
        .catch(failure => form.setError(diamondError(locale, failure)));
    };
    body = <>
      <Amount value={form.text} onChange={form.change} available={fill(copy.available, { n: n(available) })} onAll={() => form.change(String(Math.max(0, available)))} />
      <Line label={copy.coinsYouGet} value={n(coins)} strong />
      <View style={{ gap: 6 }}>
        <Copy style={styles.muted}>{fill(copy.exchangeRate, { d: n(policy.exchangeDiamonds), c: n(policy.exchangeCoins) })}</Copy>
        {repays > 0 && <Copy testID="exchange-debt" style={{ fontSize: 13, color: colors.gold }}>{fill(copy.debtFirst, { n: n(repays) })}</Copy>}
      </View>
      {message ? <Copy accessibilityRole="alert" testID="diamond-error" style={{ color: colors.gold }}>{message}</Copy> : null}
      <Action testID="diamond-submit" label={form.busy ? copy.sending : copy.submitExchange} disabled={!form.text || Boolean(problem) || closed || form.busy} onPress={submit} />
    </>;
  }
  return <Frame title={copy.exchangeTitle} form={form}>{body}</Frame>;
}
