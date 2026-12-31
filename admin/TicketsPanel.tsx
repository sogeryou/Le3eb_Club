import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { TICKET_BODY_MAX, type SupportTicketView, type TicketAttachmentView, type TicketStatus } from '@shared/tickets';
import { PrivateImage } from '../client/components/PrivateImage';
import { useI18n } from '../client/i18n/I18nProvider';
import { formatOrderTime } from '../client/lib/orderTime';
import { formatTicketSubject } from '../client/original/ticketCopy';
import { useAdminLocale } from './adminLocale';
import { adminTicketCopy } from './sharedCopy';
import { adminApi } from './services/adminApi';
import { fill, isDenied, supportCopy, type SupportCopy } from './supportCopy';

const STATUSES: readonly TicketStatus[] = ['OPEN', 'ASSIGNED', 'RESOLVED'];
const REPLY_MAX = TICKET_BODY_MAX;
const field = 'block w-full rounded-xl bg-surface-1 px-3 py-2.5 text-[15px] text-ink outline-none placeholder:text-ink-3 focus-visible:outline-2 focus-visible:outline-brand-ink';
const pick = 'min-h-11 min-w-40 rounded-xl bg-surface-1 px-3 text-[15px] text-ink outline-none focus-visible:outline-2 focus-visible:outline-brand-ink';
const primary = 'min-h-11 rounded-xl bg-brand px-4 text-sm font-bold text-white disabled:opacity-40';
const quiet = 'min-h-11 rounded-xl bg-surface-2 px-4 text-sm font-bold text-ink disabled:opacity-40';
const tone: Record<TicketStatus, string> = { OPEN: 'text-warn', ASSIGNED: 'text-brand-ink', RESOLVED: 'text-ok' };
/** App time, kept left to right inside a right-to-left sentence. */
const time = (value: number) => '\u2066' + formatOrderTime(value) + '\u2069';

/** Ticket images are private: each is read with the admin's token, never shown by a public link. */
function Attachments({ items, token, copy }: { items: TicketAttachmentView[]; token: string; copy: SupportCopy }) {
  if (!items.length) return null;
  return <ul className="flex flex-wrap gap-2 pt-2">
    {items.map((item, index) => <li key={item.id}>
      <PrivateImage kind="cover" src={item.url} token={token} alt={fill(copy.image, { n: index + 1 })} className="size-28 rounded-lg bg-surface-2 object-cover" />
    </li>)}
  </ul>;
}

/**
 * Support tickets for any admin: a list by status, the full thread with its images, assign to
 * yourself, reply, and resolve. Resolving cannot be undone, so it asks first.
 */
/** Who filed the ticket: nickname and ID, or the ID alone when the account has no nickname to show. */
const ticketUser = (c: { user: string; userNamed: string }, row: { userId: string; username?: string | null }) =>
  row.username ? fill(c.userNamed, { name: '\u2068' + row.username + '\u2069', id: '\u2068' + row.userId + '\u2069' })
    : fill(c.user, { id: '\u2068' + row.userId + '\u2069' });

export function TicketsPanel({ token, adminId, regionFilter }: { token: string; adminId?: string; regionFilter?: string }) {
  const { locale } = useAdminLocale();
  const copy = supportCopy[locale];
  const c = copy.tickets;
  // Subjects are category codes; show the same names the user picked from.
  const subject = (value: string) => formatTicketSubject(value, adminTicketCopy(locale));
  const [status, setStatus] = useState<TicketStatus | ''>('');
  const [rows, setRows] = useState<SupportTicketView[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'failed' | 'forbidden'>('loading');
  const [openId, setOpenId] = useState<string | null>(null);
  const [reply, setReply] = useState('');
  const [resolving, setResolving] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);

  const load = useCallback(async () => {
    setState(previous => previous === 'ready' ? previous : 'loading');
    try {
      setRows(await adminApi.listTickets(token, status || undefined));
      setState('ready');
    } catch (error) {
      setState(isDenied(error) ? 'forbidden' : 'failed');
    }
  }, [token, status, regionFilter]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [load]);

  const open = rows.find(row => row.id === openId) ?? null;
  const choose = (id: string) => { setOpenId(id); setReply(''); setResolving(false); setNote(''); setNotice(null); };

  const act = async (done: string, run: () => Promise<SupportTicketView>) => {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const next = await run();
      setRows(previous => previous.map(row => row.id === next.id ? next : row));
      setReply('');
      setResolving(false);
      setNote('');
      setNotice({ tone: 'ok', text: done });
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      setNotice({ tone: 'bad', text: code === 'TICKET_ALREADY_RESOLVED' ? c.alreadyResolved
        : code === 'TICKET_NOT_FOUND' ? c.notFound : isDenied(error) ? copy.forbidden : copy.failed });
    } finally {
      setBusy(false);
      await load();
    }
  };
  const sendReply = (event: FormEvent) => {
    event.preventDefault();
    if (open && reply.trim()) void act(c.sent, () => adminApi.replyTicket(token, open.id, reply.trim()));
  };

  return <section aria-label={c.title} data-admin-tickets className="text-ink">
    <h2 className="pb-3 text-lg font-bold">{c.title}</h2>
    <div className="flex flex-wrap items-center gap-2 pb-3">
      <select aria-label={copy.statusFilter} value={status} onChange={event => setStatus(event.target.value as TicketStatus | '')} className={pick}>
        <option value="">{copy.all}</option>
        {STATUSES.map(key => <option key={key} value={key}>{c.status[key]}</option>)}
      </select>
      <button type="button" className={quiet} onClick={() => void load()}>{copy.refresh}</button>
    </div>
    <p role="status" className={`min-h-5 pb-2 text-sm ${notice?.tone === 'bad' ? 'text-bad' : 'text-ok'}`}>{notice?.text}</p>
    {state === 'forbidden' ? <p role="alert" className="py-10 text-center text-ink-2">{copy.forbidden}</p>
      : state === 'failed' ? <div className="py-10 text-center">
        <p role="alert" className="pb-3 text-ink-2">{copy.loadFailed}</p>
        <button type="button" className={quiet} onClick={() => void load()}>{copy.retry}</button>
      </div>
        : state === 'loading' ? <p className="py-10 text-center text-ink-2">{copy.loading}</p>
          : <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
            <div>
              {!rows.length && <p className="py-10 text-center font-bold">{c.empty}</p>}
              <ul className="divide-y divide-line">
                {rows.map(row => <li key={row.id}>
                  <button type="button" data-ticket={row.id} data-status={row.status} aria-current={row.id === openId} onClick={() => choose(row.id)}
                    className={`block w-full rounded-xl px-2 py-3 text-start hover:bg-surface-1 ${row.id === openId ? 'bg-surface-1' : ''}`}>
                    <span className="flex items-baseline gap-2">
                      <bdi dir="auto" className="min-w-0 flex-1 truncate font-semibold">{subject(row.subject)}</bdi>
                      <span className={`shrink-0 text-[13px] font-semibold ${tone[row.status]}`}>{c.status[row.status]}</span>
                    </span>
                    <span className="block truncate text-[13px] text-ink-2">
                      {ticketUser(c, row)} · {fill(c.updated, { time: time(row.updatedAt) })}
                    </span>
                  </button>
                </li>)}
              </ul>
            </div>
            <div data-ticket-detail>
              {!open && <p className="py-10 text-center text-ink-2">{c.select}</p>}
              {open && <div className="space-y-3">
                <div>
                  <h3 dir="auto" className="break-words text-base font-bold">{subject(open.subject)}</h3>
                  <p className="text-[13px] text-ink-2">
                    {ticketUser(c, open)} · {fill(c.created, { time: time(open.createdAt) })}
                    {open.resolvedAt ? <> · {fill(c.resolvedAt, { time: time(open.resolvedAt) })}</> : null}
                  </p>
                  <p className="text-[13px] text-ink-2">
                    <span className={`font-semibold ${tone[open.status]}`}>{c.status[open.status]}</span> · {open.assignee ? fill(c.assignee, { id: '\u2068' + open.assignee + '\u2069' }) : c.unassigned}
                  </p>
                </div>
                <div className="rounded-xl bg-surface-1 p-3">
                  <p className="pb-1 text-[13px] font-semibold text-ink-2">{c.fromUser}</p>
                  <p dir="auto" className="whitespace-pre-wrap break-words text-[15px]">{open.body}</p>
                  <Attachments items={open.attachments} token={token} copy={copy} />
                </div>
                {!open.responses.length && <p className="text-[13px] text-ink-2">{c.noReplies}</p>}
                <ol className="space-y-2" data-ticket-thread>
                  {open.responses.map(response => <li key={response.id} className={`rounded-xl p-3 ${response.authorRole === 'ADMIN' ? 'ms-6 bg-surface-2' : 'me-6 bg-surface-1'}`}>
                    <p className="pb-1 text-[13px] font-semibold text-ink-2">{response.authorRole === 'ADMIN' ? c.fromStaff : c.fromUser} · {time(response.createdAt)}</p>
                    {response.body && <p dir="auto" className="whitespace-pre-wrap break-words text-[15px]">{response.body}</p>}
                    <Attachments items={response.attachments} token={token} copy={copy} />
                  </li>)}
                </ol>
                {open.status !== 'RESOLVED' && <>
                  <form onSubmit={sendReply} className="space-y-2">
                    <label className="block">
                      <span className="block pb-1 text-[13px] font-semibold text-ink-2">{c.reply}</span>
                      <textarea rows={3} dir="auto" maxLength={REPLY_MAX} value={reply} disabled={busy} onChange={event => setReply(event.target.value)} className={field} />
                    </label>
                    <p className="text-[13px] text-ink-2">{c.replyHint}</p>
                    <div className="flex flex-wrap gap-2">
                      <button type="submit" className={primary} disabled={busy || !reply.trim()}>{busy ? copy.working : c.send}</button>
                      {open.assignee !== adminId && <button type="button" className={quiet} disabled={busy}
                        onClick={() => void act(c.assigned, () => adminApi.assignTicket(token, open.id))}>{c.assignMe}</button>}
                      <button type="button" className={quiet} disabled={busy} aria-expanded={resolving} onClick={() => setResolving(value => !value)}>{c.resolve}</button>
                    </div>
                  </form>
                  {resolving && <form data-ticket-resolve className="space-y-2 border-s-2 border-warn ps-3"
                    onSubmit={event => { event.preventDefault(); void act(c.resolved, () => adminApi.resolveTicket(token, open.id, note.trim() || undefined)); }}>
                    <p className="text-sm font-bold">{c.resolveTitle}</p>
                    <p className="text-sm text-ink-2">{c.resolveBody}</p>
                    <label className="block">
                      <span className="block pb-1 text-[13px] font-semibold text-ink-2">{c.resolveNote}</span>
                      <textarea rows={2} dir="auto" maxLength={REPLY_MAX} value={note} disabled={busy} onChange={event => setNote(event.target.value)} className={field} />
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <button type="submit" className={primary} disabled={busy}>{busy ? copy.working : copy.confirm}</button>
                      <button type="button" className={quiet} disabled={busy} onClick={() => setResolving(false)}>{copy.cancel}</button>
                    </div>
                  </form>}
                </>}
              </div>}
            </div>
          </div>}
  </section>;
}
