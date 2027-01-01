import { payoutWeb } from '@shared/payoutWeb';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '../app/AppContext';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { diamondCopy, diamondErrorText, fill } from '../components/diamondCopy';
import { formatCurrency, formatNumber } from '../i18n/format';
import { formatOrderTime } from '../lib/orderTime';
import { businessApi, type WithdrawalRecord } from '../services/businessApi';

const tone: Record<WithdrawalRecord['status'], string> = {
  PENDING: 'text-warn', APPROVED: 'text-brand-ink', PAID: 'text-ok', REJECTED: 'text-bad', CANCELLED: 'text-ink-2',
  IN_TRANSIT: 'text-brand-ink', FAILED_NOT_SENT: 'text-bad', FAILED_RETURNED: 'text-bad',
};

/**
 * The signed-in user's withdrawal requests under the diamond actions: amount, payout, time and
 * status, and Cancel on a request that is still under review. Nothing is drawn while there are none.
 * Twenty requests are read at a time; scrolling to the end reads the next twenty.
 * `revision` changes when a new request was just made, which reads the list again.
 */
export function WithdrawalRecords({ revision }: { revision: number }) {
  const { locale, authToken, fetchWallet, fetchTransactions, notify } = useApp();
  const copy = diamondCopy[locale];
  const [rows, setRows] = useState<WithdrawalRecord[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [target, setTarget] = useState<WithdrawalRecord | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const latest = useRef(0);

  // `after` continues the list; without it the list starts again from the newest request.
  const load = useCallback(async (after?: string) => {
    if (!authToken) return;
    const turn = ++latest.current;
    setLoading(true);
    try {
      const page = await businessApi.listWithdrawals(authToken, after);
      if (turn !== latest.current) return;
      setRows(current => after ? [...current, ...page.items.filter(item => !current.some(row => row.id === item.id))] : page.items);
      setCursor(page.nextCursor);
      setFailed(false);
    } catch {
      if (turn === latest.current) setFailed(true);
    } finally {
      if (turn === latest.current) setLoading(false);
    }
  }, [authToken]);
  useEffect(() => { void load(); }, [load, revision]);

  // Infinite scroll: the next page loads when the end of the list comes into view.
  // The same control is a button, so it also works by keyboard or where the observer is missing.
  const more = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const node = more.current;
    if (!node || !cursor || loading || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) void load(cursor);
    }, { rootMargin: '200px' });
    observer.observe(node);
    return () => observer.disconnect();
  }, [cursor, loading, load]);

  const cancel = async () => {
    if (!authToken || !target || cancelling) return;
    setCancelling(true);
    try {
      const row = await businessApi.cancelWithdrawal(authToken, target.id);
      notify(fill(copy.cancelDone, { d: formatNumber(row.diamondAmount, locale) }));
    } catch (error) {
      notify(diamondErrorText(locale, error));
    } finally {
      setCancelling(false);
      setTarget(null);
      void load(); void fetchWallet(); void fetchTransactions();
    }
  };

  if (failed && !rows.length) return (
    <div className="pt-[18px]">
      <p role="alert" className="text-sm text-ink-2">{copy.recordsFailed}</p>
      <button type="button" onClick={() => void load()} className="min-h-11 text-sm font-semibold text-brand-ink">{copy.retry}</button>
    </div>
  );
  if (!rows.length) return null;

  return (
    <section aria-label={copy.recordsTitle}>
      <h2 className="pb-1.5 pt-[18px] text-[13px] font-semibold text-ink-2">{copy.recordsTitle}</h2>
      <ul className="divide-y divide-line">
        {rows.map(row => (
          <li key={row.id} data-withdrawal-record={row.id} data-status={row.status} className="flex min-h-[54px] items-center gap-3 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-ink">
                <bdi>{fill(copy.recordAmount, { d: formatNumber(row.diamondAmount, locale), usd: formatCurrency(row.payoutUsd, 'USD', locale) })}</bdi>
              </p>
              <p className={`text-[13.5px] font-semibold ${tone[row.status]}`}>{copy.recordStatus[row.status]}</p>
              {row.checkEmail && <p className="text-sm text-ink-2">{payoutWeb[locale].check}</p>}
              {(row.status === 'FAILED_NOT_SENT' || row.status === 'FAILED_RETURNED') && (
                <p data-diamonds-returned className="text-[13.5px] text-ink-2">{fill(copy.recordReturned, { d: formatNumber(row.diamondAmount, locale) })}</p>
              )}
              {row.adminNote && <p dir="auto" className="text-[13.5px] text-ink-2 [overflow-wrap:anywhere]">{fill(copy.recordReason, { note: row.adminNote })}</p>}
              <p className="text-[13.5px] text-ink-2"><time dir="ltr" dateTime={new Date(row.createdAt).toISOString()}>{formatOrderTime(row.createdAt)}</time></p>
            </div>
            {row.status === 'PENDING' && (
              <button type="button" onClick={() => setTarget(row)} className="min-h-11 shrink-0 rounded-full px-2 text-sm font-semibold text-brand-ink">{copy.cancelRequest}</button>
            )}
          </li>
        ))}
      </ul>
      {cursor && (
        <button ref={more} type="button" disabled={loading} onClick={() => void load(cursor)}
          className="min-h-11 w-full text-center text-sm font-semibold text-brand-ink disabled:opacity-40">{copy.showMore}</button>
      )}
      <ConfirmDialog open={!!target} busy={cancelling} danger title={copy.cancelTitle}
        description={target ? fill(copy.cancelText, { d: formatNumber(target.diamondAmount, locale) }) : undefined}
        confirmLabel={copy.cancelRequest} cancelLabel={copy.keepRequest}
        onDismiss={() => { if (!cancelling) setTarget(null); }} onConfirm={() => void cancel()} />
    </section>
  );
}
