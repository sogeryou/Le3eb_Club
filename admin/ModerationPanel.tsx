import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { MODERATION_REASON_MAX_LENGTH, moderationTakedownReasonCodes, type ModerationTakedownReasonCode } from '@shared/moderation';
import { PrivateImage } from '../client/components/PrivateImage';
import { useI18n } from '../client/i18n/I18nProvider';
import { formatOrderTime } from '../client/lib/orderTime';
import { useAdminLocale } from './adminLocale';
import { adminModerationCopy } from './sharedCopy';
import { adminApi, type AdminModerationAppeal, type AdminModerationContent, type AdminModerationReport, type ModerationContentStatus, type ModerationTargetRef } from './services/adminApi';
import { fill, isDenied, supportCopy, type SupportCopy } from './supportCopy';

const PAGE_SIZE = 40;
const NOTE_MAX = 1000;
const field = 'block w-full rounded-xl bg-surface-1 px-3 py-2.5 text-[15px] text-ink outline-none placeholder:text-ink-3 focus-visible:outline-2 focus-visible:outline-brand-ink';
const pick = 'min-h-11 min-w-40 rounded-xl bg-surface-1 px-3 text-[15px] text-ink outline-none focus-visible:outline-2 focus-visible:outline-brand-ink';
const primary = 'min-h-11 rounded-xl bg-brand px-4 text-sm font-bold text-white disabled:opacity-40';
const danger = 'min-h-11 rounded-xl bg-bad px-4 text-sm font-bold text-white disabled:opacity-40';
const quiet = 'min-h-11 rounded-xl bg-surface-2 px-4 text-sm font-bold text-ink disabled:opacity-40';
const time = (value: number) => '\u2066' + formatOrderTime(value) + '\u2069';
const isolate = (value: string) => '\u2068' + value + '\u2069';
const statusTone: Record<string, string> = { PENDING: 'text-warn', RESOLVED: 'text-ok', APPROVED: 'text-ok', DISMISSED: 'text-ink-2', REJECTED: 'text-bad' };
const contentTone: Record<ModerationContentStatus, string> = { ACTIVE: 'text-ok', TAKEN_DOWN: 'text-bad', DELETED: 'text-ink-2', MISSING: 'text-ink-2' };

type Step =
  | { kind: 'resolve' | 'dismiss' | 'takedown' | 'takedownOnly' | 'restore'; id: string }
  | { kind: 'approveAppeal' | 'rejectAppeal'; id: string };
type Loaded<T> = { state: 'loading' | 'ready' | 'failed' | 'forbidden'; items: T[]; nextCursor: string | null };
const blank = <T,>(): Loaded<T> => ({ state: 'loading', items: [], nextCursor: null });

const refOf = (row: { targetType: string; targetId: string; targetPostId?: string; postId?: string }): ModerationTargetRef | null =>
  row.targetType === 'COMMUNITY_POST' ? { targetType: 'COMMUNITY_POST', targetId: row.targetId, postId: row.targetId }
    : row.targetType === 'COMMUNITY_COMMENT' && (row.targetPostId || row.postId)
      ? { targetType: 'COMMUNITY_COMMENT', targetId: row.targetId, postId: (row.targetPostId || row.postId)! } : null;

/**
 * The reported or appealed post or comment, from the admin read of moderation content: taken-down
 * content and content from other regions are shown too. Images are read with the admin's token and
 * held in memory only while shown. Anything the server will not give is "unavailable"; there is
 * no fallback to the app's own read or to a public address.
 */
function ModerationContent({ token, source, id, copy }: { token: string; source: 'report' | 'appeal'; id: string; copy: SupportCopy }) {
  const c = copy.moderation;
  const [found, setFound] = useState<AdminModerationContent | 'unavailable' | 'failed' | undefined>(undefined);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    setFound(undefined);
    adminApi.moderationContent(token, source, id).then(value => { if (live) setFound(value); })
      .catch((error: Error) => { if (live) setFound(error.message === 'MODERATION_CONTENT_UNAVAILABLE' ? 'unavailable' : 'failed'); });
    return () => { live = false; };
  }, [token, source, id, attempt]);
  if (found === undefined) return <p className="text-[13px] text-ink-2">{c.contentLoading}</p>;
  if (found === 'unavailable') return <p data-reported-content="unavailable" className="text-[13px] text-ink-2">{c.contentUnavailable}</p>;
  if (found === 'failed') return <p data-reported-content="failed" role="alert" className="text-[13px] text-ink-2">
    {c.contentFailed} <button type="button" className="underline" onClick={() => setAttempt(n => n + 1)}>{copy.retry}</button>
  </p>;
  return <div data-reported-content="shown" data-content-state={found.targetModerationStatus} className="space-y-2 rounded-xl bg-surface-1 p-3">
    <p className="flex flex-wrap items-baseline gap-x-2 text-[13px] text-ink-2">
      <span className="font-semibold">{c.target[found.targetType]}</span>
      <span>{fill(c.contentBy, { name: isolate(found.authorUsername || found.authorUserId) })}</span>
      <span>{time(found.timestamp)}</span>
      <span className={`font-semibold ${contentTone[found.targetModerationStatus]}`}>{c.contentStatus[found.targetModerationStatus]}</span>
    </p>
    {found.content && <p dir="auto" className="whitespace-pre-wrap break-words text-[15px]">{found.content}</p>}
    {!!found.images.length && <ul className="flex flex-wrap gap-2 pt-1">
      {found.images.map((src, index) => <li key={src}>
        <PrivateImage kind="cover" src={src} token={token} alt={fill(copy.image, { n: index + 1 })} className="size-28 rounded-lg bg-surface-2 object-cover" />
      </li>)}
    </ul>}
  </div>;
}

/**
 * Report review and appeal review for REVIEW_MODERATE. A report shows the reporter's images and,
 * where this account may read it, the reported content; content can be taken down or restored,
 * and each decision asks for confirmation first.
 */
export function ModerationPanel({ token, regionFilter }: { token: string; regionFilter?: string }) {
  const { locale } = useAdminLocale();
  const copy = supportCopy[locale];
  const c = copy.moderation;
  const reasons = adminModerationCopy(locale).takedownReasons;
  const reportReasons: Record<string, string> = adminModerationCopy(locale).reportReasons;
  /** A community report stores "CODE" or "CODE: details"; the code is shown by its name. */
  const reportReason = (value: string) => {
    const [code, ...rest] = value.split(': ');
    return reportReasons[code] ? [reportReasons[code], rest.join(': ')].filter(Boolean).join(': ') : value;
  };
  const [tab, setTab] = useState<'reports' | 'appeals'>('reports');
  const [status, setStatus] = useState('PENDING');
  const [reports, setReports] = useState<Loaded<AdminModerationReport>>(blank);
  const [appeals, setAppeals] = useState<Loaded<AdminModerationAppeal>>(blank);
  const [openId, setOpenId] = useState<string | null>(null);
  const [step, setStep] = useState<Step | null>(null);
  const [note, setNote] = useState('');
  const [reasonCode, setReasonCode] = useState<ModerationTakedownReasonCode>('SPAM');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);

  const load = useCallback(async (cursor?: string) => {
    const query = { status: status || undefined, pageSize: PAGE_SIZE, ...(cursor ? { cursor } : { page: 1 }) };
    const apply = <T,>(set: (update: (previous: Loaded<T>) => Loaded<T>) => void, read: () => Promise<{ items: T[]; nextCursor?: string | null }>) =>
      read().then(page => set(previous => {
        const items = cursor ? [...previous.items, ...page.items] : page.items;
        // The server hands back a cursor on the last page too; a short page means there is no more.
        return { state: 'ready', items, nextCursor: page.items.length === PAGE_SIZE ? page.nextCursor ?? null : null };
      })).catch(error => set(previous => ({ ...previous, state: isDenied(error) ? 'forbidden' : 'failed' })));
    if (tab === 'reports') await apply<AdminModerationReport>(setReports, () => adminApi.listModerationReports(token, query));
    else await apply<AdminModerationAppeal>(setAppeals, () => adminApi.listModerationAppeals(token, query));
  }, [token, tab, status, regionFilter]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [load]);

  const start = (next: Step) => { setStep(next); setNote(''); setReasonCode('SPAM'); setNotice(null); };
  const act = async (done: string, run: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      await run();
      setStep(null);
      setNotice({ tone: 'ok', text: done });
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      setStep(null);
      setNotice({ tone: 'bad', text: c.errors[code] ?? (isDenied(error) ? copy.forbidden : copy.failed) });
    } finally {
      setBusy(false);
      await load();
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!step) return;
    const text = note.trim() || undefined;
    if (step.kind === 'approveAppeal' || step.kind === 'rejectAppeal') {
      const approve = step.kind === 'approveAppeal';
      return void act(approve ? c.done.appealApproved : c.done.appealRejected,
        () => adminApi.decideModerationAppeal(token, step.id, { decision: approve ? 'APPROVE_RESTORE' : 'REJECT', note: text }));
    }
    const report = reports.items.find(row => row.id === step.id);
    if (!report) return;
    const target = refOf(report);
    if (step.kind === 'resolve') return void act(c.done.resolved, () => adminApi.resolveModerationReport(token, report.id, { status: 'RESOLVED', note: text }));
    if (step.kind === 'dismiss') return void act(c.done.dismissed, () => adminApi.resolveModerationReport(token, report.id, { status: 'DISMISSED', note: text }));
    if (step.kind === 'takedown') return void act(c.done.takenDown,
      () => adminApi.resolveModerationReport(token, report.id, { status: 'RESOLVED', action: 'TAKEDOWN', reasonCode, supportNote: text }));
    if (!target) return;
    if (step.kind === 'takedownOnly') return void act(c.done.takenDown, () => adminApi.takedownContent(token, target, { reasonCode, supportNote: text, reportId: report.id }));
    return void act(c.done.restored, () => adminApi.restoreContent(token, target, { note: text }));
  };

  const CONFIRM: Record<Step['kind'], { title: string; body?: string; note: string; danger: boolean }> = {
    resolve: { title: c.confirmResolve, note: c.internalNote, danger: false },
    dismiss: { title: c.confirmDismiss, body: c.confirmDismissBody, note: c.internalNote, danger: false },
    takedown: { title: c.confirmTakedown, body: c.confirmTakedownBody, note: c.supportNote, danger: true },
    takedownOnly: { title: c.confirmTakedown, body: c.confirmTakedownBody, note: c.supportNote, danger: true },
    restore: { title: c.confirmRestore, body: c.confirmRestoreBody, note: c.internalNote, danger: false },
    approveAppeal: { title: c.confirmApproveAppeal, body: c.confirmApproveAppealBody, note: c.authorNote, danger: false },
    rejectAppeal: { title: c.confirmRejectAppeal, body: c.confirmRejectAppealBody, note: c.authorNote, danger: true },
  };
  const confirmForm = (id: string) => step?.id === id && <form onSubmit={submit} data-moderation-confirm={step.kind} className="mt-3 space-y-2 border-s-2 border-warn ps-3">
    <p className="text-sm font-bold">{CONFIRM[step.kind].title}</p>
    {CONFIRM[step.kind].body && <p className="text-sm text-ink-2">{CONFIRM[step.kind].body}</p>}
    {(step.kind === 'takedown' || step.kind === 'takedownOnly') && <label className="block">
      <span className="block pb-1 text-[13px] font-semibold text-ink-2">{c.reasonCode}</span>
      <select value={reasonCode} disabled={busy} onChange={event => setReasonCode(event.target.value as ModerationTakedownReasonCode)} className={`${field} min-h-11`}>
        {moderationTakedownReasonCodes.map(code => <option key={code} value={code}>{reasons[code]}</option>)}
      </select>
    </label>}
    <label className="block">
      <span className="block pb-1 text-[13px] font-semibold text-ink-2">{CONFIRM[step.kind].note}</span>
      <textarea rows={2} dir="auto" value={note} disabled={busy} onChange={event => setNote(event.target.value)} className={field}
        maxLength={step.kind === 'takedown' || step.kind === 'takedownOnly' ? MODERATION_REASON_MAX_LENGTH : NOTE_MAX} />
    </label>
    <div className="flex flex-wrap gap-2">
      <button type="submit" className={CONFIRM[step.kind].danger ? danger : primary} disabled={busy}>{busy ? copy.working : copy.confirm}</button>
      <button type="button" className={quiet} disabled={busy} onClick={() => setStep(null)}>{copy.cancel}</button>
    </div>
  </form>;

  const current: Loaded<unknown> = tab === 'reports' ? reports : appeals;
  const statuses = tab === 'reports' ? (['PENDING', 'RESOLVED', 'DISMISSED'] as const) : (['PENDING', 'APPROVED', 'REJECTED'] as const);
  const statusLabel = (key: string) => tab === 'reports' ? c.reportStatus[key as keyof typeof c.reportStatus] : c.appealStatus[key as keyof typeof c.appealStatus];
  const contentBadge = (value?: ModerationContentStatus) => value
    ? <span data-content-status={value} className={`text-[13px] font-semibold ${contentTone[value]}`}>{c.contentStatus[value]}</span> : null;

  return <section aria-label={c.title} data-admin-moderation className="max-w-3xl text-ink">
    <h2 className="pb-3 text-lg font-bold">{c.title}</h2>
    <div role="tablist" className="flex gap-2 pb-3">
      {(['reports', 'appeals'] as const).map(id => <button key={id} type="button" role="tab" aria-selected={tab === id}
        onClick={() => { setTab(id); setStatus('PENDING'); setStep(null); setOpenId(null); setNotice(null); }}
        className={tab === id ? primary : quiet}>{id === 'reports' ? c.tabReports : c.tabAppeals}</button>)}
    </div>
    <div className="flex flex-wrap items-center gap-2 pb-3">
      <select aria-label={copy.statusFilter} value={status} onChange={event => { setStatus(event.target.value); setStep(null); }} className={pick}>
        <option value="">{copy.all}</option>
        {statuses.map(key => <option key={key} value={key}>{statusLabel(key)}</option>)}
      </select>
      <button type="button" className={quiet} onClick={() => void load()}>{copy.refresh}</button>
    </div>
    <p role="status" className={`min-h-5 pb-2 text-sm ${notice?.tone === 'bad' ? 'text-bad' : 'text-ok'}`}>{notice?.text}</p>

    {current.state === 'forbidden' ? <p role="alert" className="py-10 text-center text-ink-2">{copy.forbidden}</p>
      : current.state === 'failed' ? <div className="py-10 text-center">
        <p role="alert" className="pb-3 text-ink-2">{copy.loadFailed}</p>
        <button type="button" className={quiet} onClick={() => void load()}>{copy.retry}</button>
      </div>
        : current.state === 'loading' ? <p className="py-10 text-center text-ink-2">{copy.loading}</p>
          : !current.items.length ? <p className="py-10 text-center font-bold">{tab === 'reports' ? c.emptyReports : c.emptyAppeals}</p>
            : tab === 'reports' ? <ul className="divide-y divide-line">
              {reports.items.map(row => {
                const target = refOf(row);
                const open = openId === row.id;
                const live = row.targetModerationStatus === 'ACTIVE';
                return <li key={row.id} data-report={row.id} data-status={row.status} className="py-3">
                  <p className="flex flex-wrap items-baseline gap-x-2">
                    <span className="font-semibold">{c.target[row.targetType]}</span>
                    <span className={`text-[13px] font-semibold ${statusTone[row.status]}`}>{c.reportStatus[row.status]}</span>
                    {contentBadge(row.targetModerationStatus)}
                  </p>
                  <p className="text-[13px] text-ink-2 [overflow-wrap:anywhere]">
                    {fill(c.reporter, { name: isolate(row.reporterUsername || row.reporterUserId) })} · {fill(c.reported, { time: time(row.createdAt) })}{row.targetId ? <> · {fill(c.targetId, { id: isolate(row.targetId) })}</> : null}
                  </p>
                  <p className="pt-1 text-[13px] font-semibold text-ink-2">{c.reason}</p>
                  <p dir="auto" className="whitespace-pre-wrap break-words text-[15px]">{reportReason(row.reason)}</p>
                  {row.resolutionNote && <p dir="auto" className="text-[13px] text-ink-2 [overflow-wrap:anywhere]">{fill(c.resolvedNote, { note: row.resolutionNote })}</p>}
                  <div className="flex flex-wrap gap-2 pt-2">
                    <button type="button" className={quiet} aria-expanded={open} onClick={() => setOpenId(open ? null : row.id)}>{open ? c.hideDetails : c.showDetails}</button>
                    {row.status === 'PENDING' && <>
                      {target && live && <button type="button" className={danger} disabled={busy} onClick={() => start({ kind: 'takedown', id: row.id })}>{c.takedown}</button>}
                      <button type="button" className={quiet} disabled={busy} onClick={() => start({ kind: 'resolve', id: row.id })}>{c.resolveOnly}</button>
                      <button type="button" className={quiet} disabled={busy} onClick={() => start({ kind: 'dismiss', id: row.id })}>{c.dismiss}</button>
                    </>}
                    {row.status !== 'PENDING' && target && live && <button type="button" className={danger} disabled={busy} onClick={() => start({ kind: 'takedownOnly', id: row.id })}>{c.takedownOnly}</button>}
                    {target && row.targetModerationStatus === 'TAKEN_DOWN' && <button type="button" className={quiet} disabled={busy} onClick={() => start({ kind: 'restore', id: row.id })}>{c.restore}</button>}
                  </div>
                  {confirmForm(row.id)}
                  {open && <div data-report-detail className="mt-3 space-y-3">
                    {!!row.attachments?.length && <div>
                      <p className="pb-1 text-[13px] font-semibold text-ink-2">{c.evidence}</p>
                      {/* Evidence images are private: read with the admin's token through the admin attachment route. */}
                      <ul className="flex flex-wrap gap-2">
                        {row.attachments.map((item, index) => <li key={item.id}>
                          <PrivateImage kind="cover" src={item.url} token={token} alt={fill(copy.image, { n: index + 1 })} className="size-28 rounded-lg bg-surface-2 object-cover" />
                        </li>)}
                      </ul>
                    </div>}
                    <div>
                      <p className="pb-1 text-[13px] font-semibold text-ink-2">{c.content}</p>
                      {row.targetAccountDeleted && <p className="text-[13px] text-ink-2">{c.accountDeleted}</p>}
                      {target ? <ModerationContent token={token} source="report" id={row.id} copy={copy} /> : <p className="text-[13px] text-ink-2">{c.contentOther}</p>}
                    </div>
                  </div>}
                </li>;
              })}
            </ul> : <ul className="divide-y divide-line">
              {appeals.items.map(row => <li key={row.id} data-appeal={row.id} data-status={row.status} className="py-3">
                <p className="flex flex-wrap items-baseline gap-x-2">
                  <span className="font-semibold">{c.target[row.targetType]}</span>
                  <span className={`text-[13px] font-semibold ${statusTone[row.status]}`}>{c.appealStatus[row.status]}</span>
                  {contentBadge(row.targetModerationStatus)}
                </p>
                <p className="text-[13px] text-ink-2 [overflow-wrap:anywhere]">
                  {fill(c.author, { name: isolate(row.authorUsername || row.authorUserId) })} · {fill(c.appealed, { time: time(row.createdAt) })} · {fill(c.targetId, { id: isolate(row.targetId) })}
                </p>
                <p className="pt-1 text-[13px] text-ink-2">{c.takedownReason}: {reasons[row.takedownReasonCode] ?? row.takedownReasonCode}</p>
                {row.takedownSupportNote && <p dir="auto" className="text-[13px] text-ink-2 [overflow-wrap:anywhere]">{c.takedownNote}: {row.takedownSupportNote}</p>}
                <p className="pt-1 text-[13px] font-semibold text-ink-2">{c.appealReason}</p>
                <p dir="auto" className="whitespace-pre-wrap break-words text-[15px]">{row.reason}</p>
                {row.targetAccountDeleted && <p className="text-[13px] text-ink-2">{c.accountDeleted}</p>}
                {row.reviewNote && <p dir="auto" className="text-[13px] text-ink-2 [overflow-wrap:anywhere]">{fill(c.reviewNote, { note: row.reviewNote })}</p>}
                <div className="flex flex-wrap gap-2 pt-2">
                  <button type="button" className={quiet} aria-expanded={openId === row.id} onClick={() => setOpenId(openId === row.id ? null : row.id)}>{openId === row.id ? c.hideDetails : c.showDetails}</button>
                  {row.status === 'PENDING' && <>
                    <button type="button" className={primary} disabled={busy} onClick={() => start({ kind: 'approveAppeal', id: row.id })}>{c.approveAppeal}</button>
                    <button type="button" className={quiet} disabled={busy} onClick={() => start({ kind: 'rejectAppeal', id: row.id })}>{c.rejectAppeal}</button>
                  </>}
                </div>
                {confirmForm(row.id)}
                {openId === row.id && <div data-appeal-detail className="mt-3">
                  <p className="pb-1 text-[13px] font-semibold text-ink-2">{c.appealedContent}</p>
                  <ModerationContent token={token} source="appeal" id={row.id} copy={copy} />
                </div>}
              </li>)}
            </ul>}
    {current.state === 'ready' && current.nextCursor && <button type="button" className={`${quiet} mt-3 w-full`} onClick={() => void load(current.nextCursor!)}>{copy.loadMore}</button>}
  </section>;
}
