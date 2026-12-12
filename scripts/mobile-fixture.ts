/** Disposable real backend for native acceptance. Seed data only, never touches backend/data. */
import { writeFileSync } from 'node:fs';
import { isolatedApp } from '../tests/helpers/isolatedApp.js';
const app = await isolatedApp({ client: true });
if (process.env.MOBILE_FIXTURE_INFO) writeFileSync(process.env.MOBILE_FIXTURE_INFO, JSON.stringify({ origin: app.origin, root: app.root }));
console.log('Disposable mobile API: ' + app.origin);
console.log('Fixture directory: ' + app.root);
const stop = async () => { await app.stop(); process.exit(0); };
process.on('SIGINT', () => { void stop(); });
process.on('SIGTERM', () => { void stop(); });
