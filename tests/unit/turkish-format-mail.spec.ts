import { afterEach, describe, expect, it, vi } from 'vitest';
import { displayLower, displayUpper, intlLocale, formatNumber, formatCurrency } from '../../client/i18n/format';
import { verificationEmail } from '../../backend/auth/emailCopy';
import { deliverEmailCode } from '../../backend/auth/emailCode';
import { EmailCodeSendBodySchema } from '../../shared/schemas';
import { eventLanguage, formatRelativeEventTime } from '../../client/lib/relativeEventTime';
import { relationshipCopy } from '../../client/lib/relationshipCopy';
import { sourceCopy } from '../../client/i18n/sourceCopy';
import { searchKey } from '../../client/original/CommunityGamePicker';
import { localizeServiceUnit } from '../../client/i18n/serviceUnit';

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
describe('Turkish display and verification mail', () => {
  it('handles dotted and dotless I without changing identity normalization', () => {
    expect(intlLocale('tr')).toBe('tr-TR');
    expect(displayLower('İSTANBUL IĞDIR', 'tr')).toBe('istanbul ığdır');
    expect(displayUpper('izmir ısparta', 'tr')).toBe('İZMİR ISPARTA');
    expect(searchKey('İSTANBUL IĞDIR', 'tr')).toBe('istanbul ıgdır');
    expect(searchKey('izmir', 'tr')).not.toBe(searchKey('IZMIR', 'tr'));
    expect(localizeServiceUnit('hour', 'tr')).toBe('saat');
    expect(localizeServiceUnit('match', 'tr')).toBe('maç');
    // A service is priced per hour or per match; any other stored unit reads as per hour, as on the server.
    expect(localizeServiceUnit('30 min', 'tr')).toBe('saat');
    expect(formatNumber(1234.5, 'tr')).toBe('1.234,5');
    expect(formatNumber(1200, 'tr', { notation: 'compact', maximumFractionDigits: 1 })).toMatch(/^1,2\sB$/);
    expect(formatCurrency(1234.5, 'USD', 'tr')).toContain('1.234,50');
    expect(new Intl.DateTimeFormat(intlLocale('tr'), { dateStyle: 'long', timeZone: 'UTC' }).format(new Date('2026-12-11'))).toBe('11 Aralık 2026');
  });
  it('formats relative event times and shared copy in Turkish', () => {
    const now = Date.UTC(2026, 11, 11, 12);
    expect(eventLanguage('tr')).toBe('tr');
    expect(eventLanguage('fr')).toBe('en');
    expect(formatRelativeEventTime(now, now, 'tr')).toBe('Şimdi');
    expect(formatRelativeEventTime(now - 2 * 3_600_000, now, 'tr')).toBe('2 saat önce');
    expect(formatRelativeEventTime(Date.UTC(2026, 10, 1), now, 'tr', 'UTC')).toBe('1 Kas');
    expect(relationshipCopy('tr').block).toBe('Engelle');
    expect(sourceCopy('tr', 'Order completed', 'اكتمل الطلب')).toBe('Sipariş tamamlandı');
    expect(sourceCopy('tr', 'This companion has no bookable services yet.')).toBe('Bu oyun arkadaşının henüz rezervasyona açık hizmeti yok.');
    expect(sourceCopy('ar', 'Order completed', 'اكتمل الطلب')).toBe('اكتمل الطلب');
    expect(sourceCopy('en', 'Order completed', 'اكتمل الطلب')).toBe('Order completed');
  });
  it('preserves a requested locale and falls back safely', () => {
    expect(EmailCodeSendBodySchema.parse({ email: 'fixture@example.test', locale: 'tr' }).locale).toBe('tr');
    const tr = verificationEmail({ code: '123456', expiresInSec: 120, locale: 'tr' });
    expect(tr.subject).toBe('Le3eb doğrulama kodunuz');
    expect(tr.text).toContain('Doğrulama kodunuz: 123456');
    expect(tr.text).toContain('2 dakika');
    expect(verificationEmail({ code: '123456', expiresInSec: 300, locale: 'unknown' }).subject).toBe('Le3eb verification code');
    expect(verificationEmail({ code: '123456', expiresInSec: 300 }).text).toContain('5 minutes');
    expect(verificationEmail({ code: '123456', expiresInSec: 300, locale: 'ar' }).subject).toContain('التحقق');
  });
  it('sends Turkish subject and body to a mocked provider only', async () => {
    vi.stubEnv('RESEND_API_KEY', 'fixture-key'); vi.stubEnv('AUTH_EMAIL_FROM', 'fixture@example.test');
    const request = vi.fn().mockResolvedValue({ ok: true }); vi.stubGlobal('fetch', request);
    await deliverEmailCode({ to: 'fixture@example.test', code: '123456', purpose: 'login', expiresInSec: 300, locale: 'tr' });
    const payload = JSON.parse(request.mock.calls[0][1].body);
    expect(payload.subject).toBe('Le3eb doğrulama kodunuz');
    expect(payload.text).toContain('5 dakika');
    expect(payload.to).toEqual(['fixture@example.test']);
  });
});
