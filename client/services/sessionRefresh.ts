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
 */
export type RefreshResult =
  | { status: 'refreshed'; token: string }
  | { status: 'invalid' }
  | { status: 'unavailable' };

const LOCK_NAME = 'le3eb-session-refresh';
const LEASE_KEY = 'le3eb_session_refresh_lease';
const LEASE_MS = 10_000;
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

/** When to refresh ahead of expiry: a minute early, or at three quarters of a short lifetime. */
export function refreshDueAt(token: string, now = Date.now()): number | null {
  const expiresAt = tokenExpiry(token);
  if (expiresAt === null) return null;
  return expiresAt - Math.min(60_000, Math.max(1_000, (expiresAt - now) / 4));
}

const storedToken = () => {
  try { return localStorage.getItem(BUSINESS_TOKEN_KEY); } catch { return null; }
};

/** Another tab already refreshed: the stored token differs from the stale one and is still good. */
function adoptable(stale: string | null): string | null {
  const stored = storedToken();
  if (!stored || stored === stale) return null;
  const expiresAt = tokenExpiry(stored);
  return expiresAt !== null && expiresAt - Date.now() > FRESH_MS ? stored : null;
}

type Listener = (token: string) => void;
const listeners = new Set<Listener>();
/** Tokens this tab has replaced, so a late request still holding one is retried with the new one. */
const replaced = new Set<string>();

function announce(token: string, stale: string | null) {
  if (stale && stale !== token) {
    replaced.add(stale);
    if (replaced.size > 8) replaced.delete(replaced.values().next().value as string);
  }
  for (const listener of listeners) listener(token);
}

/** Called with every new access token, whether this tab or another one obtained it. */
export function onSessionToken(listener: Listener) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === BUSINESS_TOKEN_KEY && event.newValue && event.newValue !== event.oldValue) {
      if (event.oldValue) replaced.add(event.oldValue);
      listener(event.newValue);
    }
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

async function requestRefresh(stale: string | null): Promise<RefreshResult> {
  const adopted = adoptable(stale);
  if (adopted) return { status: 'refreshed', token: adopted };
  // Signed out (here or in another tab) while this refresh was waiting: do not sign back in.
  if (stale && storedToken() === null) return { status: 'invalid' };
  let response: Response;
  try {
    response = await nativeFetch(apiUrl('/api/auth/refresh'), {
      method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: '{}',
    });
  } catch {
    return { status: 'unavailable' };
  }
  if (response.status === 401) {
    // Without cross-tab locking two tabs can race for the single-use refresh token. The loser
    // waits for the winner's access token before it concludes the session is over.
    for (let waited = 0; waited < 2_000; waited += 200) {
      const winner = adoptable(stale);
      if (winner) return { status: 'refreshed', token: winner };
      await sleep(200);
    }
    return { status: 'invalid' };
  }
  if (!response.ok) return { status: 'unavailable' };
  const token = (await response.json().catch(() => null) as { token?: unknown } | null)?.token;
  if (typeof token !== 'string' || !token) return { status: 'unavailable' };
  if (stale && storedToken() === null) return { status: 'invalid' };
  try { localStorage.setItem(BUSINESS_TOKEN_KEY, token); } catch { /* The token still works for this tab. */ }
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

/**
 * Refreshes the access token once, however many callers ask at the same time.
 * `stale` is the token the caller found expired or rejected.
 */
export function refreshSession(stale: string | null = storedToken()): Promise<RefreshResult> {
  if (inFlight) return inFlight;
  const run = () => requestRefresh(stale);
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  inFlight = (locks?.request ? locks.request(LOCK_NAME, run) as Promise<RefreshResult> : withLease(stale, run))
    .catch((): RefreshResult => ({ status: 'unavailable' }))
    .then(result => {
      if (result.status === 'refreshed') announce(result.token, stale);
      return result;
    })
    .finally(() => { inFlight = null; });
  return inFlight;
}

let lastOutcome: RefreshResult['status'] | null = null;
/** Whether the most recent refresh attempt was refused outright (as opposed to failing in transit). */
export const sessionEnded = () => lastOutcome === 'invalid';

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
    if (!isSession || path === '/api/auth/refresh' || path === '/api/auth/logout') return original(input, base);
    if (replaced.has(used) && current) used = current;
    const response = await send(used);
    if (response.status !== 401 || !(await sessionRejected(response))) return response;
    const result = await refreshSession(used);
    lastOutcome = result.status;
    return result.status === 'refreshed' ? send(result.token) : response;
  };
}

/** Records the outcome of a refresh started outside the fetch wrapper (the expiry timer). */
export async function refreshSessionNow(stale: string | null): Promise<RefreshResult> {
  const result = await refreshSession(stale);
  lastOutcome = result.status;
  return result;
}

/** A new sign-in starts with a clean slate. */
export function sessionStarted() {
  lastOutcome = null;
}
