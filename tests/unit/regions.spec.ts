import { describe, expect, it } from 'vitest';
import { classifyRegion, defaultRegionPolicy, observeRegion } from '../../backend/domain/regions.js';

describe('server region placement', () => {
  it('locks diaspora nationality despite every Turkish residence proxy', () => {
    const decision = classifyRegion({ nationality: 'SY', systemLanguage: 'tr', phoneCountry: 'TR', storeCountry: 'TR', simCountry: 'TR', ipCountry: 'TR', ipVerified: true });
    expect(decision.region).toBe('ar');
    expect(decision.reason).toBe('explicit-nationality');
  });
  it('maps all Arabic League countries, Turkey and the remaining countries', () => {
    for (const nationality of 'AE BH KW OM QA SA DZ EG IQ JO LB LY MA MR PS SD SO SY TN YE DJ KM'.split(' ')) expect(classifyRegion({ nationality }).region).toBe('ar');
    expect(classifyRegion({ nationality: 'TR' }).region).toBe('tr');
    expect(classifyRegion({ nationality: 'DE', systemLanguage: 'ar' }).region).toBe('en');
  });
  it('uses origin evidence first and records language/phone conflict', () => {
    expect(classifyRegion({ systemLanguage: 'ar', phoneCountry: 'TR', ipCountry: 'TR', ipVerified: true })).toMatchObject({ region: null, conflict: true });
    expect(classifyRegion({ systemLanguage: 'en', phoneCountry: 'TR' }).region).toBe('tr');
    expect(classifyRegion({ ipCountry: 'TR' }).region).toBeNull();
    expect(classifyRegion({ ipCountry: 'TR', ipVerified: true, ipAnonymized: true }).region).toBeNull();
  });
  it('requires configured Northern Cyprus evidence and supports configurable weights', () => {
    expect(classifyRegion({ nationality: 'CY' }).region).toBe('en');
    expect(classifyRegion({ nationality: 'CY', originTerritory: 'north-cyprus' }, { ...defaultRegionPolicy, territories: { 'north-cyprus': 'tr' } }).region).toBe('tr');
    expect(classifyRegion({ systemLanguage: 'ar', phoneCountry: 'TR' }, { ...defaultRegionPolicy, weights: { ...defaultRegionPolicy.weights, phone: 26 } }).region).toBe('tr');
  });
});

describe('persistent review streak', () => {
  const day = 86400000;
  it('requires thirty continuous days with both verified IP and language and ignores unordered observations', () => {
    let streak = observeRegion(undefined, 'ar', { ipCountry: 'TR', ipVerified: true, systemLanguage: 'tr' }, day);
    for (let d = 2; d <= 31; d++) streak = observeRegion(streak, 'ar', { ipCountry: 'TR', ipVerified: true, systemLanguage: 'tr' }, d * day);
    expect(streak.reviewRequired).toBe(true);
    expect(observeRegion(streak, 'ar', {}, day)).toEqual(streak);
  });
  it('resets on missing signals and gaps; retains an operations review once queued', () => {
    const start = observeRegion(undefined, 'ar', { ipCountry: 'TR', ipVerified: true, systemLanguage: 'tr' }, day);
    expect(observeRegion(start, 'ar', {}, 2 * day).candidate).toBeNull();
    expect(observeRegion(start, 'ar', { ipCountry: 'TR', ipVerified: true, systemLanguage: 'tr' }, 4 * day).since).toBe(4 * day);
  });
});
