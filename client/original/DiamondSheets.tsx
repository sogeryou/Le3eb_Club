import { accountLabel, payoutWeb, type WebPayoutAccount } from '@shared/payoutWeb';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { PublicMoneyPolicy } from '@shared/money';
import { useApp } from '../app/AppContext';
import { BottomSheet, SheetAction, SheetClose } from '../components/ui/BottomSheet';
import { diamondCopy, diamondErrorText, fill } from '../components/diamondCopy';
import { formatCurrency, formatNumber } from '../i18n/format';
import { exchangeCoins, newIdempotencyKey, parseDiamonds, withdrawLimits, withdrawProblem, withdrawQuote } from '../lib/diamondMoney';
import { businessApi } from '../services/businessApi';

type SheetProps = {
  open: boolean;
  onClose: () => void;
  policy: PublicMoneyPolicy;
  /** Reads the policy again after the server reports a changed quote. */
  refreshPolicy: () => Promise<PublicMoneyPolicy | null>;
  available: number;
  /** Outstanding refund debt in coins. */
  debt: number;
  /** Called after the request went through. */
  onDone?: () => void;
};

/**
 * The amount field and the shared request state of both sheets. One Idempotency-Key covers one
 * amount: a retry after a lost reply repeats the same request, a new amount starts a new one.
 */
function useDiamondRequest(open: boolean, prefix: string) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const key = useRef('');
  // Cleared when the sheet closes (and on mount), so it never reopens showing the last amount.
  useEffect(() => {
    if (open) return;
    setText(''); setError(''); setBusy(false);
    key.current = newIdempotencyKey(prefix);
  }, [open, prefix]);
  const change = (value: string) => {
    setText(value.replace(/\D/g, '').slice(0, 15));
    setError('');
    key.current = newIdempotencyKey(prefix);
  };
  return { text, change, busy, setBusy, error, setError, key };
}

function AmountField({ label, value, onChange, available, onAll, allLabel }: {
  label: string; value: string; onChange: (value: string) => void; available: ReactNode; onAll: () => void; allLabel: string;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="block pb-1.5 text-[13px] font-semibold text-ink-2">{label}</label>
      <div className="flex items-center gap-2 rounded-[14px] bg-surface-1 pe-1 ps-4">
        <input id={id} dir="ltr" inputMode="numeric" autoComplete="off" placeholder="0" value={value} onChange={event => onChange(event.target.value)}
          className="min-h-[52px] min-w-0 flex-1 bg-transparent text-start text-2xl font-bold text-ink outline-none placeholder:text-ink-3" />
        <button type="button" onClick={onAll} className="min-h-11 shrink-0 rounded-full px-3 text-sm font-semibold text-brand-ink">{allLabel}</button>
      </div>
      <p className="pt-1.5 text-[13px] text-ink-2">{available}</p>
    </div>
  );
}

function Line({ label, value, strong = false }: { label: ReactNode; value: ReactNode; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-2.5">
      <span className="min-w-0 text-[14.5px] text-ink-2">{label}</span>
      <span className={`shrink-0 text-end ${strong ? 'text-xl font-bold text-ink' : 'text-[14.5px] text-ink'}`}>{value}</span>
    </div>
  );
}

export function WithdrawSheet({ open, onClose, policy, refreshPolicy, available, debt, onDone }: SheetProps) {
  const { locale, authToken, fetchWallet, fetchTransactions, notify } = useApp();
  const copy = diamondCopy[locale];
  const request = useDiamondRequest(open, 'wd');
  const n = (value: number) => formatNumber(value, locale);
  const usd = (value: number) => formatCurrency(value, 'USD', locale);
  const limits = withdrawLimits(policy);
  const vars = { min: n(limits.min), step: n(limits.step), max: n(limits.max), limit: n(policy.withdrawWeeklyLimit) };
  const diamonds = parseDiamonds(request.text);
  const problem = request.text ? withdrawProblem(diamonds, policy, available) : null;
  const quote = withdrawQuote(problem ? 0 : diamonds, policy);
  const labels = payoutWeb[locale];
  const [saved, setSaved] = useState<Awaited<ReturnType<typeof businessApi.payoutAccount>>>();
  const [account, setAccount] = useState<WebPayoutAccount>();
  const [remember, setRemember] = useState(false);
  const [review, setReview] = useState(false);
  const emptyWise = { method: 'WISE', email: '', name: '' } as const;
  const emptyUsdt = { method: 'USDT', network: 'TRC20', address: '' } as const;
  useEffect(() => {
    let active = true;
    setSaved(undefined); setAccount(undefined); setRemember(false); setReview(false);
    if (!open || !authToken) return;
    businessApi.payoutAccount(authToken).then(result => {
      if (!active) return;
      setSaved(result);
      const { options, account: previous } = result;
      const tron = options.usdtNetworks.includes('TRC20');
      if (previous && (previous.method === 'WISE' ? options.wise : tron)) setAccount(previous);
      else setAccount(options.wise ? emptyWise : tron ? emptyUsdt : undefined);
    }).catch(() => { if (active) request.setError(labels.unavailable); });
    return () => { active = false; };
    // Reset sensitive fields when the sheet or session changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, authToken]);
  useEffect(() => { setReview(false); }, [policy.policyId, request.text]);
  const edit = (next: WebPayoutAccount) => {
    setAccount(next); setReview(false); request.change(request.text);
  };
  const forget = async () => {
    if (!authToken || !saved) return;
    request.setBusy(true);
    try {
      await businessApi.forgetPayoutAccount(authToken);
      setSaved({ ...saved, account: null }); setRemember(false);
      if (account) edit(account.method === 'WISE' ? emptyWise : emptyUsdt);
    } catch { request.setError(labels.unavailable); }
    finally { request.setBusy(false); }
  };
  const complete = account && (account.method === 'WISE' ? account.name.trim() && account.email.trim() : account.address.trim());
  const blocked = debt > 0;
  const message = request.error || (blocked ? fill(copy.debtBlocksWithdraw, { n: n(debt) }) : problem ? diamondErrorText(locale, problem, vars) : '');
  // The largest amount the rules and the balance allow, on the step grid.
  const most = Math.floor(Math.min(available, limits.max) / limits.step) * limits.step;

  const submit = async () => {
    if (!authToken || !request.text || problem || blocked || request.busy || !account || !complete) return;
    if (!review) { setReview(true); return; }
    request.setBusy(true);
    request.setError('');
    try {
      const row = await businessApi.requestWithdrawal(authToken, diamonds, policy.policyId, request.key.current, { account, confirmed: true, remember });
      notify(fill(copy.withdrawDone, { d: n(row.diamondAmount), usd: usd(row.payoutUsd) }));
      void fetchWallet(); void fetchTransactions();
      onDone?.();
      onClose();
    } catch (error) {
      // A changed quote means the amounts on screen are stale: read the policy again before the next try.
      if (error instanceof Error && error.message === 'DIAMOND_POLICY_CONFLICT') await refreshPolicy();
      if (error instanceof Error && error.message === 'WALLET_DEBT_BLOCKED') void fetchWallet();
      setReview(false);
      request.setError(error instanceof Error && error.message.startsWith('PAYOUT_') ? labels.invalid : diamondErrorText(locale, error, vars));
    } finally {
      request.setBusy(false);
    }
  };

  return (
    <BottomSheet open={open} onClose={onClose} title={copy.withdrawTitle} initialFocus="sheet"
      titleEnd={<SheetClose onClick={onClose}>{copy.close}</SheetClose>}>
      <form className="px-4 pt-1" onSubmit={event => { event.preventDefault(); void submit(); }}>
        <AmountField label={copy.amount} value={request.text} onChange={request.change} allLabel={copy.all}
          onAll={() => request.change(String(Math.max(0, most)))} available={fill(copy.available, { n: n(available) })} />
        <div className="mt-2 divide-y divide-line">
          <Line strong label={copy.youReceive} value={<bdi data-withdraw-payout>{usd(quote.payoutUsd)}</bdi>} />
          {policy.withdrawPlatformFeeRate > 0 && <Line label={copy.fee} value={<bdi>{usd(quote.feeUsd)}</bdi>} />}
        </div>
        <p className="pt-1 text-[13px] text-ink-2">{fill(copy.rate, { d: n(policy.diamondsPerUsd), usd: usd(1) })}</p>
        <p className="pt-1 text-[13px] text-ink-2">{fill(copy.rules, vars)}</p>
        <p className="pt-1 text-[13px] text-ink-2">{copy.manual}</p>
        {saved && !account && <p className="text-sm">{labels.unavailable}</p>}
        {saved && account && (
          <fieldset disabled={request.busy} className="mt-3 min-w-0 space-y-2 text-sm [&_input:not([type=checkbox])]:w-full [&_input]:rounded-lg [&_input]:bg-surface-1 [&_input]:p-3">
            <label className="flex items-center justify-between">{labels.method}
              <select className="rounded-lg bg-surface-1 p-3" value={account.method} onChange={e => edit(e.target.value === 'WISE' ? emptyWise : emptyUsdt)}>
                {saved.options.wise && <option value="WISE">Wise</option>}
                {saved.options.usdtNetworks.includes('TRC20') && <option value="USDT">USDT · TRC20</option>}
              </select>
            </label>
            {account.method === 'WISE' ? <>
              <label className="block">{labels.email}<input autoComplete="off" required type="email" dir="ltr" maxLength={254} value={account.email} onChange={e => edit({ ...account, email: e.target.value })} /></label>
              <label className="block">{labels.name}<input autoComplete="off" required dir="auto" maxLength={128} value={account.name} onChange={e => edit({ ...account, name: e.target.value })} /></label>
            </> : <label className="block">{labels.address}<input autoComplete="off" required dir="ltr" maxLength={34} value={account.address} onChange={e => edit({ ...account, address: e.target.value })} /></label>}
            <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={remember} onChange={e => { setRemember(e.target.checked); edit(account); }} />{labels.remember}</label>
            {review && <p data-account-review className="rounded-lg bg-surface-1 p-3 [overflow-wrap:anywhere]"><bdi>{accountLabel(account)}</bdi> · {usd(quote.payoutUsd)}</p>}
          </fieldset>
        )}
        {saved?.account && <button className="min-h-11 text-sm text-brand-ink" type="button" disabled={request.busy} onClick={() => void forget()}>{labels.forget}</button>}
        <p role="alert" className="min-h-5 pt-2.5 text-sm text-amber-300">{message}</p>
        <SheetAction type="submit" className="mt-2" disabled={!complete || !request.text || !!problem || blocked || request.busy}>
          {request.busy ? copy.sending : review ? labels.confirm : copy.submitWithdraw}
        </SheetAction>
      </form>
    </BottomSheet>
  );
}

export function ExchangeSheet({ open, onClose, policy, refreshPolicy, available, debt }: SheetProps) {
  const { locale, authToken, fetchWallet, fetchTransactions, notify } = useApp();
  const copy = diamondCopy[locale];
  const request = useDiamondRequest(open, 'ex');
  const n = (value: number) => formatNumber(value, locale);
  const diamonds = parseDiamonds(request.text);
  const coins = exchangeCoins(diamonds, policy);
  const problem = !request.text ? null : diamonds > available ? 'WALLET_INSUFFICIENT_DIAMONDS' : coins < 1 ? 'EXCHANGE_AMOUNT_INVALID' : null;
  const repays = Math.min(coins, debt);
  const message = request.error || (problem ? diamondErrorText(locale, problem) : '');

  const submit = async () => {
    if (!authToken || !request.text || problem || request.busy) return;
    request.setBusy(true);
    request.setError('');
    try {
      const result = await businessApi.exchangeDiamonds(authToken, diamonds, policy.policyId, request.key.current);
      notify(fill(result.repaidDebt > 0 ? copy.exchangeDoneDebt : copy.exchangeDone,
        { d: n(result.diamonds), c: n(result.coins), r: n(result.repaidDebt) }));
      void fetchWallet(); void fetchTransactions();
      onClose();
    } catch (error) {
      if (error instanceof Error && error.message === 'DIAMOND_POLICY_CONFLICT') await refreshPolicy();
      request.setError(diamondErrorText(locale, error));
    } finally {
      request.setBusy(false);
    }
  };

  return (
    <BottomSheet open={open} onClose={onClose} title={copy.exchangeTitle} initialFocus="sheet"
      titleEnd={<SheetClose onClick={onClose}>{copy.close}</SheetClose>}>
      <form className="px-4 pt-1" onSubmit={event => { event.preventDefault(); void submit(); }}>
        <AmountField label={copy.amount} value={request.text} onChange={request.change} allLabel={copy.all}
          onAll={() => request.change(String(Math.max(0, available)))} available={fill(copy.available, { n: n(available) })} />
        <div className="mt-2 divide-y divide-line">
          <Line strong label={copy.coinsYouGet} value={<bdi data-exchange-coins>{n(coins)}</bdi>} />
        </div>
        <p className="pt-1 text-[13px] text-ink-2">{fill(copy.exchangeRate, { d: n(policy.exchangeDiamonds), c: n(policy.exchangeCoins) })}</p>
        {repays > 0 && <p data-exchange-debt className="pt-1 text-[13px] text-amber-200">{fill(copy.debtFirst, { n: n(repays) })}</p>}
        <p role="alert" className="min-h-5 pt-2.5 text-sm text-amber-300">{message}</p>
        <SheetAction type="submit" className="mt-2" disabled={!request.text || !!problem || request.busy}>
          {request.busy ? copy.sending : copy.submitExchange}
        </SheetAction>
      </form>
    </BottomSheet>
  );
}
