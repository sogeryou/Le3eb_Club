import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';
import bs58check from 'bs58check';
import { z } from 'zod';
import type { WithdrawalRequest } from './types.js';

export function tronAddress(value: string) {
  if (!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(value)) return false;
  const bytes = bs58check.decodeUnsafe(value);
  return bytes?.length === 21 && bytes[0] === 0x41;
}
export const accountSchema = z.discriminatedUnion('method', [
  z.object({ method: z.literal('WISE'), email: z.string().trim().max(254).email(),
    name: z.string().trim().min(1).max(128).regex(/^[^\p{Cc}\p{Cf}]+$/u) }).strict(),
  z.object({ method: z.literal('USDT'), network: z.literal('TRC20'), address: z.string().refine(tronAddress) }).strict(),
]);
export type PayoutAccount = z.infer<typeof accountSchema>;
export function payoutOptions() {
  const networks = (process.env.PAYOUT_USDT_NETWORKS ?? 'TRC20').split(',').map(n => n.trim());
  return { wise: (process.env.PAYOUT_WISE_ENABLED ?? 'true') === 'true',
    usdtNetworks: (process.env.PAYOUT_USDT_ENABLED ?? 'true') === 'true' && networks.includes('TRC20') ? ['TRC20'] : [] };
}
export function enabled(account: PayoutAccount) {
  const options = payoutOptions();
  return account.method === 'WISE' ? options.wise : options.usdtNetworks.includes(account.network);
}

const key = z.string().regex(/^[0-9a-f]{64}$/i);
const ring = z.array(z.object({ id: z.string().regex(/^[a-zA-Z0-9_-]{1,32}$/), encryption: key, fingerprint: key }).strict()).min(1);
function keys() {
  try {
    const list = ring.parse(JSON.parse(process.env.PAYOUT_KEYRING ?? '[]'));
    if (new Set(list.map(k => k.id)).size !== list.length ||
        list.some(k => k.encryption.toLowerCase() === k.fingerprint.toLowerCase())) throw Error();
    return list;
  } catch { throw Error('PAYOUT_KEYS_UNAVAILABLE'); }
}
export function seal(value: string, context: string) {
  const current = keys()[0];
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', Buffer.from(current.encryption, 'hex'), iv);
  cipher.setAAD(Buffer.from(JSON.stringify([current.id, context])));
  const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return [current.id, iv.toString('base64url'), ciphertext.toString('base64url'), cipher.getAuthTag().toString('base64url')].join('.');
}
export function unseal(envelope: string, context: string) {
  try {
    const [id, nonce, data, tag, extra] = envelope.split('.');
    const selected = keys().find(k => k.id === id);
    if (!selected || extra !== undefined) throw Error();
    const decipher = createDecipheriv('aes-256-gcm', Buffer.from(selected.encryption, 'hex'), Buffer.from(nonce, 'base64url'), { authTagLength: 16 });
    decipher.setAAD(Buffer.from(JSON.stringify([id, context])));
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString();
  } catch { throw Error('PAYOUT_DATA_UNAVAILABLE'); }
}
export const binding = (row: Pick<WithdrawalRequest, 'id' | 'userId'>) => JSON.stringify(['withdrawal', row.userId, row.id]);
export function snapshot(row: WithdrawalRequest) {
  if (!row.accountSnapshot) return undefined;
  try { return accountSchema.parse(JSON.parse(unseal(row.accountSnapshot, binding(row)))); }
  catch { return undefined; }
}
export const canonicalRef = (ref: string) => /^[0-9a-f]{64}$/i.test(ref.trim()) ? ref.trim().toLowerCase() : ref.trim();
export function fingerprints(ref: string) {
  return keys().map(k => k.id + ':' + createHmac('sha256', Buffer.from(k.fingerprint, 'hex'))
    .update('withdrawal-ref-v1\0').update(canonicalRef(ref)).digest('hex'));
}
export function referenceOf(row: WithdrawalRequest) {
  return row.sealedReference ? unseal(row.sealedReference, 'ref:' + binding(row)) : row.orderRef;
}
export function masked(row: WithdrawalRequest) {
  const { accountSnapshot, sealedReference, orderRef, orderRefFingerprint, ...safe } = row;
  const account = snapshot(row);
  return { ...safe, accountRequired: !accountSnapshot, accountUnavailable: !!accountSnapshot && !account,
    payoutMethod: account?.method, network: account?.method === 'USDT' ? account.network : undefined,
    accountMask: account?.method === 'WISE' ? account.email[0] + '***@***' :
      account ? '***' + account.address.slice(-4) : undefined,
    orderRef: sealedReference || orderRef || orderRefFingerprint ? '***' : undefined };
}
