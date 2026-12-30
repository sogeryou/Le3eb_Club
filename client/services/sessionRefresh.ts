import { apiUrl } from '@shared/apiClient';
import { BUSINESS_TOKEN_KEY } from '../router/routes';

/**
 * Keeps the web session alive past the access token's lifetime.
 *
 * The access token stays in localStorage as before. The refresh token is an httpOnly cookie that
 * scripts never see; this module only asks the server to rotate it. One refresh runs at a time, in
 * this tab (shared promise) and across tabs (Web Locks, or a short localStorage lease where locks
 * are missing), and a tab always checks whether another tab has already stored a newer access token
 * before it asks for one itself. Only an explicit 401 ends the session: a network error or a 5xx
 * leaves the stored token alone so the next attempt can succeed.
 *
 * Everything is tied to the account the tab is showing. localStorage and the cookie belong to the
 * whole browser, so another tab can sign out or sign in as someone else. A token for a different
 * account is never adopted and never used to resend a request: the tab is told the session was
 * replaced and reloads its identity instead.
 */
export type RefreshResult =
  | { status: 'refreshed'; token: string }
  /** The server refused the refresh, or the session was signed out in another tab. */
  | { status: 'invalid' }
  /** The server could not be reached or failed; nothing is known about the session. */
  | { status: 'unavailable' }
  /** The browser's session now belongs to another account. */
  | { status: 'replaced' };

export type SessionEvent =
  | { type: 'token'; token: string }
  | { type: 'ended' }
  | { type: 'replaced' };

const LOCK_NAME = 'le3eb-session-refresh';
const LEASE_KEY = 'le3eb_session_refresh_lease';
const LEASE_MS = 10_000;
const REFRESH_TIMEOUT_MS = 10_000;
/** How long a sign-in waits for a renewal that is under way before it goes ahead regardless. */
const SIGN_IN_WAIT_MS = 12_000;
/** A token another tab stored counts as fresh while it has more than this left. */
const FRESH_MS = 5_000;

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const nativeFetch = (...args: Parameters<typeof fetch>) => (nativeFetchRef ?? fetch)(...args);
let nativeFetchRef: typeof fetch | null = null;

export function tokenExpiry(token: string | null | undefined): number | null {
  if (!token) return null;
  try {
    const payload = token.split('.')[1]?.replace(/-/g, '+').replace(/_/g, '/');
    const expiresAt = JSON.parse(atob(payload ?? '')).exp * 1000;
    return Number.isFinite(expiresAt) ? expiresAt : null;
  } catch {
    return null;
  }
}

/** The account an access token was issued to. */
export function tokenSubject(token: string | null | undefined): string | null {
  if (!token) return null;
  try {
    const payload = token.split('.')[1]?.replace(/-/g, '+').replace(/_/g, '/');
    const subject = JSON.parse(atob(payload ?? '')).sub;
    return typeof subject === 'string' && subject ? subject : null;
  } catch {
    return null;
  }
}

const sameAccount = (a: string | null, b: string | null) => {
  const subject = tokenSubject(a);
  return subject !== null && subject === tokenSubject(b);
};

/** When to refresh ahead of expiry: a minute early, or at three quarters of a short lifetime. */
export function refreshDueAt(token: string, now = Date.now()): number | null {
  const expiresAt = tokenExpiry(token);
  if (expiresAt === null) return null;
  return expiresAt - Math.min(60_000, Math.max(1_000, (expiresAt - now) / 4));
}

const storedToken = () => {
  try { return localStorage.getItem(BUSINESS_TOKEN_KEY); } catch { return null; }
};

/** Another tab already refreshed for the same account: its stored token is newer and still good. */
function adoptable(stale: string | null): string | null {
  const stored = storedToken();
  if (!stored || stored === stale || (stale && !sameAccount(stored, stale))) return null;
  const expiresAt = tokenExpiry(stored);
  return expiresAt !== null && expiresAt - Date.now() > FRESH_MS ? stored : null;
}

/** What the browser-wide storage says about the session a stale token belonged to. */
function standing(stale: string | null): 'same' | 'ended' | 'replaced' {
  if (!stale) return 'same';
  const stored = storedToken();
  // A value that names no account is a broken state, not another account: there is no session.
  if (stored === null || !tokenSubject(stored) || !tokenSubject(stale)) return 'ended';
  return sameAccount(stored, stale) ? 'same' : 'replaced';
}

type Listener = (event: SessionEvent) => void;
const listeners = new Set<Listener>();
/** Tokens this tab has replaced, so a late request still holding one is retried with the new one. */
const replaced = new Set<string>();
/**
 * Counts every change of the tab's session: sign-in, sign-out, another account. A request that
 * started under one generation is never resent under another.
 */
let generation = 0;

const remember = (stale: string | null, token: string) => {
  if (!stale || stale === token) return;
  replaced.add(stale);
  if (replaced.size > 8) replaced.delete(replaced.values().next().value as string);
};
const emit = (event: SessionEvent) => { for (const listener of listeners) listener(event); };

function onStorage(event: StorageEvent) {
  if (event.key !== BUSINESS_TOKEN_KEY && event.key !== null) return;
  // A null key means the whole storage was cleared.
  const next = event.key === null ? null : event.newValue;
  if (event.key !== null && next === event.oldValue) return;
  if (!next || !tokenSubject(next)) {
    // Signed out in another tab (or storage was cleared, or holds something that is no token): this tab follows.
    generation += 1;
    replaced.clear();
    emit({ type: 'ended' });
  } else if (tokenSubject(event.oldValue) && !sameAccount(next, event.oldValue)) {
    generation += 1;
    replaced.clear();
    emit({ type: 'replaced' });
  } else {
    remember(event.oldValue, next);
    emit({ type: 'token', token: next });
  }
}

/**
 * Reports every change of the browser's session: a new access token for the same account
 * (obtained here or in another tab), a sign-out, or a different account taking over.
 */
export function onSessionEvent(listener: Listener) {
  if (!listeners.size) window.addEventListener('storage', onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) window.removeEventListener('storage', onStorage);
  };
}

async function requestRefresh(stale: string | null, locked: boolean, current: () => boolean): Promise<RefreshResult> {
  const adopted = adoptable(stale);
  if (adopted) return { status: 'refreshed', token: adopted };
  // Signed out or signed in as someone else while this refresh was waiting: the cookie is no
  // longer this tab's to spend.
  const before = standing(stale);
  if (before === 'ended') return { status: 'invalid' };
  if (before === 'replaced') return { status: 'replaced' };
  let response: Response;
  // A renewal that hangs is given up, so it cannot hold up the next one or a sign-in for long.
  const giveUp = new AbortController();
  const timer = setTimeout(() => giveUp.abort(), REFRESH_TIMEOUT_MS);
  try {
    response = await nativeFetch(apiUrl('/api/auth/refresh'), {
      method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: '{}', signal: giveUp.signal,
    });
  } catch {
    return { status: 'unavailable' };
  } finally {
    clearTimeout(timer);
  }
  if (response.status === 401) {
    // Without cross-tab locking two tabs can race for the single-use refresh token. The loser
    // waits for the winner's access token before it concludes the session is over. Under a Web
    // Lock there is no race: the refusal is final.
    for (let waited = 0; !locked && waited < 2_000; waited += 200) {
      const winner = adoptable(stale);
      if (winner) return { status: 'refreshed', token: winner };
      if (standing(stale) === 'replaced') return { status: 'replaced' };
      await sleep(200);
    }
    return { status: 'invalid' };
  }
  if (!response.ok) return { status: 'unavailable' };
  const token = (await response.json().catch(() => null) as { token?: unknown } | null)?.token;
  if (typeof token !== 'string' || !token) return { status: 'unavailable' };
  // The answer is for the session as it was when the request left. It is stored only if this tab
  // still shows that session and the browser still holds the account the request was made for, or
  // already the one the cookie answered for. If a third state appeared meanwhile, it is dropped.
  if (!current()) return { status: 'unavailable' };
  if (stale) {
    const now = standing(stale);
    if (now === 'ended') return { status: 'invalid' };
    if (now === 'replaced' && !sameAccount(storedToken(), token)) return { status: 'replaced' };
  }
  try { localStorage.setItem(BUSINESS_TOKEN_KEY, token); } catch { /* The token still works for this tab. */ }
  if (stale && !sameAccount(token, stale)) return { status: 'replaced' };
  return { status: 'refreshed', token };
}

/** For browsers without Web Locks: a lease in localStorage, held for one refresh at most. */
async function withLease<T>(stale: string | null, run: () => Promise<T>): Promise<T> {
  const id = Math.random().toString(36).slice(2);
  const read = () => {
    try { return JSON.parse(localStorage.getItem(LEASE_KEY) ?? 'null') as { id: string; until: number } | null; } catch { return null; }
  };
  for (let waited = 0; waited < LEASE_MS; waited += 150) {
    const lease = read();
    if (!lease || lease.until <= Date.now() || adoptable(stale)) break;
    await sleep(150);
  }
  try { localStorage.setItem(LEASE_KEY, JSON.stringify({ id, until: Date.now() + LEASE_MS })); } catch { /* Proceed unlocked. */ }
  // Two tabs can write the lease in the same instant; the later writer keeps it.
  await sleep(40);
  if (read()?.id !== id) {
    for (let waited = 0; waited < LEASE_MS; waited += 150) {
      const lease = read();
      if (!lease || lease.until <= Date.now() || adoptable(stale)) break;
      await sleep(150);
    }
  }
  try {
    return await run();
  } finally {
    try { if (read()?.id === id) localStorage.removeItem(LEASE_KEY); } catch { /* Lease expires by itself. */ }
  }
}

let inFlight: Promise<RefreshResult> | null = null;
let lastOutcome: RefreshResult['status'] | null = null;

/**
 * Refreshes the access token once, however many callers ask at the same time.
 * `stale` is the token the caller found expired or rejected. Listeners hear the outcome, except
 * when the server simply could not be reached.
 */
export function refreshSession(stale: string | null = storedToken()): Promise<RefreshResult> {
  if (inFlight) return inFlight;
  const startedIn = generation;
  const current = () => generation === startedIn;
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  inFlight = (locks?.request
    ? locks.request(LOCK_NAME, () => requestRefresh(stale, true, current)) as Promise<RefreshResult>
    : withLease(stale, () => requestRefresh(stale, false, current)))
    .catch((): RefreshResult => ({ status: 'unavailable' }))
    .then((result): RefreshResult => {
      // The tab signed in or out while the refresh was under way: its result is for a session
      // the tab no longer shows.
      if (generation !== startedIn) return { status: 'unavailable' };
      lastOutcome = result.status;
      if (result.status === 'refreshed') {
        remember(stale, result.token);
        emit({ type: 'token', token: result.token });
      } else if (result.status !== 'unavailable') {
        generation += 1;
        replaced.clear();
        emit({ type: result.status === 'replaced' ? 'replaced' : 'ended' });
      }
      return result;
    })
    .finally(() => { inFlight = null; });
  return inFlight;
}

/** Whether the most recent refresh attempt was refused outright (as opposed to failing in transit). */
export const sessionEnded = () => lastOutcome === 'invalid';
/** Whether the most recent refresh attempt found the browser signed in as another account. */
export const sessionReplaced = () => lastOutcome === 'replaced';

/**
 * Requests that can issue a session (sign-in, registration, password reset) take their turn with
 * renewals, in this tab and across tabs. Both kinds of answer write the session cookie, and the
 * browser keeps whichever arrives last: without the ordering, the answer to a renewal of an
 * earlier session could arrive after a new sign-in and replace its cookie.
 */
async function inTurn<T>(run: () => Promise<T>): Promise<T> {
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  if (!locks?.request) return run();
  const giveUp = new AbortController();
  const timer = setTimeout(() => giveUp.abort(), SIGN_IN_WAIT_MS);
  let started = false;
  try {
    return await locks.request(LOCK_NAME, { signal: giveUp.signal }, () => {
      started = true;
      clearTimeout(timer);
      return run();
    }) as T;
  } catch (error) {
    // Only giving up the wait falls back to going ahead; a failure of the request itself is passed on.
    if (started) throw error;
    return run();
  } finally {
    clearTimeout(timer);
  }
}

const bearer = (headers: Headers) => {
  const value = headers.get('Authorization') ?? '';
  return value.startsWith('Bearer ') ? value.slice(7) : '';
};

/**
 * 401 also answers a wrong password or a wrong code. Only the access-token check's own code means
 * the session was rejected and is worth a refresh.
 */
async function sessionRejected(response: Response) {
  try {
    const body = await response.clone().json() as { error?: { code?: unknown } } | null;
    return body?.error?.code === 'AUTH_UNAUTHORIZED';
  } catch {
    return false;
  }
}

const isApiRequest = (url: string) => {
  try {
    const target = new URL(url, window.location.href);
    return target.origin === new URL(apiUrl('/'), window.location.href).origin && target.pathname.startsWith('/api/');
  } catch {
    return false;
  }
};

/**
 * Wraps `fetch` so that every API call made with the session's access token gets one silent
 * refresh and one retry when the server rejects that token (401 AUTH_UNAUTHORIZED), and so that a call still holding a token this
 * tab has already replaced is sent with the current one. Calls that use other bearer values
 * (registration tickets, deletion tokens) and calls to other hosts pass through untouched.
 */
export function installSessionFetch() {
  if (nativeFetchRef) return;
  const original = window.fetch.bind(window);
  nativeFetchRef = original;
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    if (typeof input !== 'string' || !isApiRequest(input)) return original(input, init);
    const path = new URL(input, window.location.href).pathname;
    // Sign-in and sign-out set or clear the refresh cookie, also when the API is on another origin.
    const base: RequestInit = path.startsWith('/api/auth/') ? { credentials: 'include', ...init } : { ...init };
    const headers = new Headers(base.headers);
    let used = bearer(headers);
    const send = (token: string) => {
      const next = new Headers(headers);
      next.set('Authorization', 'Bearer ' + token);
      return original(input, { ...base, headers: next });
    };
    const current = storedToken();
    const isSession = Boolean(used) && (used === current || replaced.has(used));
    if (path === '/api/auth/refresh' || path === '/api/auth/logout') return original(input, base);
    if (!isSession) {
      const issuing = path.startsWith('/api/auth/') && (base.method ?? 'GET').toUpperCase() === 'POST';
      return issuing ? inTurn(() => original(input, base)) : original(input, base);
    }
    const startedIn = generation;
    const original401 = used;
    // A request still holding a token this tab replaced goes out with the current one, for the same account only.
    if (used !== current && current && sameAccount(current, used)) used = current;
    const response = await send(used);
    if (response.status !== 401 || !(await sessionRejected(response))) return response;
    if (generation !== startedIn) return response;
    const result = await refreshSession(used);
    // One resend at most, and only as the same account in the same session. The request is sent
    // again exactly as it was: same body, same idempotency key.
    const resend = result.status === 'refreshed' && generation === startedIn && sameAccount(result.token, original401);
    return resend ? send((result as { token: string }).token) : response;
  };
}

/**
 * For results fetched on behalf of the session that holds `used` (a profile, a token): the returned
 * check says whether the tab still shows that session and the browser still holds that account.
 * A result that fails the check is out of date and must not be shown or stored.
 */
export function sessionGuard(used: string | null) {
  const startedIn = generation;
  return () => generation === startedIn && sameAccount(storedToken(), used);
}

/** Starts a refresh from outside the fetch wrapper (the expiry timer). */
export const refreshSessionNow = (stale: string | null) => refreshSession(stale);

/** The tab signed in: requests from before are not resent under the new session. */
export function sessionStarted() {
  generation += 1;
  replaced.clear();
  lastOutcome = null;
}

/** The tab's session ended locally. The last refresh outcome stays readable for whoever is deciding why. */
export function sessionClosed() {
  generation += 1;
  replaced.clear();
}
