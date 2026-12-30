const base = process.env.SMOKE_BASE_URL || 'http://127.0.0.1:3000';

// /metrics needs the server's METRICS_TOKEN in production. Without it here, the check only
// confirms that the endpoint answers: 200 where it is open, 401 where it is closed.
const metricsToken = process.env.METRICS_TOKEN;

async function check(path, expectStatus = 200) {
  const isMetrics = path === '/metrics';
  const res = await fetch(`${base}${path}`, isMetrics && metricsToken ? { headers: { Authorization: `Bearer ${metricsToken}` } } : undefined);
  const accepted = isMetrics && !metricsToken ? [200, 401] : [expectStatus];
  if (!accepted.includes(res.status)) throw new Error(`${path} => ${res.status}`);
  return res;
}

const paths = ['/healthz', '/ready', '/metrics', '/api/companions/rankings?limit=3'];

let failed = 0;
for (const p of paths) {
  try {
    await check(p);
    console.log('ok', p);
  } catch (e) {
    failed++;
    console.error('fail', p, e.message);
  }
}

process.exit(failed ? 1 : 0);
