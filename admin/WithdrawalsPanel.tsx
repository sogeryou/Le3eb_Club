import { accountLabel } from '@shared/payoutWeb';
import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { adminMoney, adminNumber, adminTime } from './format';
import { useAdminLocale } from './adminLocale';
import { adminApi, type AdminWithdrawal } from './services/adminApi';
import { payoutConfirmCopy, type PayoutConfirmCopy } from './payoutConfirmCopy';
import { fill, withdrawalCopy, withdrawalErrorText, type WithdrawalCopy } from './withdrawalCopy';

const STATUSES = ['PENDING', 'APPROVED', 'IN_TRANSIT', 'PAID', 'FAILED_RETURNED', 'FAILED_NOT_SENT', 'REJECTED', 'CANCELLED'] as const;
const PAGE_SIZE = 50;
const ORDER_REF = /^[A-Za-z0-9_.:-]{1,128}$/;

const field = 'block min-h-11 w-full rounded-xl bg-surface-1 px-3 text-[15px] text-ink outline-none placeholder:text-ink-3 focus-visible:outline-2 focus-visible:outline-brand-ink';
const primary = 'min-h-11 rounded-xl bg-brand px-4 text-sm font-bold text-white disabled:opacity-40';
const quiet = 'min-h-11 rounded-xl bg-surface-2 px-4 text-sm font-bold text-ink disabled:opacity-40';
const statusTone: Record<AdminWithdrawal['status'], string> = {
  PENDING: 'text-warn', APPROVED: 'text-brand-ink', PAID: 'text-ok', REJECTED: 'text-bad', CANCELLED: 'text-ink-2',
  IN_TRANSIT: 'text-warn', FAILED_NOT_SENT: 'text-bad', FAILED_RETURNED: 'text-bad',
};

/** App time, 2026/12/13 21:04 in every language, kept left to right inside a right-to-left sentence. */
const appTime = adminTime;

/** `datetime-local` value for a moment, in the operator's own time zone. */
function localInputValue(time: number) {
  const date = new Date(time - new Date(time).getTimezoneOffset() * 60000);
  return date.toISOString().slice(0, 16);
}

/**
 * Admin withdrawals: a filtered list, review for FINANCE_RECON, and for SUPER_ADMIN the manual
 * payout pre-check and the form that records a transfer already sent outside the system.
 * A recorded transfer awaits arrival with the diamonds still frozen; a super admin then confirms
 * arrival (paid) or a full return (diamonds back), or returns the diamonds of a request never sent.
 * Those three are not offered on the admin's own request. No money moves from here.
 */
export function WithdrawalsPanel({ token, superAdmin, adminId, regionFilter }: { token: string; superAdmin: boolean; adminId?: string; regionFilter?: string }) {
  const { locale } = useAdminLocale();
  const copy = withdrawalCopy[locale];
  const after = payoutConfirmCopy[locale];
  const statusText = (key: AdminWithdrawal['status']) => key === 'IN_TRANSIT' || key === 'FAILED_NOT_SENT' || key === 'FAILED_RETURNED' ? after.status[key] : copy.status[key];
  const [alerts, setAlerts] = useState<{ overdue: number; review: number } | null>(null);
  const inFlight = useRef(false);
  const [status, setStatus] = useState<string>('PENDING');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<AdminWithdrawal[]>([]);
  const [total, setTotal] = useState(0);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [notice, setNotice] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);
  const [open, selectRow] = useState<{ id: string; mode: 'details' | 'approve' | 'reject' | 'payout' | 'arrive' | 'giveBack' | 'unsent' } | null>(null);
  const [busy, setBusy] = useState('');

  const detailLabel = after.viewAccount;
  const [detail, setDetail] = useState<Awaited<ReturnType<typeof adminApi.withdrawalAccount>>>();
  const readId = useRef(0);
  const invalidateRead = useCallback(() => { readId.current++; }, []);
  const clearSelection = useCallback(() => {
    invalidateRead();
    selectRow(null);
    setDetail(undefined);
  }, [invalidateRead]);
  useEffect(() => {
    clearSelection();
    return invalidateRead;
  }, [clearSelection, invalidateRead, token, regionFilter, status, page, search, adminId]);
  const setOpen = (next: typeof open) => {
    clearSelection();
    if (!next) return;
    selectRow(next);
    if (!['details', 'arrive', 'giveBack', 'payout'].includes(next.mode)) return;
    const read = readId.current;
    adminApi.withdrawalAccount(token, next.id).then(result => {
      if (read === readId.current && result.id === next.id) setDetail(result);
    }).catch(() => {
      if (read === readId.current) { clearSelection(); setNotice({ tone: 'bad', text: copy.loadFailed }); }
    });
  };

  const listRead = useRef(0);
  const load = useCallback(async () => {
    const current = ++listRead.current;
    setState('loading');
    try {
      const result = await adminApi.listWithdrawals(token, { status: status || undefined, page, pageSize: PAGE_SIZE });
      if (current !== listRead.current) return;
      setRows(result.items ?? []);
      setTotal(result.total ?? 0);
      setAlerts(result.overdueCount === undefined ? null : { overdue: result.overdueCount, review: result.manualReviewCount ?? 0 });
      setState('ready');
    } catch {
      if (current === listRead.current) setState('failed');
    }
    // regionFilter is sent by adminApi itself; it is listed so a change reloads the list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, status, page, regionFilter]);
  useEffect(() => { void load(); }, [load]);

  const act = async (id: string, done: string, run: () => Promise<unknown>, errors?: PayoutConfirmCopy['errors']) => {
    // The ref closes the gap before `busy` is drawn: a double press submits once.
    if (busy || inFlight.current) return;
    inFlight.current = true;
    setBusy(id);
    setNotice(null);
    try {
      await run();
      setNotice({ tone: 'ok', text: done });
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      setNotice({ tone: 'bad', text: code === 'REFUND_INCOME_REVIEW' ? after.incomeReview : errors?.[code as keyof PayoutConfirmCopy['errors']] ?? withdrawalErrorText(copy, error) });
    } finally {
      clearSelection();
      inFlight.current = false;
      setBusy('');
      await load();
    }
  };

  // Ending a request after approval: for a super admin, and never on the admin's own request.
  const afterButtons = (row: AdminWithdrawal): (readonly ['arrive' | 'giveBack' | 'unsent', string, string])[] => {
    if (!superAdmin || row.userId === adminId) return [];
    if (row.status === 'IN_TRANSIT') return [['arrive', primary, after.arrive], ['giveBack', quiet, after.giveBack]];
    return row.status === 'APPROVED' && !row.orderRef ? [['unsent', quiet, after.unsent]] : [];
  };
  const needle = search.trim().toLowerCase();
  const visible = needle ? rows.filter(row => [row.username, row.userId, row.id].some(value => value?.toLowerCase().includes(needle))) : rows;
  const money = (value: number) => adminMoney(value, 'USD', locale);
  const time = appTime;
  // Bidi isolates keep a Latin name or a dollar amount in place inside an Arabic sentence.
  const isolate = (value: string) => '\u2068' + value + '\u2069';
  const holdNote = (row: AdminWithdrawal) => row.refundIncomeReview ? ' ' + after.stillHeld : '';
  const summaryOf = (row: AdminWithdrawal) => ({
    user: isolate(row.username || row.userId), n: adminNumber(row.diamondAmount), usd: isolate(money(row.payoutUsd)),
  });

  return (
    <section aria-label={copy.title} className="max-w-3xl text-ink">
      <h2 className="pb-3 text-lg font-bold">{copy.title}</h2>
      <div className="flex flex-wrap items-center gap-2 pb-3">
        <select aria-label={copy.statusFilter} value={status} onChange={event => { setStatus(event.target.value); setPage(1); }}
          className={`${field} w-auto min-w-40`}>
          <option value="">{copy.all}</option>
          {STATUSES.map(key => <option key={key} value={key}>{statusText(key)}</option>)}
        </select>
        <input type="search" aria-label={copy.search} placeholder={copy.search} value={search} onChange={event => setSearch(event.target.value)}
          className={`${field} min-w-0 flex-1 basis-56`} />
      </div>
      <p className="pb-2 text-[13px] text-ink-2">{copy.searchHint}</p>
      {alerts && <p data-payout-alerts className={`pb-2 text-[13px] ${alerts.overdue || alerts.review ? 'font-semibold text-warn' : 'text-ink-2'}`}>
        {fill(after.counts, { overdue: adminNumber(alerts.overdue), review: adminNumber(alerts.review) })}</p>}

      <p role="status" className={`min-h-5 pb-2 text-sm ${notice?.tone === 'bad' ? 'text-bad' : 'text-ok'}`}>{notice?.text}</p>

      {state === 'failed' ? (
        <div className="py-10 text-center">
          <p role="alert" className="pb-3 text-ink-2">{copy.loadFailed}</p>
          <button type="button" className={quiet} onClick={() => void load()}>{copy.retry}</button>
        </div>
      ) : state === 'loading' && !rows.length ? (
        <p className="py-10 text-center text-ink-2">{copy.loading}</p>
      ) : !visible.length ? (
        <p className="py-10 text-center font-bold">{copy.empty}</p>
      ) : (
        <ul className="divide-y divide-line">
          {visible.map(row => (
            <li key={row.id} data-withdrawal={row.id} data-status={row.status} className="py-3">
              <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
                <div className="min-w-0 flex-1 basis-60">
                  <p className="flex flex-wrap items-baseline gap-x-2">
                    <bdi className="font-semibold [overflow-wrap:anywhere]">{row.username || row.userId}</bdi>
                    <span className={`text-[13px] font-semibold ${statusTone[row.status]}`}>{statusText(row.status)}</span>
                  </p>
                  <p className="text-[15px]">
                    {fill(copy.diamonds, { n: adminNumber(row.diamondAmount) })}
                    {' · '}<bdi>{fill(copy.payout, { usd: money(row.payoutUsd) })}</bdi>
                    {row.feeUsd > 0 && <>{' · '}<bdi>{fill(copy.fee, { usd: money(row.feeUsd) })}</bdi></>}
                  </p>
                  <p className="text-[13px] text-ink-2">
                    {fill(copy.requested, { time: time(row.createdAt) })}
                    {row.reviewedAt !== undefined && <>{' · '}{fill(copy.reviewed, { time: time(row.reviewedAt) })}</>}
                  </p>
                  {row.status === 'PAID' && row.paidAt !== undefined && (
                    <p className="text-[13px] text-ink-2 [overflow-wrap:anywhere]">{fill(copy.paidLine, { time: time(row.paidAt), ref: row.orderRef ?? '—' })}</p>
                  )}
                  {row.status === 'IN_TRANSIT' && <>
                    {row.sentAt !== undefined && <p className="text-[13px] text-ink-2 [overflow-wrap:anywhere]">{fill(after.sentLine, { time: time(row.sentAt), ref: row.orderRef ?? '—' })}</p>}
                    <p data-still-frozen className="text-[13px] text-warn">{fill(after.frozenLine, { n: adminNumber(row.diamondAmount) })}</p>
                    {row.overdue && <p data-overdue className="text-[13px] font-semibold text-bad">{after.overdue}</p>}
                  </>}
                  {(row.manualReview || row.refundIncomeReview) && (
                    <p data-manual-review className="text-[13px] font-semibold text-warn">
                      {row.refundIncomeReview ? after.incomeReview : after.manualReview}
                      {row.status === 'IN_TRANSIT' && row.refundIncomeReview && <> {after.recall} {after.stillHeld}</>}
                    </p>
                  )}
                  {(row.status === 'FAILED_RETURNED' || row.status === 'FAILED_NOT_SENT') && row.failedAt !== undefined && (
                    <p className="text-[13px] text-ink-2">{fill(after.returnedLine, { time: time(row.failedAt) })}</p>
                  )}
                  {row.accountMask && <p className="text-sm"><bdi>{row.payoutMethod} {row.network} {row.accountMask}</bdi></p>}
                  {row.accountUnavailable && <p className="text-sm text-warn">{copy.loadFailed}</p>}
                  {row.accountRequired && <p className="text-sm text-warn">{after.missingAccount}</p>}
                  {row.adminNote && <p dir="auto" className="text-[13px] text-ink-2 [overflow-wrap:anywhere]">{fill(copy.note, { note: row.adminNote })}</p>}
                  <p className="text-xs text-ink-3 [overflow-wrap:anywhere]"><bdi dir="ltr">{row.id}</bdi></p>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  {row.accountMask && <button type="button" className={quiet} data-view-account disabled={!!busy}
                    aria-expanded={open?.id === row.id && open.mode === 'details'}
                    onClick={() => setOpen(open?.id === row.id && open.mode === 'details' ? null : { id: row.id, mode: 'details' })}>{detailLabel}</button>}
                  {row.status === 'PENDING' && <>
                    <button type="button" className={primary} disabled={!!busy || row.refundIncomeReview || row.manualReview || row.accountRequired || row.accountUnavailable} aria-expanded={open?.id === row.id && open.mode === 'approve'}
                      onClick={() => setOpen(open?.id === row.id && open.mode === 'approve' ? null : { id: row.id, mode: 'approve' })}>
                      {copy.approve}
                    </button>
                    <button type="button" className={quiet} disabled={!!busy} aria-expanded={open?.id === row.id && open.mode === 'reject'}
                      onClick={() => setOpen(open?.id === row.id && open.mode === 'reject' ? null : { id: row.id, mode: 'reject' })}>{copy.reject}</button>
                  </>}
                  {row.status === 'APPROVED' && superAdmin && (
                    <button type="button" className={primary} disabled={!!busy} aria-expanded={open?.id === row.id && open.mode === 'payout'}
                      onClick={() => setOpen(open?.id === row.id && open.mode === 'payout' ? null : { id: row.id, mode: 'payout' })}>{row.refundIncomeReview || row.manualReview ? after.pastTransfer : copy.payoutOpen}</button>
                  )}
                  {afterButtons(row).map(([mode, look, label]) => (
                    <button key={mode} type="button" className={look} disabled={!!busy} aria-expanded={open?.id === row.id && open.mode === mode}
                      onClick={() => setOpen(open?.id === row.id && open.mode === mode ? null : { id: row.id, mode })}>{label}</button>
                  ))}
                </div>
              </div>
              {open?.id === row.id && detail?.id === row.id && (
                <div data-account-detail className="my-2 rounded-lg bg-surface-1 p-3 text-sm [overflow-wrap:anywhere]">
                  <bdi>{accountLabel(detail.account)}</bdi>
                  {detail.orderRef && <p><bdi>{detail.orderRef}</bdi></p>}
                </div>
              )}
              {open?.id === row.id && open.mode === 'approve' && !row.manualReview && !row.refundIncomeReview && row.status === 'PENDING' && (
                // An approval cannot be taken back, so the reviewer confirms who and how much first.
                <div role="group" aria-label={copy.confirmApprove} data-approve-confirm className="mt-3 space-y-2 border-s-2 border-warn ps-3">
                  <p className="text-sm">{fill(copy.approveConfirm, summaryOf(row))}</p>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className={primary} disabled={!!busy}
                      onClick={() => void act(row.id, copy.approved, () => adminApi.reviewWithdrawal(token, row.id, { decision: 'APPROVE' }))}>
                      {busy === row.id ? copy.working : copy.confirmApprove}
                    </button>
                    <button type="button" className={quiet} onClick={() => setOpen(null)}>{copy.cancel}</button>
                  </div>
                </div>
              )}
              {open?.id === row.id && open.mode === 'reject' && row.status === 'PENDING' && (
                <RejectForm copy={copy} busy={busy === row.id} onCancel={() => setOpen(null)}
                  onSubmit={note => void act(row.id, copy.rejected, () => adminApi.reviewWithdrawal(token, row.id, { decision: 'REJECT', note }))} />
              )}
              {open?.id === row.id && open.mode === 'payout' && detail?.id === row.id && row.status === 'APPROVED' && superAdmin && (
                <PayoutForm onReview={() => {
                    clearSelection();
                    setNotice({ tone: 'bad', text: after.incomeReview });
                    void load();
                  }} copy={copy} token={token} row={row} summary={fill(after.sendConfirm, summaryOf(row))} busy={busy === row.id} onCancel={() => setOpen(null)}
                  onSubmit={receipt => void act(row.id, after.markedSent, () => adminApi.withdrawalMarkPaid(token, row.id, receipt))} />
              )}
              {open?.id === row.id && superAdmin && row.userId !== adminId && (
                open.mode === 'arrive' && row.status === 'IN_TRANSIT' && detail?.id === row.id && detail.orderRef ? (
                  <AfterSendForm key="arrive" mode="arrive" method={detail.account.method} copy={copy} after={after} busy={busy === row.id} summary={fill(after.arriveConfirm, summaryOf(row))} onCancel={() => setOpen(null)}
                    onSubmit={({ how }) => void act(row.id, after.arrived, () => adminApi.withdrawalConfirmPaid(token, row.id, { orderRef: detail.orderRef!, confirmation: how }), after.errors)} />
                ) : open.mode === 'giveBack' && row.status === 'IN_TRANSIT' && detail?.id === row.id && detail.orderRef ? (
                  <AfterSendForm key="giveBack" mode="giveBack" copy={copy} after={after} busy={busy === row.id} recordedRef={detail.orderRef} summary={fill(after.giveBackConfirm, summaryOf(row)) + holdNote(row)} onCancel={() => setOpen(null)}
                    onSubmit={({ reason, orderRef }) => void act(row.id, fill(after.returned, { n: adminNumber(row.diamondAmount) }) + holdNote(row), () => adminApi.withdrawalConfirmReturn(token, row.id, { orderRef, reason }), after.errors)} />
                ) : open.mode === 'unsent' && row.status === 'APPROVED' ? (
                  <AfterSendForm key="unsent" mode="unsent" copy={copy} after={after} busy={busy === row.id} summary={fill(after.unsentConfirm, summaryOf(row)) + holdNote(row)} onCancel={() => setOpen(null)}
                    onSubmit={({ reason }) => void act(row.id, fill(after.returned, { n: adminNumber(row.diamondAmount) }) + holdNote(row), () => adminApi.withdrawalFailUnsent(token, row.id, { reason }), after.errors)} />
                ) : null
              )}
            </li>
          ))}
        </ul>
      )}

      <div className="flex items-center justify-between gap-3 pt-3">
        <p className="text-[13px] text-ink-2">{fill(copy.pageOf, { page: adminNumber(page), total: adminNumber(total) })}</p>
        <div className="flex gap-2">
          <button type="button" className={quiet} disabled={page <= 1 || state === 'loading'} onClick={() => setPage(page - 1)}>{copy.previous}</button>
          <button type="button" className={quiet} disabled={page * PAGE_SIZE >= total || state === 'loading'} onClick={() => setPage(page + 1)}>{copy.next}</button>
        </div>
      </div>
    </section>
  );
}

function RejectForm({ copy, busy, onSubmit, onCancel }: { copy: WithdrawalCopy; busy: boolean; onSubmit: (note: string) => void; onCancel: () => void }) {
  const [note, setNote] = useState('');
  return (
    <form className="mt-3 space-y-2" onSubmit={event => { event.preventDefault(); if (note.trim()) onSubmit(note.trim()); }}>
      <label className="block">
        <span className="block pb-1 text-[13px] font-semibold text-ink-2">{copy.rejectReason}</span>
        <textarea required maxLength={1000} rows={2} dir="auto" value={note} onChange={event => setNote(event.target.value)} className={`${field} py-2.5`} />
      </label>
      <p className="text-[13px] text-ink-2">{copy.rejectReasonHint}</p>
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="min-h-11 rounded-xl bg-bad px-4 text-sm font-bold text-white disabled:opacity-40" disabled={busy || !note.trim()}>
          {busy ? copy.working : copy.confirmReject}
        </button>
        <button type="button" className={quiet} onClick={onCancel}>{copy.cancel}</button>
      </div>
    </form>
  );
}

/**
 * The three steps after approval that end a request: arrival confirmed, transfer returned, never sent.
 * The first press shows the amount, the diamonds and what will happen; the second press sends it.
 */
function AfterSendForm({ method, mode, copy, after, busy, summary, recordedRef, onSubmit, onCancel }: {
  mode: 'arrive' | 'giveBack' | 'unsent'; copy: WithdrawalCopy; after: PayoutConfirmCopy; busy: boolean; summary: string; method?: 'WISE' | 'USDT'; recordedRef?: string;
  onSubmit: (values: { how: 'RECEIVED' | 'CHAIN_SUCCESS'; reason: string; orderRef: string }) => void; onCancel: () => void;
}) {
  const [how, setHow] = useState<'' | 'RECEIVED' | 'CHAIN_SUCCESS'>('');
  const [reason, setReason] = useState('');
  const [orderRef, setOrderRef] = useState('');
  const [armed, setArmed] = useState(false);
  useEffect(() => { setArmed(false); }, [how, reason, orderRef]);
  const mismatch = mode === 'giveBack' && !!orderRef.trim() && orderRef.trim() !== recordedRef;
  const valid = mode === 'arrive' ? !!how : !!reason.trim() && (mode === 'unsent' || (ORDER_REF.test(orderRef.trim()) && !mismatch));
  const title = mode === 'arrive' ? after.arriveTitle : mode === 'giveBack' ? after.giveBackTitle : after.unsentTitle;
  return (
    <form className="mt-3 space-y-2" data-after-send={mode} aria-label={title} onSubmit={event => {
      event.preventDefault();
      if (!valid || busy) return;
      if (!armed) { setArmed(true); return; }
      onSubmit({ how: how || 'RECEIVED', reason: reason.trim(), orderRef: orderRef.trim() });
    }}>
      <h3 className="text-[15px] font-bold">{title}</h3>
      {mode === 'arrive' ? (
        <fieldset className="space-y-1">
          <legend className="pb-1 text-[13px] font-semibold text-ink-2">{after.arriveHow}</legend>
          {(['RECEIVED', 'CHAIN_SUCCESS'] as const).filter(key => key === (method === 'USDT' ? 'CHAIN_SUCCESS' : 'RECEIVED')).map(key => (
            <label key={key} className="flex min-h-11 items-center gap-2.5 text-sm">
              <input type="radio" name="arrival" checked={how === key} onChange={() => setHow(key)} className="size-5 shrink-0 accent-[var(--color-brand)]" />
              <span>{after.how[key]}</span>
            </label>
          ))}
        </fieldset>
      ) : <>
        {mode === 'giveBack' && (
          <label className="block">
            <span className="block pb-1 text-[13px] font-semibold text-ink-2">{after.originalRef}</span>
            <input required dir="ltr" maxLength={128} autoComplete="off" value={orderRef} onChange={event => setOrderRef(event.target.value)} className={field} />
          </label>
        )}
        {mismatch && <p role="alert" className="text-[13px] text-bad">{after.refMismatch}</p>}
        <label className="block">
          <span className="block pb-1 text-[13px] font-semibold text-ink-2">{after.reason}</span>
          <textarea required maxLength={500} rows={2} dir="auto" value={reason} onChange={event => setReason(event.target.value)} className={`${field} py-2.5`} />
        </label>
        <p className="text-[13px] text-ink-2">{after.reasonHint}</p>
      </>}
      {armed && valid && <p role="alert" data-after-confirm className="border-s-2 border-warn ps-3 text-sm">{summary}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={mode === 'arrive' ? primary : 'min-h-11 rounded-xl bg-bad px-4 text-sm font-bold text-white disabled:opacity-40'} disabled={!valid || busy}>
          {busy ? copy.working : armed && valid ? (mode === 'arrive' ? after.arriveDo : after.giveBackDo) : mode === 'arrive' ? after.arrive : mode === 'giveBack' ? after.giveBack : after.unsent}
        </button>
        <button type="button" className={quiet} onClick={onCancel}>{copy.cancel}</button>
      </div>
    </form>
  );
}

function PayoutForm({ onReview, copy, token, row, summary, busy, onSubmit, onCancel }: {
  onReview: () => void; copy: WithdrawalCopy; token: string; row: AdminWithdrawal; summary: string; busy: boolean;
  onSubmit: (receipt: { orderRef: string; paidAt: number }) => void; onCancel: () => void;
}) {
  const { locale } = useAdminLocale();
  const [check, setCheck] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);
  const [checking, setChecking] = useState(false);
  const [orderRef, setOrderRef] = useState('');
  const [paidAt, setPaidAt] = useState(() => localInputValue(Date.now()));
  const [confirmed, setConfirmed] = useState(false);
  const lockId = useId();
  const paidTime = new Date(paidAt).getTime();
  // UI lock: the payment can be recorded only after a pre-check passed for this request while this form is open.
  const after = payoutConfirmCopy[locale];
  const review = !!(row.refundIncomeReview || row.manualReview);
  const checked = !review && check?.tone === 'ok';
  const [debtBlocked, setDebtBlocked] = useState(false);
  const [alreadySent, setAlreadySent] = useState(false);
  const receiptOnly = review || debtBlocked;
  const unlocked = checked || (receiptOnly && alreadySent);
  const valid = unlocked && ORDER_REF.test(orderRef.trim()) && Number.isFinite(paidTime) && confirmed;
  const [armed, setArmed] = useState(false);
  useEffect(() => { setArmed(false); }, [orderRef, paidAt, confirmed, unlocked]);

  const precheck = async () => {
    setChecking(true);
    setCheck(null);
    setDebtBlocked(false);
    setAlreadySent(false);
    try {
      const result = await adminApi.withdrawalPayoutCheck(token, row.id);
      setCheck({ tone: 'ok', text: fill(copy.precheckOk, { usd: adminMoney(result.payoutUsd, 'USD', locale), time: appTime(result.checkedAt) }) });
      setDebtBlocked(false);
    } catch (error) {
      if (error instanceof Error && error.message === 'REFUND_INCOME_REVIEW') {
        onReview();
        return;
      }
      setCheck({ tone: 'bad', text: withdrawalErrorText(copy, error) });
      setDebtBlocked(error instanceof Error && error.message === 'WALLET_DEBT_BLOCKED');
    } finally {
      setChecking(false);
    }
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!valid) return;
    // First press shows who is paid and how much; the second press records it.
    if (!armed) { setArmed(true); return; }
    // The picker works in whole minutes. Inside the current minute, or the minute of the approval,
    // the start of the minute would fall before the approval or after "now", so the exact moment is sent.
    const now = Date.now();
    let moment = paidTime;
    if (now - moment < 60000) moment = now;
    else if (row.reviewedAt !== undefined && moment < row.reviewedAt && row.reviewedAt - moment < 60000) moment = row.reviewedAt;
    onSubmit({ orderRef: orderRef.trim(), paidAt: moment });
  };

  return (
    <div className="mt-3 space-y-3" data-payout-form>
      <h3 className="text-[15px] font-bold">{review ? after.pastTransfer : copy.payoutTitle}</h3>
      {!review && <p role="note" className="border-s-2 border-warn ps-3 text-sm text-warn">{copy.payoutWarning}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={quiet} disabled={review || checking || busy} onClick={() => void precheck()}>{checking ? copy.working : copy.precheck}</button>
        <p role="status" data-precheck={check?.tone} className={`min-w-0 flex-1 basis-56 text-sm ${review || check?.tone === 'bad' ? 'text-bad' : 'text-ok'}`}>{review ? after.incomeReview : check?.text}</p>
      </div>
      <form className="space-y-2" onSubmit={submit}>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="block">
            <span className="block pb-1 text-[13px] font-semibold text-ink-2">{copy.orderRef}</span>
            <input required dir="ltr" maxLength={128} autoComplete="off" value={orderRef} onChange={event => setOrderRef(event.target.value)} className={field} />
          </label>
          <label className="block">
            <span className="block pb-1 text-[13px] font-semibold text-ink-2">{copy.paidAt}</span>
            <input required type="datetime-local" dir="ltr" value={paidAt} max={localInputValue(Date.now() + 60000)} onChange={event => setPaidAt(event.target.value)} className={field} />
          </label>
        </div>
        <p className="text-[13px] text-ink-2">{copy.orderRefHint}</p>
        {receiptOnly && (
          <div role="group" aria-label={copy.alreadySentTitle} data-already-sent className="space-y-1 border-s-2 border-warn ps-3">
            <h4 className="text-sm font-bold text-warn">{copy.alreadySentTitle}</h4>
            {!review && <p className="text-[13px] text-ink-2">{copy.alreadySentText}</p>}
            <label className="flex min-h-11 items-center gap-2.5 text-sm">
              <input type="checkbox" checked={alreadySent} onChange={event => setAlreadySent(event.target.checked)} className="size-5 shrink-0 accent-[var(--color-brand)]" />
              <span>{review ? after.pastConfirm : copy.alreadySentConfirm}</span>
            </label>
          </div>
        )}
        {!unlocked && !receiptOnly && <p id={lockId} data-payout-lock className="text-[13px] text-ink-2">{copy.precheckFirst}</p>}
        <label className="flex min-h-11 items-center gap-2.5 text-sm">
          <input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} className="size-5 shrink-0 accent-[var(--color-brand)]" />
          <span>{copy.confirmPaid}</span>
        </label>
        {armed && valid && <p role="alert" data-pay-confirm className="border-s-2 border-warn ps-3 text-sm">{summary}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="submit" className={primary} disabled={!valid || busy} aria-describedby={unlocked || receiptOnly ? undefined : lockId}>{busy ? copy.working : armed && valid ? copy.confirmMarkPaid : copy.markPaid}</button>
          <button type="button" className={quiet} onClick={onCancel}>{copy.cancel}</button>
        </div>
      </form>
    </div>
  );
}
