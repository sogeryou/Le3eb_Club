import { afterEach, describe, expect, it } from 'vitest';
import { AppStoreVerifier, PlayBillingVerifier } from '../../backend/payments/verifier.js';

const payload = { receipt: 'anything-at-all', productId: 'usd_1', transactionId: 'tx-unverified' };

describe('store payment verifiers', () => {
  afterEach(() => {
    delete process.env.APPSTORE_ISSUER_ID;
    delete process.env.GOOGLE_PLAY_PACKAGE;
  });

  it('never accepts an App Store receipt it has not actually verified', async () => {
    process.env.APPSTORE_ISSUER_ID = 'configured-issuer';
    expect((await new AppStoreVerifier().verify(payload)).valid).toBe(false);
  });

  it('never accepts a Play Billing receipt it has not actually verified', async () => {
    process.env.GOOGLE_PLAY_PACKAGE = 'club.le3eb.app';
    expect((await new PlayBillingVerifier().verify(payload)).valid).toBe(false);
  });
});
