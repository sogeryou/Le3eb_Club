import { useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useI18n } from '../client/i18n/I18nProvider';
import { formatCurrency, formatNumber } from '../client/i18n/format';
import { formatOrderTime } from '../client/lib/orderTime';
import type { RefundTraceResult } from '../backend/domain/assetLedger';
import { adminApi, type RefundChannel, type RefundRecoveryResult } from './services/adminApi';
import { fill, refundCopy, refundErrorText, refundOutcome, type RefundCopy, type RefundOutcome } from './refundCopy';

type TabId = 'store' | 'chargeback' | 'trace';
type Recorded = { outcome: RefundOutcome; result: RefundRecoveryResult; transactionId: string; at: number };

const CHANNELS: RefundChannel[] = ['APPLE_PAY', 'GOOGLE_PAY'];
const field = 'block min-h-11 w-full rounded-xl bg-surface-1 px-3 text-[15px] text-ink outline-none placeholder:text-ink-3 focus-visible:outline-2 focus-visible:outline-brand-ink';
const primary = 'min-h-11 rounded-xl bg-brand px-4 text-sm font-bold text-white disabled:opacity-40';
const quiet = 'min-h-11 rounded-xl bg-surface-2 px-4 text-sm font-bold text-ink disabled:opacity-40';
const label = 'block pb-1 text-[13px] font-semibold text-ink-2';
const hint = 'pt-1 text-[13px] text-ink-2';
const outcomeTone: Record<RefundOutcome, { edge: string; title: string }> = {
  recovered: { edge: 'border-ok', title: 'text-ok' },
  recorded: { edge: 'border-ink-3', title: 'text-ink' },
  review: { edge: 'border-warn', title: 'text-warn' },
  unknown: { edge: 'border-bad', title: 'text-bad' },
};

/** App time, 2026/12/13 21:04 in every language, kept left to right inside a right-to-left sentence. */
const appTime = (value: number) => '\u2066' + formatOrderTime(value) + '\u2069';
/** An ID as typed, kept left to right inside a right-to-left sentence. */
const ltr = (value: string) => '\u2066' + value + '\u2069';

/**
 * Admin refunds and chargebacks: record a full store refund (FINANCE_RECON), record a full
 * chargeback (RECHARGE_MANUAL) and look up a refund trace (FINANCE_RECON). Each action is drawn
 * only for a role that can use it. No money moves from here; a recorded event takes coins back.
 */
export function RefundsPanel({ token, canStoreRefund, canChargeback }: { token: string; canStoreRefund: boolean; canChargeback: boolean }) {
  const { locale } = useI18n();
  const copy = refundCopy[locale];
  const tabs: TabId[] = [...(canStoreRefund ? ['store' as const] : []), ...(canChargeback ? ['chargeback' as const] : []), ...(canStoreRefund ? ['trace' as const] : [])];
  const [tab, setTab] = useState<TabId>(tabs[0]);
  const trace = useTrace(copy, token);
  const baseId = useId();
  const active = tabs.includes(tab) ? tab : tabs[0];
  // A result's "Open the trace" fills the box and looks the transaction up.
  const openTrace = canStoreRefund ? (id: string) => { trace.setLookup(id); void trace.run(id); setTab('trace'); } : undefined;

  if (!tabs.length) return null;
  return (
    <section aria-label={copy.title} className="max-w-3xl text-ink">
      <h2 className="pb-2 text-lg font-bold">{copy.title}</h2>
      <p role="note" className="border-s-2 border-warn ps-3 text-sm text-warn">{copy.intro}</p>
      <div role="tablist" aria-label={copy.title} className="flex flex-wrap gap-2 py-4">
        {tabs.map(id => (
          <button key={id} type="button" role="tab" id={`${baseId}-tab-${id}`} aria-selected={active === id} aria-controls={`${baseId}-panel-${id}`}
            className={`min-h-11 rounded-xl px-4 text-sm font-bold ${active === id ? 'bg-brand text-white' : 'bg-surface-2 text-ink'}`}
            onClick={() => setTab(id)}>{copy.tabs[id]}</button>
        ))}
      </div>
      {/* Every permitted panel stays mounted, so a result is still there after a look at the trace. */}
      {tabs.map(id => (
        <div key={id} role="tabpanel" id={`${baseId}-panel-${id}`} aria-labelledby={`${baseId}-tab-${id}`} hidden={active !== id} data-refund-panel={id}>
          {id === 'store' && <StoreRefundForm copy={copy} token={token} onOpenTrace={openTrace} />}
          {id === 'chargeback' && <ChargebackForm copy={copy} token={token} onOpenTrace={openTrace} />}
          {id === 'trace' && <TraceLookup copy={copy} trace={trace} />}
        </div>
      ))}
    </section>
  );
}

/** One submission at a time; the answer or the error replaces the previous one. */
function useRecorder(copy: RefundCopy) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [recorded, setRecorded] = useState<Recorded | null>(null);
  const running = useRef(false);
  const record = async (transactionId: string, run: () => Promise<RefundRecoveryResult>) => {
    if (running.current) return false;
    running.current = true;
    setBusy(true);
    setError('');
    setRecorded(null);
    try {
      const result = await run();
      setRecorded({ outcome: refundOutcome(result), result, transactionId, at: Date.now() });
      return true;
    } catch (failure) {
      setError(refundErrorText(copy, failure));
      return false;
    } finally {
      running.current = false;
      setBusy(false);
    }
  };
  return { busy, error, recorded, record };
}

function Confirm({ checked, onChange, children }: { checked: boolean; onChange: (value: boolean) => void; children: ReactNode }) {
  return (
    <label className="flex min-h-11 items-center gap-2.5 text-sm">
      <input type="checkbox" checked={checked} onChange={event => onChange(event.target.checked)} className="size-5 shrink-0 accent-[var(--color-brand)]" />
      <span>{children}</span>
    </label>
  );
}

/** A left-to-right ID box. The hint is tied to the box, not folded into its name. */
function IdField({ name, value, onChange, hintText }: { name: string; value: string; onChange: (value: string) => void; hintText?: string }) {
  const hintId = useId();
  return (
    <div>
      <label className="block">
        <span className={label}>{name}</span>
        <input required dir="ltr" maxLength={128} autoComplete="off" spellCheck={false} value={value} onChange={event => onChange(event.target.value)}
          aria-describedby={hintText ? hintId : undefined} className={field} />
      </label>
      {hintText && <p id={hintId} className={hint}>{hintText}</p>}
    </div>
  );
}

function StoreRefundForm({ copy, token, onOpenTrace }: { copy: RefundCopy; token: string; onOpenTrace?: (id: string) => void }) {
  const [transactionId, setTransactionId] = useState('');
  const [channel, setChannel] = useState<RefundChannel>('APPLE_PAY');
  const [eventId, setEventId] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const channelId = useId();
  const { busy, error, recorded, record } = useRecorder(copy);
  const valid = !!transactionId.trim() && !!eventId.trim() && confirmed;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!valid) return;
    const id = transactionId.trim();
    // Full refunds only: the two flags are fixed, and no amount is ever sent.
    const done = await record(id, () => adminApi.recordStoreRefund(token, { transactionId: id, channel, eventId: eventId.trim(), executed: true, fullRefund: true }));
    // An accepted answer empties the form, so the same event is not sent again by habit.
    if (done) { setTransactionId(''); setEventId(''); setConfirmed(false); }
  };

  return (
    <div className="space-y-3">
      <h3 className="text-[15px] font-bold">{copy.storeTitle}</h3>
      <p role="note" className="text-sm text-ink-2">{copy.storeNote}</p>
      <form className="space-y-3" onSubmit={event => void submit(event)}>
        <div className="grid gap-3 sm:grid-cols-2">
          <IdField name={copy.transactionId} value={transactionId} onChange={setTransactionId} hintText={copy.transactionIdHint} />
          <div>
            {/* Not wrapped: a wrapping label would take the option texts into the name of the list. */}
            <label htmlFor={channelId} className={label}>{copy.channel}</label>
            <select id={channelId} value={channel} onChange={event => setChannel(event.target.value as RefundChannel)} className={field}>
              {CHANNELS.map(key => <option key={key} value={key}>{copy.channels[key]}</option>)}
            </select>
          </div>
        </div>
        <IdField name={copy.eventId} value={eventId} onChange={setEventId} hintText={copy.eventIdHint} />
        <Confirm checked={confirmed} onChange={setConfirmed}>{copy.storeConfirm}</Confirm>
        <button type="submit" className={primary} disabled={!valid || busy}>{busy ? copy.working : copy.storeSubmit}</button>
      </form>
      <p role="alert" className="min-h-5 text-sm text-bad">{error}</p>
      {recorded && <Outcome copy={copy} recorded={recorded} onOpenTrace={onOpenTrace} />}
    </div>
  );
}

function ChargebackForm({ copy, token, onOpenTrace }: { copy: RefundCopy; token: string; onOpenTrace?: (id: string) => void }) {
  const [transactionId, setTransactionId] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const { busy, error, recorded, record } = useRecorder(copy);
  const valid = !!transactionId.trim() && confirmed;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!valid) return;
    const id = transactionId.trim();
    const done = await record(id, () => adminApi.recordChargeback(token, id));
    if (done) { setTransactionId(''); setConfirmed(false); }
  };

  return (
    <div className="space-y-3">
      <h3 className="text-[15px] font-bold">{copy.chargebackTitle}</h3>
      <p role="note" className="text-sm text-ink-2">{copy.chargebackNote}</p>
      <form className="space-y-3" onSubmit={event => void submit(event)}>
        <IdField name={copy.transactionId} value={transactionId} onChange={setTransactionId} hintText={copy.transactionIdHint} />
        <Confirm checked={confirmed} onChange={setConfirmed}>{copy.chargebackConfirm}</Confirm>
        <button type="submit" className={primary} disabled={!valid || busy}>{busy ? copy.working : copy.chargebackSubmit}</button>
      </form>
      <p role="alert" className="min-h-5 text-sm text-bad">{error}</p>
      {recorded && <Outcome copy={copy} recorded={recorded} onOpenTrace={onOpenTrace} />}
    </div>
  );
}

function Fact({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 py-1.5">
      <dt className="text-[13px] text-ink-2">{name}</dt>
      <dd className="text-[15px] font-semibold [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

/** The answer to a submission. The outcome is named in the title and never left to colour alone. */
function Outcome({ copy, recorded, onOpenTrace }: { copy: RefundCopy; recorded: Recorded; onOpenTrace?: (id: string) => void }) {
  const { locale } = useI18n();
  const { outcome, result, transactionId } = recorded;
  const tone = outcomeTone[outcome];
  const coins = (value: number) => fill(copy.coins, { n: formatNumber(value, locale) });
  const amount = (name: string, value?: number) => value !== undefined && <Fact name={name}><span data-amount={value}>{coins(value)}</span></Fact>;
  const needsTrace = outcome === 'review' || outcome === 'unknown';

  return (
    <div role="status" data-refund-outcome={outcome} className={`space-y-2 border-s-4 ps-4 ${tone.edge}`}>
      <h4 className={`text-base font-bold ${tone.title}`}>{copy.outcome[outcome].title}</h4>
      <p className="text-sm">{copy.outcome[outcome].text}</p>
      {outcome === 'review' && result.alreadyRecorded && <p className="text-sm">{copy.reviewRepeat}</p>}
      <p className="text-[13px] text-ink-2">{fill(copy.submittedFor, { id: ltr(transactionId), time: appTime(recorded.at) })}</p>
      <dl className="divide-y divide-line">
        {outcome === 'recovered' && <>
          {amount(copy.recoveryCoins, result.recoveryCoins)}
          {amount(copy.reclaimed, result.reclaimed)}
          {amount(copy.debtCreated, result.debtCreated)}
          {/* The stored balance goes below zero by the debt; the debt has its own line, so the balance stops at zero. */}
          {amount(copy.currentBalance, result.currentBalance === undefined ? undefined : Math.max(0, result.currentBalance))}
          {amount(copy.recoverableDebt, result.recoverableDebt)}
        </>}
        {result.ledgerId && (
          <Fact name={outcome === 'review' ? copy.reviewId : copy.ledgerId}><bdi dir="ltr" className="text-[13px] font-normal">{result.ledgerId}</bdi></Fact>
        )}
      </dl>
      {outcome === 'review' && (
        <div className="space-y-1.5">
          <h5 className="text-sm font-bold">{copy.reviewSteps}</h5>
          <ol className="list-decimal space-y-1 ps-5 text-sm">
            <li>{copy.reviewStep1}</li>
            <li>{copy.reviewStep2}</li>
          </ol>
          <p data-no-resubmit className="text-sm font-bold text-warn">{copy.reviewNoResubmit}</p>
        </div>
      )}
      {needsTrace && (onOpenTrace
        ? <button type="button" className={quiet} onClick={() => onOpenTrace(transactionId)}>{copy.openTrace}</button>
        : <p className="text-sm text-ink-2">{copy.reviewNoTrace}</p>)}
    </div>
  );
}

/** The trace lookup lives above its panel, so a result can start it. Only the latest lookup is shown. */
function useTrace(copy: RefundCopy, token: string) {
  const [lookup, setLookup] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<RefundTraceResult | null>(null);
  const latest = useRef(0);
  const run = async (value: string) => {
    const id = value.trim();
    if (!id) return;
    const turn = ++latest.current;
    setBusy(true);
    setError('');
    setResult(null);
    try {
      const found = await adminApi.refundTrace(token, id);
      if (turn === latest.current) setResult(found);
    } catch (failure) {
      if (turn === latest.current) setError(refundErrorText(copy, failure));
    } finally {
      if (turn === latest.current) setBusy(false);
    }
  };
  return { lookup, setLookup, busy, error, result, run };
}

function TraceLookup({ copy, trace: state }: { copy: RefundCopy; trace: ReturnType<typeof useTrace> }) {
  const { locale } = useI18n();
  const { lookup, setLookup, busy, error, run, result: trace } = state;
  const coins = (value: number) => fill(copy.coins, { n: formatNumber(value, locale) });
  const summary = trace?.refundSummary;
  const spent = trace ? [
    ...trace.downstream.heldOrders.map(row => ({ key: 'held-' + row.orderId, text: fill(copy.heldOrder, { id: ltr(row.orderId), coins: coins(row.heldByOriginLotCoins) }) })),
    ...trace.downstream.orders.map(row => ({ key: 'order-' + row.orderId, text: fill(copy.spentOrder, { id: ltr(row.orderId), coins: coins(row.fundedByOriginLotCoins) }) })),
    ...trace.downstream.gifts.map(row => ({ key: 'gift-' + row.giftId, text: fill(copy.spentGift, { id: ltr(row.giftId), coins: coins(row.fundedByOriginLotCoins) }) })),
  ] : [];

  return (
    <div className="space-y-3">
      <h3 className="text-[15px] font-bold">{copy.traceTitle}</h3>
      <p className="text-sm text-ink-2">{copy.traceHint}</p>
      <form className="flex flex-wrap items-end gap-2" onSubmit={event => { event.preventDefault(); void run(lookup); }}>
        <div className="min-w-0 flex-1 basis-64"><IdField name={copy.lookupId} value={lookup} onChange={setLookup} /></div>
        <button type="submit" className={primary} disabled={!lookup.trim() || busy}>{busy ? copy.working : copy.traceSubmit}</button>
      </form>
      <p role="alert" className="min-h-5 text-sm text-bad">{error}</p>
      {trace && summary && (
        <div data-refund-trace={summary.mode} className="space-y-3">
          <div>
            <h4 className={`text-base font-bold ${summary.mode === 'CLAWBACK' ? 'text-ok' : summary.mode === 'NOT_REFUNDED' ? 'text-ink' : 'text-warn'}`}>{copy.mode[summary.mode]}</h4>
            <p className="text-[13px] text-ink-2">{copy.matchedBy[trace.lookup.matchedBy]}</p>
          </div>
          <dl className="divide-y divide-line">
            <Fact name={copy.rechargeOrder}><bdi dir="ltr" className="text-[13px] font-normal">{trace.recharge.rechargeOrderId}</bdi></Fact>
            {trace.recharge.transactionId && <Fact name={copy.transactionId}><bdi dir="ltr" className="text-[13px] font-normal">{trace.recharge.transactionId}</bdi></Fact>}
            <Fact name={copy.user}><bdi>{trace.recharge.username || trace.recharge.userId}</bdi></Fact>
            <Fact name={copy.channel}>{copy.channels[trace.recharge.paymentMethod] ?? trace.recharge.paymentMethod}</Fact>
            <Fact name={copy.purchase}><bdi>{fill(copy.purchaseLine, { usd: formatCurrency(trace.recharge.amountUsd, 'USD', locale), coins: coins(trace.recharge.coins) })}</bdi></Fact>
            <Fact name={copy.rechargeStatus}>{copy.statuses[trace.recharge.status as keyof RefundCopy['statuses']] ?? trace.recharge.status}</Fact>
            <Fact name={copy.rechargedAt}>{appTime(trace.recharge.timestamp)}</Fact>
            <Fact name={copy.fromOriginLot}>{coins(summary.reclaimedFromOriginLot)}</Fact>
            <Fact name={copy.fromOtherLots}>{coins(summary.reclaimedFromOtherLots)}</Fact>
            <Fact name={copy.debtCreated}>{coins(summary.debtCreated)}</Fact>
            <Fact name={copy.debtRepaid}>{coins(summary.debtRepaid)}</Fact>
            <Fact name={copy.debtRemaining}>{coins(summary.debtRemaining)}</Fact>
            {summary.refundLedgerEntryId && <Fact name={copy.ledgerId}><bdi dir="ltr" className="text-[13px] font-normal">{summary.refundLedgerEntryId}</bdi></Fact>}
          </dl>
          <div>
            <h5 className="pb-1 text-sm font-bold">{copy.events}</h5>
            {summary.storeRefundEvents.length ? (
              <ul className="space-y-1 text-sm">
                {summary.storeRefundEvents.map(event => (
                  <li key={event.channel + event.eventId} className="[overflow-wrap:anywhere]">
                    {fill(copy.eventLine, { channel: copy.channels[event.channel], event: ltr(event.eventId), time: appTime(event.recordedAt) })}
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-ink-2">{copy.noEvents}</p>}
          </div>
          {spent.length > 0 && (
            <div>
              <h5 className="pb-1 text-sm font-bold">{copy.spentOn}</h5>
              <ul className="space-y-1 text-sm">{spent.map(row => <li key={row.key} className="[overflow-wrap:anywhere]">{row.text}</li>)}</ul>
            </div>
          )}
          <p className={`text-sm ${trace.invariantCheck.balanced ? 'text-ink-2' : 'font-bold text-bad'}`}>
            {fill(trace.invariantCheck.balanced ? copy.balanced : copy.unbalanced, {
              accounted: formatNumber(trace.invariantCheck.accountedCoins, locale), origin: formatNumber(trace.invariantCheck.originInitialCoins, locale),
            })}
          </p>
        </div>
      )}
    </div>
  );
}
