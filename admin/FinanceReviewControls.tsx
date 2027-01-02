import { useCallback, useEffect, useRef, useState } from 'react';
import { useAdminLocale } from './adminLocale';
import { financeReviewCopy } from './financeReviewCopy';
import { adminApi, type FinanceReview, type IncomeCase } from './services/adminApi';

type Action = 'APPROVE' | 'REJECT' | 'WITHDRAW';
const amount = (value: string) => /^-?\d+$/.test(value) ? Number(value) : NaN;

export function FinanceReviewControls({ token, actor, userId, input, button, onChange }: {
  token: string; actor: string; userId: string; input: string; button: string; onChange: () => Promise<void>;
}) {
  const { locale } = useAdminLocale();
  const t = financeReviewCopy[locale];
  const [kind, choose] = useState<FinanceReview['kind']>('ADJUST');
  const [coins, setCoins] = useState('');
  const [diamonds, setDiamonds] = useState('');
  const [source, setSource] = useState('');
  const [reason, setReason] = useState('');
  const [cases, setCases] = useState<IncomeCase[]>([]);
  const [rows, setRows] = useState<FinanceReview[]>([]);
  const [receipt, setReceipt] = useState<FinanceReview>();
  const [review, setReview] = useState<{ id: string; action: Action }>();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const retry = useRef<{ signature: string; key: string } | undefined>(undefined);
  const lock = useRef(false);
  const sequence = useRef(0);
  const load = useCallback(async () => {
    const seq = ++sequence.current;
    try {
      const { items, incomeCases } = await adminApi.financeReviews(token);
      if (seq !== sequence.current) return;
      setCases(incomeCases.filter(c => c.recipientId === userId || c.userId === userId));
      setRows(items.filter(r => r.userId === userId || r.recipientId === userId).reverse());
      setReceipt(old => old && items.find(r => r.id === old.id));
    } catch { if (seq === sequence.current) setError(t.retry); }
  }, [token, userId, t]);
  useEffect(() => { void load(); }, [load]);
  const refund = kind === 'GIFT' || kind === 'ORDER';
  const submit = async () => {
    if (lock.current) return;
    const coinDelta = amount(coins || '0');
    const diamondDelta = kind === 'ADJUST' ? amount(diamonds || '0') : 0;
    if (!Number.isSafeInteger(coinDelta) || !Number.isSafeInteger(diamondDelta) ||
        (kind === 'ADJUST' ? !coinDelta && !diamondDelta : coinDelta <= 0) || !reason.trim() || (refund && !source.trim())) {
      setError(t.invalid); return;
    }
    const body = refund ? { kind, sourceId: source.trim(), coins: coinDelta, reason: reason.trim() }
      : kind === 'VOUCHER' ? { coins: coinDelta, code: reason.trim() } : { coinDelta, diamondDelta, reason: reason.trim() };
    const signature = JSON.stringify([kind, body]);
    if (retry.current?.signature !== signature) retry.current = { signature, key: crypto.randomUUID() };
    lock.current = true;
    setBusy(true); setError(''); setReceipt(undefined);
    try {
      const row = await adminApi.submitReview(token, userId, kind, body, retry.current.key);
      retry.current = undefined;
      setReceipt(row); setCoins(''); setDiamonds(''); setReason(''); setSource('');
      await load();
    } catch { setError(t.retry); }
    finally { lock.current = false; setBusy(false); }
  };
  const decide = async () => {
    if (!review || !note.trim() || lock.current) return;
    lock.current = true;
    setBusy(true); setError('');
    try {
      const result = await adminApi.decideReview(token, review.id, review.action, note.trim());
      setReview(undefined); setNote('');
      if (result.status === 'APPROVED') await onChange();
    } catch { setError(t.retry); }
    finally { await load(); lock.current = false; setBusy(false); }
  };
  return <section data-finance-reviews className="space-y-3 border-t border-white/10 pt-3 text-start text-sm text-white [overflow-wrap:anywhere]">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h4 className="font-bold">{t.title}</h4>
      <button type="button" disabled={busy} className={button} onClick={() => { setError(''); void load(); }}>{t.refresh}</button>
    </div>
    <fieldset disabled={busy} className="min-w-0 space-y-2">
      <div className="flex flex-wrap gap-2">
        {(['ADJUST','VOUCHER','ORDER','GIFT'] as const).map(k =>
          <button type="button" key={k} data-user-form={k === 'ADJUST' ? 'walletAdjust' : k === 'VOUCHER' ? 'voucher' : undefined}
            aria-pressed={kind === k} className={button + (kind === k ? ' ring-2 ring-sky-400' : '')} onClick={() => {
              if (kind === k) return;
              choose(k); setCoins(''); setDiamonds(''); setReason(''); setSource(''); setError(''); setReceipt(undefined);
            }}>{t[k]}</button>)}
      </div>
      {refund && <><p>{t.refund}</p><label className="block">{t.source}<input dir="ltr" maxLength={128} className={input}
        value={source} onChange={e => setSource(e.target.value)} /></label></>}
      <div className="grid gap-2 sm:grid-cols-2">
        <label>{t.coins}<input dir="ltr" className={input} value={coins} onChange={e => setCoins(e.target.value)} /></label>
        {kind === 'ADJUST' && <label>{t.diamonds}<input dir="ltr" className={input} value={diamonds} onChange={e => setDiamonds(e.target.value)} /></label>}
      </div>
      <label className="block">{t.reason}<input dir="auto" maxLength={kind === 'VOUCHER' ? 64 : 500}
        className={input} value={reason} onChange={e => setReason(e.target.value)} /></label>
      <button type="button" className={button} onClick={() => void submit()}>{t.submit}</button>
    </fieldset>
    {cases.map(c => <form key={JSON.stringify([c.purchaseId,c.incomeLotId])} data-income-case
      className="space-y-2 rounded-xl bg-white/5 p-3" onSubmit={async e => {
        e.preventDefault();
        const submitter = (e.nativeEvent as SubmitEvent).submitter;
        if (lock.current || !(submitter instanceof HTMLButtonElement)) return;
        const kind = submitter.value === 'INCOME_RECOVER' ? 'INCOME_RECOVER' : 'INCOME_RELEASE';
        const reason = String(new FormData(e.currentTarget).get('reason') ?? '').trim();
        if (!reason) return;
        const body = { kind, incomeLotId: c.incomeLotId, purchaseId: c.purchaseId, reason };
        const signature = JSON.stringify(body);
        if (retry.current?.signature !== signature) retry.current = { signature, key: crypto.randomUUID() };
        lock.current = true;
        setBusy(true); setError(''); setReceipt(undefined);
        try {
          setReceipt(await adminApi.submitReview(token, userId, kind, body, retry.current.key));
          retry.current = undefined;
          await load();
        } catch { setError(t.retry); }
        finally { lock.current = false; setBusy(false); }
      }}>
      <p>{t.disputed} · <bdi>{c.sourceId}</bdi> · <bdi>{c.purchaseId}</bdi> · {t.diamonds} <bdi>{c.frozen}</bdi></p>
      {!c.canRecover && <p>{t.releaseOnly}</p>}
      <label>{t.reason}<input name="reason" className={input} required maxLength={500} dir="auto" /></label>
      {(['INCOME_RECOVER','INCOME_RELEASE'] as const).map(action =>
        <button type="submit" value={action} key={action} className={button}
          disabled={busy || (action === 'INCOME_RECOVER' && !c.canRecover)}>{t[action]}</button>)}
    </form>)}
    {error && <p role="alert" className="text-amber-300">{error}</p>}
    {receipt && <div role="status" data-review-receipt>
      {t.sent} · <bdi>{receipt.id}</bdi> · {t[receipt.status]} · {t.user} <bdi>{receipt.userId}</bdi>
      {receipt.status === 'PENDING' && <p>{t.second}</p>}
      {receipt.status === 'VERIFY' && <p>{t.hold}</p>}
    </div>}
    {rows.map(r => {
      const mine = r.submittedBy === actor;
      const open = r.status === 'PENDING' || r.status === 'VERIFY';
      const actions: Action[] = !open ? [] : mine ? ['WITHDRAW'] :
        [r.userId, r.recipientId].includes(actor) ? [] : r.canApprove ? ['APPROVE','REJECT'] : r.canReject ? ['REJECT'] : [];
      return <article key={r.id} data-review-id={r.id} data-review-status={r.status} className="space-y-2 rounded-xl bg-white/5 p-3">
        <p className="font-bold">{t[r.kind]} · {t[r.status]}</p>
        <p className="text-xs text-gray-300"><bdi>{r.id}</bdi> · {t.by} <bdi>{r.submittedBy}</bdi></p>
        <p>{t.user} <bdi>{r.userId}</bdi> {r.recipientId && <>/ <bdi>{r.recipientId}</bdi></>}</p>
        {r.sourceId && <p>{t.source} <bdi>{r.sourceId}</bdi> <bdi>{r.purchaseId}</bdi></p>}
        <p>{t.coins} <bdi>{r.coinDelta}</bdi> · {t.diamonds} <bdi>{!r.incomeLotId && r.sourceId && r.returnedDiamonds === undefined ? "—" : r.returnedDiamonds ? -r.returnedDiamonds : r.diamondDelta}</bdi></p>
        <p>{t.reason} · <bdi>{r.reason}</bdi></p>
        {r.decisionReason && <p>{t.review} · <bdi>{r.decisionReason}</bdi> · <bdi>{r.decidedBy}</bdi></p>}
        {r.holdReason === 'SOURCE_UNVERIFIED' && r.status === 'VERIFY' && (r.evidenceRecorded ? <p>{t.recorded}</p> :
          <form onSubmit={async e => {
            e.preventDefault();
            if (lock.current) return;
            const ref = String(new FormData(e.currentTarget).get('reference')).trim();
            lock.current = true; setBusy(true); setError('');
            try { await adminApi.reviewEvidence(token, r.id, ref); await load(); }
            catch { setError(t.retry); } finally { lock.current = false; setBusy(false); }
          }}>
            <label>{t.evidence}<input dir="ltr" name="reference" required maxLength={128} className={input} /></label>
            <button className={button} disabled={busy}>{t.confirm}</button>
          </form>)}
        {mine && r.status === 'PENDING' && <p>{t.second}</p>}
        {r.status === 'VERIFY' && <p className="text-amber-300">{t.hold}</p>}
        <div className="flex flex-wrap gap-2">{actions.map(action => <button type="button" key={action} disabled={busy}
          className={button} onClick={() => { setReview({ id: r.id, action }); setNote(''); }}>{t[action]}</button>)}</div>
        {review?.id === r.id && actions.includes(review.action) && <fieldset disabled={busy} className="min-w-0 space-y-2">
          <label className="block">{t.review}<input dir="auto" className={input} maxLength={500} value={note} onChange={e => setNote(e.target.value)} /></label>
          <button type="button" disabled={!note.trim()} className={button} onClick={() => void decide()}>{t.confirm} · {t[review.action]}</button>
          <button type="button" className={button} onClick={() => setReview(undefined)}>{t.cancel}</button>
        </fieldset>}
      </article>;
    })}
  </section>;
}
