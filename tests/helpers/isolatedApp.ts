import { once } from 'node:events';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createServer } from 'node:net';
import { spawn, spawnSync } from 'node:child_process';

export async function isolatedApp(options: {
  seeded?: boolean;
  secondReviewer?: boolean;
  databaseUrl?: string;
  demoFlag?: 'unset' | 'false';
  restoreFrom?: string;
  objectStoreEndpoint?: string;
  env?: NodeJS.ProcessEnv;
  /** Serve the web client (Vite). Only browser tests need it; API-only servers start faster. */
  client?: boolean;
  /** Extra startup budget for browser evidence on a machine with concurrent workspaces. */
  startupTimeoutMs?: number;
} = {}) {
  if (options.restoreFrom && options.seeded !== false) {
    throw new Error('A restored fixture must start without seed data.');
  }
  const root = mkdtempSync(path.join(tmpdir(), 'le3eb-card7-'));
  const source = process.cwd();
  for (const name of ['backend', 'shared', 'client', 'admin', 'scripts']) {
    cpSync(path.join(source, name), path.join(root, name), {
      recursive: true,
      filter: value => !value.startsWith(path.join(source, 'backend', 'data')),
    });
  }
  for (const name of ['package.json', 'tsconfig.json', 'tsconfig.server.json', 'vite.config.ts']) {
    cpSync(path.join(source, name), path.join(root, name));
  }
  symlinkSync(path.join(source, 'node_modules'), path.join(root, 'node_modules'), 'dir');
  const env: NodeJS.ProcessEnv = { ...process.env, NODE_ENV: 'test', STORAGE_BACKEND: 'json', PAYMENT_PROVIDER: 'sandbox', SETTLEMENT_CRON_DISABLED: 'true', DISABLE_HMR: 'true',
    JWT_SECRET: 'local-card7-only-secret-for-disposable-tests-2026',
    // Per-app Vite cache inside the disposable copy; see cacheDir in vite.config.ts.
    VITE_CACHE_DIR: path.join(root, '.vite-cache'),
    SERVE_CLIENT: options.client ? 'true' : 'false',
    // Dev-server page loads fetch ~140 modules each; browser tests would hit the default 600/min limit.
    RATE_LIMIT_PER_MINUTE: '100000' };
  for (const key of ['DATABASE_URL', 'REDIS_URL', 'ADMIN_EMAIL', 'ADMIN_PASSWORD', 'S3_BUCKET', 'S3_ACCESS_KEY_ID',
    'S3_SECRET_ACCESS_KEY', 'MONEY_POLICY_JSON', 'ALLOW_DEMO_SEED', 'GOOGLE_AUTH_CLIENT_ID',
    'RESEND_API_KEY', 'AUTH_EMAIL_FROM', 'LOG_LEVEL', 'STORAGE_DATA_DIR', 'APPLE_AUTH_CLIENT_ID',
    'APPLE_AUTH_SERVICE_ID', 'APPLE_AUTH_REDIRECT_URI', 'GOOGLE_AUTH_CLIENT_SECRET', 'GOOGLE_AUTH_REDIRECT_URI',
    'S3_ENDPOINT', 'S3_REGION', 'S3_FORCE_PATH_STYLE', 'S3_PUBLIC_BASE_URL', 'S3_BUCKET_VISIBILITY',
    'STORAGE_BACKUP_ENABLED', 'STORAGE_BACKUP_PREFIX', 'CONTENT_WORDLIST_PATH']) delete env[key];
  for (const k of ['PAYOUT_KEYRING','PAYOUT_WISE_ENABLED','PAYOUT_USDT_ENABLED','PAYOUT_USDT_NETWORKS']) delete env[k];
  Object.assign(env, options.env);
  if (options.objectStoreEndpoint) {
    Object.assign(env, {
      S3_ENDPOINT: options.objectStoreEndpoint,
      S3_BUCKET: 'readiness-fixture',
      S3_ACCESS_KEY_ID: 'fixture-key',
      S3_SECRET_ACCESS_KEY: 'fixture-secret',
      S3_FORCE_PATH_STYLE: 'true',
    });
  }
  if (options.restoreFrom) {
    const data = path.join(root, 'backend/data');
    mkdirSync(data, { recursive: true });
    cpSync(options.restoreFrom, path.join(data, 'storage.json'), { errorOnExist: true, force: false });
  }
  if (options.demoFlag !== 'unset') env.ALLOW_DEMO_SEED = 'false';
  if (options.databaseUrl) env.DATABASE_URL = options.databaseUrl;
  if (options.seeded !== false) {
    const result = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/seed-local.ts', '--confirm-local'], {
      cwd: root, env: { ...env, LE3EB_LOCAL_SEED: '1' }, encoding: 'utf8', timeout: 20_000,
    });
    if (result.status !== 0) throw new Error('Local seed failed: ' + result.stderr);
    if (options.secondReviewer) {
      const file = path.join(root, 'backend/data/storage.json');
      const seed = JSON.parse(readFileSync(file, 'utf8'));
      const admin = seed.users.find((u: { id: string }) => u.id === 'local_admin');
      seed.users.push({ ...admin, id: 'local_second', username: 'Second reviewer', email: 'second@local.le3eb.invalid',
        adminRoleTemplate: 'FINANCE_ADMIN', permissions: ['FINANCE_RECON','RECHARGE_MANUAL'] });
      writeFileSync(file, JSON.stringify(seed));
    }
  }
  if (process.env.CARD7_MUTATE_CHARGE === '1') {
    const target = path.join(root, 'backend/domain/orderFunding.ts');
    const original = readFileSync(target, 'utf8');
    const needle = '-order.totalPrice, { type: \'ORDER_HOLD\', amount: -order.totalPrice }';
    if (!original.includes(needle)) throw new Error('Mutation anchor changed');
    // Intentional fault in this disposable copy only, never in the checkout.
    writeFileSync(target, original.replace(needle, '-(order.totalPrice + 1), { type: \'ORDER_HOLD\', amount: -order.totalPrice }'));
  }
  // Keep test listeners below both ephemeral client-port ranges (Linux 32768+,
  // macOS 49152+). Health probes and other sockets can otherwise claim the port
  // between the probe releasing it and Express binding it.
  const pickPort = () => new Promise<number>(resolve => {
    const probe = createServer();
    probe.on('error', () => resolve(0));
    probe.listen(20000 + Math.floor(Math.random() * 12000), '0.0.0.0', () => {
      const address = probe.address();
      const result = typeof address === 'object' && address ? address.port : 0;
      probe.close(() => resolve(result));
    });
  });
  let port = 0;
  let origin = '';
  const assignPort = async () => {
    for (let tries = 0; tries < 20 && !port; tries++) port = await pickPort();
    if (!port) throw new Error('No free test port found');
    env.PORT = String(port);
    origin = `http://127.0.0.1:${port}`;
  };
  await assignPort();
  let log = '';
  let child: ReturnType<typeof spawn>;
  const isRunning = () => child.exitCode === null && child.signalCode === null;
  // Starts the server process on the fixed port and waits for /healthz.
  const launch = async () => {
    // Own process group, so stop() also ends helpers the server starts (Vite's esbuild).
    child = spawn(process.execPath, ['--import', 'tsx', 'backend/server.ts'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
    child.stdout!.on('data', chunk => { log = (log + chunk).slice(-20_000); });
    child.stderr!.on('data', chunk => { log = (log + chunk).slice(-20_000); });
    for (let tries = 0; tries < Math.ceil((options.startupTimeoutMs ?? 15000) / 100); tries++) {
      if (!isRunning()) return false;
      try { if ((await fetch(origin + '/healthz')).ok) return true; } catch { /* start pending */ }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    return false;
  };
  const signalGroup = (signal: NodeJS.Signals) => {
    try { process.kill(-child.pid!, signal); } catch { /* group already gone */ }
  };
  const kill = async () => {
    if (isRunning()) {
      const exited = once(child, 'exit', { signal: AbortSignal.timeout(3000) });
      signalGroup('SIGTERM');
      try {
        await exited;
      } catch (error) {
        if (!(error instanceof Error) || error.name !== 'AbortError') throw error;
        if (isRunning()) {
          const killed = once(child, 'exit', { signal: AbortSignal.timeout(3000) });
          signalGroup('SIGKILL');
          await killed;
        }
      }
    }
    // Helpers can outlive the server and keep writing into its temp directory.
    signalGroup('SIGKILL');
  };
  const stop = async () => {
    await kill();
    // A temp directory that cannot be removed must not fail the test; the OS cleans /tmp.
    for (let attempt = 0; ; attempt++) {
      try {
        rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
        return;
      } catch (error) {
        if (attempt >= 4) {
          console.warn(`[isolatedApp] could not remove ${root}: ${String(error)}`);
          return;
        }
        await new Promise(resolve => setTimeout(resolve, 500));
      }
    }
  };
  /** Restarts the server process on the same port, keeping its data directory; extraEnv changes its environment. */
  const restart = async (extraEnv: NodeJS.ProcessEnv = {}, beforeStart?: () => void | Promise<void>) => {
    await kill();
    // Fixture changes must happen while the disposable writer is stopped.
    if (beforeStart) await beforeStart();
    Object.assign(env, extraEnv);
    if (!(await launch())) throw new Error('Disposable app did not restart: ' + log);
  };
  let ready = await launch();
  // A port taken between probe and bind is a test-harness race, not an app failure: retry elsewhere.
  for (let attempt = 0; !ready && attempt < 3 && log.includes('EADDRINUSE'); attempt++) {
    await kill();
    log += '\n[retrying on a new port]\n';
    port = 0;
    await assignPort();
    ready = await launch();
  }
  if (!ready) {
    // Report the startup failure even if cleanup fails too.
    await stop().catch(error => { log += '\n[cleanup failed] ' + String(error); });
    throw new Error('Disposable app did not start: ' + log);
  }
  return {
    async crash() {
      const exited = once(child, 'exit', { signal: AbortSignal.timeout(5000) });
      signalGroup('SIGKILL');
      const [, signal] = await exited;
      if (signal !== 'SIGKILL') throw Error('Expected abrupt process termination');
    },
    origin, root, stop, restart, log: () => log,
    state: () => JSON.parse(readFileSync(path.join(root, 'backend/data/storage.json'), 'utf8')),
    hasState: () => existsSync(path.join(root, 'backend/data/storage.json')),
  };
}
