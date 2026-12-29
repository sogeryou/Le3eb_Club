import type { AuthSession, AuthUser } from '../../../shared/contracts';

export interface CredentialStore { get(): Promise<string | null>; set(value: string): Promise<void>; remove(): Promise<void> }
type Pair = { token: string; refreshToken: string };
/** `upload` sends raw bytes (an order's completion screenshot) instead of a JSON body. */
/** `form` sends multipart fields and files (an order dispute); the platform sets its own boundary. */
/** `headers` adds request headers such as the Idempotency-Key of a diamond request. */
type RequestOptions = { method?: string; body?: unknown; signal?: AbortSignal; upload?: { data: Blob | ArrayBuffer; type: string }; form?: FormData; headers?: Record<string, string> };
export class MobileApiError extends Error {
  constructor(readonly code: string, readonly status = 0) { super(code); }
}
/** 401 answers about what the user typed (a wrong password or email code), not about the session: no refresh, no sign-out. */
const answersTheForm = new Set(['AUTH_CURRENT_PASSWORD_INVALID', 'AUTH_EMAIL_CODE_INVALID', 'AUTH_PROOF_EXPIRED']);
function pair(value: unknown): Pair | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Partial<Pair>;
  return typeof v.token === 'string' && v.token && typeof v.refreshToken === 'string' && v.refreshToken ? { token: v.token, refreshToken: v.refreshToken } : null;
}
export class MobileClient {
  private credentials: Pair | null = null;
  private version = 0;
  private refreshing: { version: number; promise: Promise<void> } | null = null;
  private hydrating: Promise<void> | null = null;
  private writes = Promise.resolve();
  private listeners = new Set<() => void>();
  user: AuthUser | null = null;
  constructor(readonly origin: string, private storage: CredentialStore, private fetcher: typeof fetch = fetch) {}
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  private emit() { this.listeners.forEach(listener => listener()); }
  private persist(value: Pair | null) {
    const write = this.writes.catch(() => undefined).then(() => value ? this.storage.set(JSON.stringify(value)) : this.storage.remove());
    this.writes = write;
    return write;
  }
  hydrate() {
    if (this.hydrating) return this.hydrating;
    this.hydrating = this.restoreSession().finally(() => { this.hydrating = null; });
    return this.hydrating;
  }
  private async restoreSession() {
    const version = this.version;
    if (!this.credentials) {
      await this.writes;
      const raw = await this.storage.get();
      if (version !== this.version) return;
      try { this.credentials = raw ? pair(JSON.parse(raw)) : null; } catch { this.credentials = null; }
      if (!this.credentials) { if (raw) await this.persist(null); return; }
    }
    const user = await this.request<AuthUser>('/api/auth/session');
    if (version === this.version) { this.user = user; this.emit(); }
  }
  async accept(session: AuthSession) {
    const next = pair(session);
    if (!next) throw new MobileApiError('AUTH_INVALID_SESSION');
    this.version++;
    const version = this.version;
    this.credentials = next;
    try { await this.persist(next); } catch (error) {
      if (version === this.version) { this.credentials = null; this.user = null; this.emit(); }
      throw error;
    }
    if (version !== this.version) return;
    this.user = session.user;
    this.emit();
  }
  /** Shows a saved profile change (nickname, photo) without a new sign-in. */
  patchUser(changes: Partial<Pick<AuthUser, 'username' | 'avatarUrl' | 'hasPassword'>>) {
    if (!this.user) return;
    this.user = { ...this.user, ...changes };
    this.emit();
  }
  private async clear() {
    this.version++;
    this.credentials = null;
    this.user = null;
    this.emit();
    await this.persist(null);
  }
  async logout() {
    const previous = this.credentials;
    await this.clear();
    if (previous) await this.raw('/api/auth/logout', { method: 'POST', body: { refreshToken: previous.refreshToken } }, previous.token).catch(() => undefined);
  }
  /** Authorization header for an image the server only serves to the signed-in user (order proof). */
  authHeaders(): Record<string, string> { return this.credentials ? { Authorization: 'Bearer ' + this.credentials.token } : {}; }
  private async raw<T>(path: string, options: RequestOptions, token?: string): Promise<T> {
    if (!path.startsWith('/api/') || path.startsWith('//')) throw new MobileApiError('API_INVALID_PATH');
    if ((options.upload || options.form) && options.body !== undefined) throw new MobileApiError('API_UPLOAD_INVALID');
    let response: Response;
    try {
      response = await this.fetcher(this.origin + path, { method: options.method ?? 'GET',
        headers: { ...options.headers, Accept: 'application/json', ...(options.upload ? { 'Content-Type': options.upload.type } : options.form || options.body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(token ? { Authorization: 'Bearer ' + token } : {}) },
        body: options.upload ? options.upload.data : options.form ?? (options.body === undefined ? undefined : JSON.stringify(options.body)),
        signal: options.signal ?? AbortSignal.timeout(options.upload || options.form ? 60000 : 15000) });
    } catch { throw new MobileApiError('API_NETWORK'); }
    let data: unknown;
    try { if (!response.headers.get('content-type')?.includes('application/json')) throw new Error(); data = await response.json(); }
    catch { throw new MobileApiError('API_INVALID_RESPONSE', response.status); }
    if (!response.ok) {
      const error = data as { error?: string | { code?: string }; errorCode?: string };
      throw new MobileApiError(typeof error.error === 'object' ? error.error?.code ?? 'API_ERROR' : error.errorCode ?? error.error ?? 'API_ERROR', response.status);
    }
    return data as T;
  }
  private refresh() {
    const previous = this.credentials;
    const version = this.version;
    if (this.refreshing?.version === version) return this.refreshing.promise;
    if (!previous) return Promise.reject(new MobileApiError('AUTH_SESSION_EXPIRED', 401));
    const promise = (async () => {
      try {
        const result = pair(await this.raw('/api/auth/refresh', { method: 'POST', body: { refreshToken: previous.refreshToken } }));
        if (version !== this.version) throw new MobileApiError('AUTH_SESSION_EXPIRED', 401);
        if (!result) throw new MobileApiError('AUTH_INVALID_SESSION', 401);
        this.credentials = result;
        await this.persist(result);
      } catch (error) {
        if (version === this.version && error instanceof MobileApiError && [401, 403].includes(error.status)) await this.clear();
        throw error;
      }
    })().finally(() => { if (this.refreshing?.promise === promise) this.refreshing = null; });
    this.refreshing = { version, promise };
    return promise;
  }
  async request<T>(path: string, options: RequestOptions & { public?: boolean; proof?: string } = {}): Promise<T> {
    const token = options.proof ?? (options.public ? undefined : this.credentials?.token);
    const version = this.version;
    try { return await this.raw<T>(path, options, token); }
    catch (error) {
      if (options.public || !(error instanceof MobileApiError) || error.status !== 401 || answersTheForm.has(error.code) || !token || version !== this.version) throw error;
      if (token === this.credentials?.token) await this.refresh();
      if (version !== this.version || !this.credentials) throw new MobileApiError('AUTH_SESSION_EXPIRED', 401);
      try { return await this.raw<T>(path, options, this.credentials.token); }
      catch (retryError) { if (version === this.version && retryError instanceof MobileApiError && retryError.status === 401) await this.clear(); throw retryError; }
    }
  }
}
