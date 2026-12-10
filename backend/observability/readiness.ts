import type { RequestHandler } from 'express';

type Probe = () => Promise<boolean>;
const PROBE_TIMEOUT_MS = 3000;

async function check(probe: Probe): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const deadline = new Promise<false>(resolve => {
      timer = setTimeout(() => resolve(false), PROBE_TIMEOUT_MS);
      timer.unref();
    });
    return await Promise.race([probe(), deadline]);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export function createReadinessHandler({
  isShuttingDown, checkCache, checkObjectStore, checkPostgres,
}: {
  isShuttingDown: () => boolean;
  checkCache: Probe;
  checkObjectStore?: Probe;
  checkPostgres?: Probe;
}): RequestHandler {
  return async (_req, res) => {
    if (isShuttingDown()) {
      res.status(503).json({ ok: false, shuttingDown: true });
      return;
    }
    const [redis, s3, pg] = await Promise.all([
      check(checkCache),
      checkObjectStore ? check(checkObjectStore) : null,
      checkPostgres ? check(checkPostgres) : false,
    ]);
    const ok = redis && s3 !== false && (!checkPostgres || pg) && !isShuttingDown();
    res.status(ok ? 200 : 503).json({ ok, redis, s3, pg, storage: 'json' });
  };
}
