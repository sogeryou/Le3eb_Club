import { describe, expect, it } from 'vitest';
import { localizeServiceUnit, perServiceUnit, servicePricePlaceholder, serviceQuantity, serviceUnitSuffix } from '../../client/i18n/serviceUnit';
import { toEPal } from '../../client/app/companionDiscovery';
import { resolveOrderContext } from '../../client/lib/resolveOrderContext';
import type { PublicCompanion } from '../../shared/contracts';

describe('service unit copy', () => {
  it('names the two units in English, Arabic and Turkish', () => {
    expect((['en', 'ar', 'tr'] as const).map(locale => localizeServiceUnit('hour', locale))).toEqual(['hour', 'ساعة', 'saat']);
    expect((['en', 'ar', 'tr'] as const).map(locale => localizeServiceUnit('match', locale))).toEqual(['match', 'مباراة', 'maç']);
  });

  it('has a short form beside a card price and a caption under it', () => {
    expect((['en', 'ar', 'tr'] as const).map(locale => serviceUnitSuffix('hour', locale))).toEqual(['/h', '/س', '/sa']);
    expect((['en', 'ar', 'tr'] as const).map(locale => serviceUnitSuffix('match', locale))).toEqual(['/match', '/مباراة', '/maç']);
    expect((['en', 'ar', 'tr'] as const).map(locale => perServiceUnit('hour', locale))).toEqual(['per hour', 'لكل ساعة', 'saat başına']);
    expect((['en', 'ar', 'tr'] as const).map(locale => perServiceUnit('match', locale))).toEqual(['per match', 'لكل مباراة', 'maç başına']);
  });

  it('reads a unit the server does not know as per hour, like the server does', () => {
    for (const unit of ['30 min', 'session', '次', '', undefined, null, 7, 'constructor', '__proto__']) {
      expect(localizeServiceUnit(unit, 'en'), String(unit)).toBe('hour');
      expect(serviceUnitSuffix(unit, 'tr'), String(unit)).toBe('/sa');
    }
    // Older spellings of the two units still read as what they meant.
    expect(localizeServiceUnit('Hour', 'en')).toBe('hour');
    expect(localizeServiceUnit('小时', 'ar')).toBe('ساعة');
    expect(localizeServiceUnit('局', 'en')).toBe('match');
    expect(localizeServiceUnit('Games', 'tr')).toBe('maç');
  });

  it('counts an order quantity in the unit it was ordered in', () => {
    expect([1, 2, 3, 11].map(n => serviceQuantity(n, 'hour', 'en'))).toEqual(['1 hour', '2 hours', '3 hours', '11 hours']);
    expect([1, 2, 3].map(n => serviceQuantity(n, 'match', 'en'))).toEqual(['1 match', '2 matches', '3 matches']);
    // Arabic has its own forms for one, two, a few (3–10) and many.
    expect([1, 2, 3, 10, 11, 100].map(n => serviceQuantity(n, 'match', 'ar')))
      .toEqual(['مباراة واحدة', 'مباراتان', '3 مباريات', '10 مباريات', '11 مباراة', '100 مباراة']);
    expect([1, 2, 5, 12].map(n => serviceQuantity(n, 'hour', 'ar'))).toEqual(['ساعة واحدة', 'ساعتان', '5 ساعات', '12 ساعة']);
    // A Turkish noun after a number stays singular.
    expect([1, 3].map(n => serviceQuantity(n, 'match', 'tr'))).toEqual(['1 maç', '3 maç']);
    expect([1, 3].map(n => serviceQuantity(n, 'hour', 'tr'))).toEqual(['1 saat', '3 saat']);
    expect(serviceQuantity(2, 'whatever', 'en')).toBe('2 hours');
  });

  it('words the price field for the selected unit', () => {
    expect(servicePricePlaceholder('hour', 'en')).toBe('Hourly price in coins');
    expect(servicePricePlaceholder('match', 'en')).toBe('Price per match in coins');
    for (const locale of ['ar', 'tr'] as const) {
      expect(servicePricePlaceholder('match', locale)).not.toBe(servicePricePlaceholder('hour', locale));
    }
  });
});

describe('a companion card carries the unit its price is charged per', () => {
  const companion = (fields: Partial<PublicCompanion>): PublicCompanion => ({
    id: 'cp', gameId: 'pubg', reviewCount: 0, gameName: 'PUBG Mobile', displayName: 'Nova', avatarUrl: null, intro: 'Hi',
    hourlyRate: 7, availability: 'ONLINE', rating: null, completedOrderCount: 0, ...fields,
  });

  it('keeps per match from the server', () => {
    const card = toEPal(companion({ serviceUnit: 'match', services: [{ id: 'cp', name: 'PUBG Mobile', unitPrice: 7, unit: 'match' }] }));
    expect(card.priceUnit).toBe('match');
    expect(card.services?.[0].variants[0]).toMatchObject({ price: 7, unit: 'match' });
  });

  it('reads a missing or unknown unit as per hour', () => {
    expect(toEPal(companion({})).priceUnit).toBe('hour');
    const card = toEPal(companion({ services: [{ id: 'cp', name: 'PUBG Mobile', unitPrice: 7, unit: 'session' }] }));
    expect(card.services?.[0].variants[0].unit).toBe('hour');
  });

  it('orders a card without listed services in the card unit', () => {
    expect(resolveOrderContext(toEPal(companion({ serviceUnit: 'match' })))?.variant).toMatchObject({ price: 7, unit: 'match' });
    expect(resolveOrderContext(toEPal(companion({})))?.variant.unit).toBe('hour');
  });
});
