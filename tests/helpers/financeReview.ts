import { randomUUID } from 'node:crypto';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';

// Test setup uses two real authenticated requests. Never bypass review in the server.
export async function approveFixture(origin: string, id: string) {
  const login = await fetch(origin + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'second@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD }) });
  const reviewer = (await login.json()).token;
  const response = await fetch(origin + '/api/admin/finance/reviews/' + id + '/decision', {
    method: 'POST', headers: { Authorization: 'Bearer ' + reviewer, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'APPROVE', reason: 'Verified fixture' }),
  });
  const result = await response.clone().json();
  if (response.status !== 200 || result.status !== 'APPROVED' || result.decidedBy !== 'local_second') throw Error(JSON.stringify(result));
  return response;
}

export async function reviewedAdjust(origin: string, admin: string, id: string, data: object) {
  const response = await fetch(origin + '/api/admin/operations/users/' + id + '/wallet-adjust', {
    method: 'POST', headers: { Authorization: 'Bearer ' + admin, 'Content-Type': 'application/json', 'Idempotency-Key': randomUUID() },
    body: JSON.stringify(data),
  });
  const pending = await response.json();
  if (response.status !== 202 || pending.status !== 'PENDING') throw Error(JSON.stringify(pending));
  return approveFixture(origin, pending.id);
}
