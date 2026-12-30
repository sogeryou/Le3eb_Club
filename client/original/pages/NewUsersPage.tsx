import React, { useEffect, useRef, useState } from 'react';
import { GREETING_TEXT_IDS, greetingText, type GreetingTextId, type NewUserList, type NewUserRow } from '@shared/greetings';
import { useApp } from '../../app/AppContext';
import { ResilientImage } from '../../components/ResilientImage';
import { BottomSheet, SheetAction } from '../../components/ui/BottomSheet';
import { fill, greetingCopy } from '../../lib/greetingCopy';
import { businessApi } from '../../services/businessApi';
import { FlatRows, SettingsSubPage, flatRowClass } from '../presentationPrimitives';

/** New users an approved companion can greet: a name, a picture and one fixed line each. */
export function NewUsersPage({ onBack }: { onBack: () => void }) {
  const { authToken, locale, notify } = useApp();
  const copy = greetingCopy(locale);
  const [list, setList] = useState<NewUserList | null>(null);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const [target, setTarget] = useState<NewUserRow | null>(null);
  const [textId, setTextId] = useState<GreetingTextId>(GREETING_TEXT_IDS[0]);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);

  useEffect(() => {
    if (!authToken) return;
    let active = true;
    setFailed(false);
    void businessApi.listNewUsers(authToken)
      .then(result => { if (active) setList(result); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [authToken, revision]);

  async function send() {
    if (!authToken || !target || lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      const result = await businessApi.sendGreeting(authToken, target.id, textId);
      setList(current => current && { ...current, remaining: result.remaining, users: current.users.filter(user => user.id !== target.id) });
      setTarget(null);
      notify(copy.sent);
    } catch (error) {
      const code = (error as Error).message;
      setTarget(null);
      notify(code === 'GREETING_DAILY_LIMIT' ? copy.limitReached
        : code === 'GREETING_USER_UNAVAILABLE' || code === 'GREETING_ALREADY_SENT' ? copy.unavailable : copy.failed);
      // The list no longer matches the server: read it again.
      if (code !== 'GREETING_SAVE_FAILED') setRevision(value => value + 1);
    } finally { lock.current = false; setBusy(false); }
  }

  const spent = list?.remaining === 0;
  return <SettingsSubPage flush title={copy.title} onBack={onBack}>
    <p className="px-4 pt-1 text-[13px] leading-relaxed text-ink-2">{copy.intro}</p>
    {list && <p role="status" className="px-4 pb-1.5 pt-3 text-[13px] font-semibold text-ink-2">
      {spent ? copy.limitReached : fill(copy.remaining, { left: list.remaining, limit: list.limit })}
    </p>}
    {failed && <p role="alert" className="px-4 py-8 text-sm">{copy.loadFailed}{' '}
      <button type="button" className="min-h-11 px-2 text-brand-ink underline" onClick={() => setRevision(value => value + 1)}>{copy.retry}</button>
    </p>}
    {!list && !failed && <p role="status" className="px-4 py-8 text-sm text-ink-2">{copy.loading}</p>}
    {list && !failed && (list.users.length === 0
      ? <p className="px-[30px] py-14 text-center text-base font-bold text-ink">{copy.none}</p>
      : <FlatRows>
        {list.users.map(user => <li key={user.id}>
          <div className={`${flatRowClass} min-h-16`}>
            <ResilientImage kind="avatar" src={user.avatarUrl} className="size-10 shrink-0 rounded-full object-cover" />
            <span className="laeeb-nickname min-w-0 flex-1 truncate text-[15px] font-semibold text-ink"><bdi>{user.name}</bdi></span>
            <button type="button" aria-haspopup="dialog" aria-label={fill(copy.greetName, { name: user.name })} disabled={spent || busy}
              onClick={() => { setTextId(GREETING_TEXT_IDS[0]); setTarget(user); }}
              className="min-h-11 shrink-0 rounded-[14px] bg-surface-2 px-4 text-sm font-bold text-ink disabled:opacity-40">{copy.greet}</button>
          </div>
        </li>)}
      </FlatRows>)}
    <BottomSheet open={!!target} onClose={() => { if (!busy) setTarget(null); }} initialFocus="sheet" dir={locale === 'ar' ? 'rtl' : 'ltr'}
      title={target ? fill(copy.greetName, { name: target.name }) : copy.choose}>
      {target && <form className="flex flex-col px-4" onSubmit={event => { event.preventDefault(); void send(); }}>
        <fieldset>
          <legend className="pb-1.5 text-[13px] font-semibold text-ink-2">{copy.choose}</legend>
          {GREETING_TEXT_IDS.map(id => <label key={id}
            className="flex min-h-[54px] cursor-pointer items-center gap-3 border-b border-line py-2.5 last:border-b-0">
            <input type="radio" name="greeting" value={id} checked={textId === id} disabled={busy} onChange={() => setTextId(id)} className="size-5 shrink-0 rounded-full accent-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-ink" />
            <span className="min-w-0 text-[15px] text-ink">{greetingText(locale, id)}</span>
          </label>)}
        </fieldset>
        <SheetAction type="submit" className="mt-3" disabled={busy}>{copy.send}</SheetAction>
      </form>}
    </BottomSheet>
  </SettingsSubPage>;
}
