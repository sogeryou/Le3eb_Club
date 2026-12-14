import { useEffect, useState } from 'react';
import { regions, type Region } from '@shared/regions';
import { regionButtonClass, regionCall, regionFieldClass, useRegionCopy } from '../client/components/RegionChangePanel';

type QueueUser = { id: string; username: string; region: Region | null; nationality: string | null; country?: string | null; kind: string; decision?: { reason: string }; streak?: { candidate: Region | null } };
export function RegionManager({ token }: { token: string }) {
  const c = useRegionCopy(); const [filter, setFilter] = useState('');
  const [queue, setQueue] = useState<QueueUser[]>([]);
  const [error, setError] = useState(false); const [busy, setBusy] = useState(false);
  const [page, setPage] = useState(1); const [total, setTotal] = useState(0);
  const load = async () => {
    const query = '?page=' + page + '&pageSize=20' + (filter ? '&region=' + filter : '');
    const q = await regionCall<{ items: QueueUser[]; total: number }>(token, '/api/admin/regions/review-queue' + query);
    setQueue(q.items); setTotal(q.total);
  };
  useEffect(() => { void load().catch(() => setError(true)); }, [token, filter, page]); // eslint-disable-line react-hooks/exhaustive-deps
  const run = async (path: string, body: object) => {
    if (busy) return; setBusy(true); setError(false);
    try { await regionCall(token, path, body); await load(); } catch { setError(true); } finally { setBusy(false); }
  };
  return <details className="rounded-2xl border border-white/15 bg-[#180c26] p-5" open>
    <summary className="cursor-pointer text-lg font-bold">{c.admin}</summary>
    <div className="mt-4 space-y-4">
      <select aria-label={c.pages} className={regionFieldClass} value={filter} onChange={e => { setFilter(e.target.value); setPage(1); }}><option value="">{c.all}</option>{regions.map(r => <option key={r} value={r}>{c.names[r]}</option>)}<option value="unplaced">{c.unplaced}</option></select>
      <Transfer token={token} refresh={load} />
      {error && <p role="alert">{c.failed}</p>}
      {queue.map(u => <PlacementReview key={u.id} row={u} busy={busy} onReview={(region, reason) => run('/api/admin/regions/users/' + u.id + (u.region ? '/dismiss' : '/placement'), { ...(u.region ? {} : { region }), reason })} />)}
      {!queue.length && <p>{c.none}</p>}
      <button className="min-h-11 underline" disabled={busy} onClick={() => { void load().catch(() => setError(true)); }}>{c.refresh}</button>
      <nav className="flex items-center gap-3" aria-label={c.pages}>
        <button className={regionButtonClass} disabled={busy || page === 1} onClick={() => setPage(p => p - 1)}>{c.previous}</button>
        <span>{page} / {Math.max(1, Math.ceil(total / 20))}</span>
        <button className={regionButtonClass} disabled={busy || page * 20 >= total} onClick={() => setPage(p => p + 1)}>{c.next}</button>
      </nav>
    </div>
  </details>;
}
type Candidate = { id: string; username: string; region: Region };
type Preview = { from: Region; target: Region; coins: number; targetCoins: number; diamonds: number;
  rate: string; token: string; expiresAt: number };
function Transfer({ token, refresh }: { token: string; refresh: () => Promise<void> }) {
  const c = useRegionCopy();
  const [search, setSearch] = useState('');
  const [users, setUsers] = useState<Candidate[]>([]);
  const [id, setId] = useState('');
  const [target, setTarget] = useState<Region | ''>('');
  const [reason, setReason] = useState('');
  const [preview, setPreview] = useState<Preview>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [revision, setRevision] = useState(0);
  const user = users.find(u => u.id === id);
  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      void regionCall<{ items: Candidate[] }>(token, '/api/admin/regions/users?search=' + encodeURIComponent(search))
        .then(r => { if (active) setUsers(r.items); }).catch(() => { if (active) setMessage(c.failed); });
    }, 200);
    return () => { active = false; clearTimeout(timer); };
  }, [search, token, c.failed, revision]);
  const run = async () => {
    if (busy || !user || !target || !reason.trim()) return;
    setBusy(true); setMessage('');
    const url = '/api/admin/regions/users/' + encodeURIComponent(id) + '/transfer/';
    try {
      if (!preview) setPreview(await regionCall<Preview>(token, url + 'preview', { target, reason }));
      else {
        await regionCall(token, url + 'confirm', { target, reason, token: preview.token, expiresAt: preview.expiresAt, confirmed: true });
        setPreview(undefined); setId(''); setTarget(''); setReason(''); setUsers([]); setRevision(r => r + 1);
        setMessage(c.done); void refresh().catch(() => setMessage(c.done + ' · ' + c.refresh));
      }
    } catch { setPreview(undefined); setMessage(c.failed); }
    finally { setBusy(false); }
  };
  return <fieldset disabled={busy} className="space-y-3 rounded-xl border border-white/20 p-4" onChange={() => { setPreview(undefined); setMessage(''); }}>
    <legend className="px-2 font-bold">{c.transfer}</legend>
    <div className="grid gap-3 md:grid-cols-3">
      <label>{c.search}<input className={regionFieldClass} value={search} onChange={e => { setSearch(e.target.value); setUsers([]); setId(''); setTarget(''); }} /></label>
      <label>{c.user}<select aria-label={c.user} className={regionFieldClass} value={id} onChange={e => { setId(e.target.value); setTarget(''); }}>
        <option value="">—</option>{users.map(u => <option key={u.id} value={u.id}>{u.username} · {u.id}</option>)}
      </select></label>
      <label>{c.target}<select aria-label={c.target} className={regionFieldClass} value={target} onChange={e => setTarget(e.target.value as Region)}>
        <option value="">—</option>{regions.filter(r => r !== user?.region).map(r => <option key={r} value={r}>{c.names[r]}</option>)}
      </select></label>
    </div>
    <label className="block">{c.reason}<input className={regionFieldClass} value={reason} maxLength={500} onChange={e => setReason(e.target.value)} /></label>
    {preview && <div className="rounded-lg bg-white/10 p-4">
      <h3>{user?.username} · <bdi>{id}</bdi> · <bdi dir="ltr"><bdi>{c.names[preview.from]}</bdi> → <bdi>{c.names[preview.target]}</bdi></bdi></h3>
      <p>{c.coins} <bdi dir="ltr">{preview.coins} → {preview.targetCoins}</bdi> · {c.rate} <bdi dir="ltr">{preview.rate}</bdi></p>
      <p className="font-bold text-amber-200">{c.clearDiamonds} <bdi dir="ltr">{preview.diamonds} → 0</bdi></p>
    </div>}
    <button type="button" className={regionButtonClass} disabled={!user || !target || !reason.trim()} onClick={() => void run()}>{preview ? c.confirm : c.preview}</button>
    {message && <p role="status">{message}</p>}
  </fieldset>;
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
