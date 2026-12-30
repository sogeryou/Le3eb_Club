import { randomBytes } from 'node:crypto';

export const wise = { method: 'WISE', email: 'recipient@example.invalid', name: 'Mock Recipient' };
export const confirmedPayout = { account: wise, confirmed: true };
export const mockKey = (id: string) => ({ id, encryption: randomBytes(32).toString('hex'), fingerprint: randomBytes(32).toString('hex') });
export const payoutEnv = { PAYOUT_KEYRING: JSON.stringify([mockKey('fixture')]) };
