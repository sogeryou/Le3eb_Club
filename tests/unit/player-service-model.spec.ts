import { describe, expect, it } from 'vitest';
import { PLAYER_APPLICATION_ERROR_CODES as E, type PlayerGamePolicy, type PlayerServiceItem } from '@shared/playerApplications';
import { AgencyApiError } from '../../client/services/agencyApi';
import { checkServiceForm, classifyServiceFailure, serviceFormFrom, servicePatch } from '../../client/original/player/playerServiceModel';

const policy = {
  policyVersion: 'p2', allowedUnits: ['hour', 'match'],
  priceRanges: [{ unit: 'hour', minCoins: 10, maxCoins: 100, enabled: true }, { unit: 'match', minCoins: 5, maxCoins: 50, enabled: false }],
} as unknown as PlayerGamePolicy;
const service = {
  serviceId: 's1', playerId: 'p', gameId: 'pubg', name: 'Ranked', description: 'Push to Ace', unit: 'hour', unitPrice: 40,
  listed: true, deletedAt: null, createdAt: 1, updatedAt: 1,
} as PlayerServiceItem;

describe('player service form', () => {
  it('requires every field and keeps the price inside the enabled range', () => {
    expect(checkServiceForm(serviceFormFrom(null), policy)?.field).toBe('name');
    const filled = { name: 'Duo', description: 'Two games', unit: 'hour' as const, price: '40' };
    expect(checkServiceForm(filled, policy)).toBeNull();
    expect(checkServiceForm({ ...filled, price: '5' }, policy)).toMatchObject({ field: 'price', values: { min: 10, max: 100 } });
    expect(checkServiceForm({ ...filled, unit: '' }, policy)?.field).toBe('unit');
  });

  it('sends only what changed, with the policy version', () => {
    expect(servicePatch(serviceFormFrom(service), service, policy)).toBeNull();
    expect(servicePatch({ ...serviceFormFrom(service), price: '55' }, service, policy)).toEqual({ unitPrice: 55, policyVersion: 'p2' });
    expect(servicePatch({ ...serviceFormFrom(service), name: ' Ranked duo ' }, service, policy)).toEqual({ name: 'Ranked duo', policyVersion: 'p2' });
  });

  it('names the server answers', () => {
    expect(classifyServiceFailure(new AgencyApiError(409, E.LAST_SERVICE_REQUIRED))).toEqual({ kind: 'message', message: 'player.service.lastRequired' });
    expect(classifyServiceFailure(new AgencyApiError(409, E.SERVICE_LIMIT_REACHED)).kind).toBe('reload');
    expect(classifyServiceFailure(new AgencyApiError(409, E.POLICY_VERSION_STALE))).toEqual({ kind: 'reload', message: 'player.error.stale' });
    expect(classifyServiceFailure(new AgencyApiError(404, E.SERVICE_NOT_FOUND))).toEqual({ kind: 'reload', message: 'player.service.gone' });
    expect(classifyServiceFailure(new AgencyApiError(422, E.VALIDATION_FAILED, 'unitPrice' as never)))
      .toEqual({ kind: 'field', field: 'price', message: 'player.service.priceRejected' });
    expect(classifyServiceFailure(new AgencyApiError(0, 'NETWORK')).message).toBe('player.error.network');
  });
});
