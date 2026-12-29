import { describe, expect, it, vi } from 'vitest';
import { applyFormFrom, applyInput, applyProblem } from '../../mobile/src/lib/player';
import { signedUpload, uploadTarget } from '../../mobile/src/lib/uploads';
import { MobileApiError } from '../../mobile/src/lib/client';
import type { PlayerGamePolicy } from '../../shared/playerApplications';

const policy = {
  gameId: 'pubg', gameName: 'PUBG', region: 'MENA', policyVersion: 'v3', enabled: true, screenshotRequired: true, voiceGreetingRequired: false,
  fields: [{ field: 'rank', visible: true, required: true, options: ['Ace'] }, { field: 'server', visible: false, required: true }],
  allowedUnits: ['hour'], priceRanges: [{ unit: 'hour', minCoins: 5, maxCoins: 50, enabled: true }], maxServicesPerGame: 1, usedServiceCount: 0, remainingServiceSlots: 1,
} as unknown as PlayerGamePolicy;
const filled = () => ({ ...applyFormFrom(policy), details: { ...applyFormFrom(policy).details, rank: 'Ace', introduction: 'Ten letters at least' }, screenshotKeys: ['s1'], coverImageKey: 'c1', coverIntro: 'Hi',
  service: { name: 'Push', description: 'Ranked', unit: 'hour' as const, price: '9' }, rulesAccepted: true });

describe('companion application form', () => {
  it('reports the first problem in form order and ignores hidden fields', () => {
    expect(applyProblem(applyFormFrom(policy), policy, 'ADD_GAME')).toMatchObject({ field: 'rank', key: 'player.error.required' });
    expect(applyProblem({ ...filled(), screenshotKeys: [] }, policy, 'ADD_GAME')).toMatchObject({ field: 'screenshots' });
    expect(applyProblem({ ...filled(), coverImageKey: null }, policy, 'ADD_GAME')).toMatchObject({ field: 'cover' });
    expect(applyProblem({ ...filled(), service: { ...filled().service, price: '90' } }, policy, 'ADD_GAME')).toMatchObject({ field: 'service', key: 'player.error.price', vars: { min: 5, max: 50 } });
    expect(applyProblem({ ...filled(), rulesAccepted: false }, policy, 'ADD_GAME')).toMatchObject({ field: 'rules' });
    expect(applyProblem(filled(), policy, 'ADD_GAME')).toBeNull();
  });
  it('does not check or send prices for a profile update', () => {
    const form = { ...filled(), service: { name: '', description: '', unit: 'hour' as const, price: '' } };
    expect(applyProblem(form, policy, 'EDIT_GAME_PROFILE')).toBeNull();
    expect(applyInput(form, { type: 'EDIT_GAME_PROFILE', gameId: 'pubg', policyVersion: 'v3' })).not.toHaveProperty('services');
  });
  it('names the restored draft and trims the answers', () => {
    const body = applyInput({ ...filled(), coverIntro: ' Hi ' }, { type: 'ADD_GAME', gameId: 'pubg', policyVersion: 'v3', draft: { draftId: 'd1', version: 4 } });
    expect(body).toMatchObject({ draftId: 'd1', draftVersion: 4, policyVersion: 'v3', rulesAccepted: true, presentation: { coverImageKey: 'c1', coverIntro: 'Hi' },
      gameDetails: { rank: 'Ace', screenshotKeys: ['s1'] }, services: [{ name: 'Push', unit: 'hour', unitPrice: 9 }] });
    expect(body.gameDetails.server).toBeUndefined();
  });
  it('restores a draft, falling back to an allowed unit', () => {
    const form = applyFormFrom(policy, { gameDetails: { rank: 'Ace', screenshotKeys: ['a'] }, presentation: { coverImageKey: 'c', coverIntro: 'x' }, services: [{ name: 'n', unit: 'game', unitPrice: 7 }] });
    expect(form).toMatchObject({ screenshotKeys: ['a'], coverImageKey: 'c', service: { name: 'n', unit: 'hour', price: '7' }, rulesAccepted: false });
  });
});

describe('signed upload', () => {
  const auth = { Authorization: 'Bearer t' };
  it('sends the session only to this server and accepts storage hosts over https only', () => {
    expect(uploadTarget('http://h', { url: '/api/uploads/dev-put?key=a' }, auth)).toEqual({ url: 'http://h/api/uploads/dev-put?key=a', headers: auth });
    expect(uploadTarget('http://h', { url: 'https://s3/x', headers: { 'If-None-Match': '*' } }, auth)).toEqual({ url: 'https://s3/x', headers: { 'If-None-Match': '*' } });
    expect(uploadTarget('http://h', { url: 'http://s3/x' }, auth)).toBeNull();
  });
  it('uploads the bytes and returns the key', async () => {
    const request = vi.fn().mockResolvedValue({ url: 'https://s3/x', key: 'k1', maxBytes: 10 });
    const fetcher = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    const client = { request, origin: 'http://h', authHeaders: () => auth };
    await expect(signedUpload(client, 'player_cover', { type: 'image/png', data: new Blob(['abc']), size: 3 }, fetcher)).resolves.toBe('k1');
    expect(request).toHaveBeenCalledWith('/api/uploads/signed', { method: 'POST', body: { purpose: 'player_cover', mime: 'image/png' } });
    expect(fetcher.mock.calls[0][1].headers).toEqual({ 'Content-Type': 'image/png' });
    await expect(signedUpload(client, 'player_cover', { type: 'image/png', data: new Blob(['abc']), size: 30 }, fetcher)).rejects.toBeInstanceOf(MobileApiError);
    await expect(signedUpload(client, 'player_cover', { type: 'image/gif', data: new Blob(['abc']), size: 3 }, fetcher)).rejects.toMatchObject({ code: 'UPLOAD_INVALID' });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});

describe('support copy and reports', () => {
  it('builds the report reason the web sends and maps failures to sentences', async () => {
    const { reportReason, reportProblemKey, ticketProblem, supportCopy } = await import('../../mobile/src/lib/support');
    expect(reportReason('Harassment/Abuse', '  rude in chat ')).toBe('Harassment/Abuse: rude in chat');
    expect(reportReason('Other', ' ')).toBe('Other');
    expect(reportReason('Other', 'x'.repeat(2000))).toHaveLength(1000);
    expect(reportProblemKey(new MobileApiError('REPORT_TARGET_UNAVAILABLE', 404))).toBe('mobile.reportUnavailable');
    const copy = supportCopy('en');
    expect(ticketProblem(new MobileApiError('TICKET_ALREADY_RESOLVED', 409), copy)).toBe(copy.alreadyResolvedError);
    expect(ticketProblem(new MobileApiError('UPLOAD_INVALID', 422), copy)).toBe(copy.invalidFileError);
    expect(ticketProblem(new Error('x'), copy)).toBe(copy.genericError);
    expect(supportCopy('ar').pageTitle).not.toBe(copy.pageTitle);
  });
});
