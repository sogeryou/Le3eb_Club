import { useEffect, useState } from 'react';
import { regions, type Region, type RegionAssetSnapshot, type RegionChangeRequest } from '@shared/regions';
import { RegionAssets, regionStatus, regionButtonClass, regionCall, regionFieldClass, useRegionCopy } from '../client/components/RegionChangePanel';

type ReviewRequest = RegionChangeRequest & { liveAssets?: RegionAssetSnapshot; user?: { username: string } };
type QueueUser = { id: string; username: string; region: Region | null; nationality: string | null; country?: string | null; kind: string; decision?: { reason: string }; streak?: { candidate: Region | null } };
export function RegionManager({ token }: { token: string }) {
  const c = useRegionCopy(); const [filter, setFilter] = useState('');
  const [requests, setRequests] = useState<ReviewRequest[]>([]); const [queue, setQueue] = useState<QueueUser[]>([]);
  const [error, setError] = useState(false); const [busy, setBusy] = useState(false);
  const [page, setPage] = useState(1); const [total, setTotal] = useState(0);
  const load = async () => {
    const query = '?page=' + page + '&pageSize=20' + (filter ? '&region=' + filter : '');
    const [r, q] = await Promise.all([regionCall<{ items: ReviewRequest[]; total: number }>(token, '/api/admin/regions/change-requests' + query),
      regionCall<{ items: QueueUser[]; total: number }>(token, '/api/admin/regions/review-queue' + query)]);
    setRequests(r.items); setQueue(q.items);
    setTotal(Math.max(r.total, q.total));
  };
  useEffect(() => { void load().catch(() => setError(true)); }, [token, filter, page]); // eslint-disable-line react-hooks/exhaustive-deps
  const run = async (path: string, body: object) => {
    if (busy) return; setBusy(true); setError(false);
    try { await regionCall(token, path, body); await load(); } catch { setError(true); } finally { setBusy(false); }
  };
  return <details className="rounded-2xl border border-white/15 bg-[#180c26] p-5" open>
    <summary className="cursor-pointer text-lg font-bold">{c.admin}</summary>
    <div className="mt-4 space-y-4">
      <select aria-label={c.target} className={regionFieldClass} value={filter} onChange={e => { setFilter(e.target.value); setPage(1); }}><option value="">{c.all}</option>{regions.map(r => <option key={r} value={r}>{c.names[r]}</option>)}<option value="unplaced">{c.unplaced}</option></select>
      <p className="text-sm text-amber-200">{c.operationsNotice}</p>{error && <p role="alert">{c.failed}</p>}
      {requests.map(r => <RequestReview key={r.id} row={r} busy={busy} onReview={(decision, reason) => run('/api/admin/regions/change-requests/' + r.id + '/decision', { decision, reason, expectedRevision: r.liveAssets?.revision ?? r.snapshot.revision })} />)}
      {queue.map(u => <PlacementReview key={u.id} row={u} busy={busy} onReview={(region, reason) => run('/api/admin/regions/users/' + u.id + (u.region ? '/dismiss' : '/placement'), { ...(u.region ? {} : { region }), reason })} />)}
      {!requests.length && !queue.length && <p>{c.none}</p>}
      <button className="min-h-11 underline" disabled={busy} onClick={() => { void load().catch(() => setError(true)); }}>{c.refresh}</button>
      <nav className="flex items-center gap-3" aria-label={c.pages}>
        <button className={regionButtonClass} disabled={busy || page === 1} onClick={() => setPage(p => p - 1)}>{c.previous}</button>
        <span>{page} / {Math.max(1, Math.ceil(total / 20))}</span>
        <button className={regionButtonClass} disabled={busy || page * 20 >= total} onClick={() => setPage(p => p + 1)}>{c.next}</button>
      </nav>
    </div>
  </details>;
}
function RequestReview({ row, busy, onReview }: { row: ReviewRequest; busy: boolean; onReview: (decision: 'APPROVE' | 'REJECT', reason: string) => void }) {
  const c = useRegionCopy(); const [reason, setReason] = useState('');
  return <article className="space-y-3 rounded-xl border border-white/15 p-4">
    <h3 className="font-bold">{row.user?.username ?? row.userId} · {row.from ? c.names[row.from] : c.unplaced} → {c.names[row.target]}</h3>
    <p>{c.requestNote}: {row.reason}</p><p>{c.status}: {regionStatus(row.status, c)}</p>
    <h4>{c.snapshot}</h4><RegionAssets assets={row.snapshot} operations />
    {row.liveAssets && <><h4>{c.live}</h4><RegionAssets assets={row.liveAssets} operations /></>}
    {row.status === 'PENDING' && <form className="space-y-3" onSubmit={e => e.preventDefault()}>
      <label className="block">{c.reviewNote}<textarea className={regionFieldClass} required maxLength={500} value={reason} onChange={e => setReason(e.target.value)} /></label>
      <div className="flex gap-3"><button className={regionButtonClass} type="button" disabled={busy || !reason.trim()} onClick={() => onReview('APPROVE', reason)}>{c.approve}</button>
        <button className={regionButtonClass} type="button" disabled={busy || !reason.trim()} onClick={() => onReview('REJECT', reason)}>{c.reject}</button></div>
    </form>}
  </article>;
}
function PlacementReview({ row, busy, onReview }: { row: QueueUser; busy: boolean; onReview: (region: Region, reason: string) => void }) {
  const c = useRegionCopy(); const [region, setRegion] = useState<Region>('ar'); const [reason, setReason] = useState('');
  const originLabel = row.country ?? row.nationality ?? '';
  const reasonLabel = row.decision?.reason === 'default-fallback-review' ? c.defaultFallback : row.decision?.reason;
  return <article className="space-y-3 rounded-xl border border-white/15 p-4"><h3>{row.username} · {row.region ? c.names[row.region] : c.unplaced}{originLabel ? ` · ${originLabel}` : ''}</h3>
    <p>{reasonLabel} {row.streak?.candidate ? c.names[row.streak.candidate] : ''}</p>
    <form className="space-y-3" onSubmit={e => { e.preventDefault(); onReview(region, reason); }}>
      {!row.region && <label>{c.target}<select className={regionFieldClass} value={region} onChange={e => setRegion(e.target.value as Region)}>{regions.map(r => <option key={r} value={r}>{c.names[r]}</option>)}</select></label>}
      <label>{c.reviewNote}<textarea required maxLength={500} className={regionFieldClass} value={reason} onChange={e => setReason(e.target.value)} /></label>
      <button className={regionButtonClass} disabled={busy || !reason.trim()}>{row.region ? c.dismiss : c.place}</button>
    </form></article>;
}
