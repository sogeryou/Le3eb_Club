# Region placement and transfer evidence

**Owner @sogeryou must review money, permissions and storage changes under CODEOWNERS before release. No deployment or merge is authorized by this evidence.**

These are actual browser pages against a disposable seeded JSON server. The test creates purchased coins 70, gifted coins 30 and diamonds 20 through the admin API; actual approval keeps purchased coins 70 and clears only gifts and waived diamonds. No region or asset API is mocked. All accounts use `.invalid` test addresses.

| Screen | Arabic | Turkish | English |
| --- | --- | --- | --- |
| Country registration | [ar](registration-ar.png) | [tr](registration-tr.png) | [en](registration-en.png) |
| Wallet buckets | [ar](wallet-ar.png) | [tr](wallet-tr.png) | [en](wallet-en.png) |
| Wallet in purchased debt | [ar](wallet-debt-ar.png) | [tr](wallet-debt-tr.png) | [en](wallet-debt-en.png) |
| Order blocked by debt | [ar](order-debt-blocked-ar.png) | [tr](order-debt-blocked-tr.png) | [en](order-debt-blocked-en.png) |
| User request and consent | [ar](request-ar.png) | [tr](request-tr.png) | [en](request-en.png) |
| Operations approval | [ar](approval-ar.png) | [tr](approval-tr.png) | [en](approval-en.png) |
| Operations purchased debt view (Chinese) | — | — | [admin-debt-zh](admin-debt-zh.png) |

## UI review acceptance path

Open the ordinary wallet in each locale: purchased coins show **70**, gifted coins show **30**, with a small note that gifted coins are spent first. Ordinary balances have no transfer-outcome wording. Then open Me → Settings → Community region: the current Arabic region and both target options use localized names; selecting the Turkish region still submits internal code `tr`. Keep the existing transfer consequences, asset snapshot and both consent checkboxes.

| Internal value (API only) | English display | Arabic display | Turkish display |
| --- | --- | --- | --- |
| `ar` | Arabic region | المنطقة العربية | Arapça bölgesi |
| `tr` | Turkish region | المنطقة التركية | Türkçe bölgesi |
| `en` | International region | المنطقة الدولية | Uluslararası bölge |

In Admin → Region review, check the localized source → target heading and filter options. The yellow text must address operators: approval preserves purchased coins, clears gifted coins, and cannot proceed with unfinished orders. The user-facing notice remains on the request page. Arabic must keep RTL. The nine wallet/request/approval screenshots above are refreshed for this review; the nationality registration flow is unchanged.

The operator notice and both diamond snapshot labels also state that unwithdrawn diamonds are cleared on approval only with the user's explicit waiver, with existing prerequisites still applying. Confirm this label in both the submitted snapshot and live assets in all three locales; the actual diamond balance and existing consent flow are unchanged. Registration keeps the single Country field (`Country` / `البلد` / `Ülke`) across all locales and uses server-side multi-signal scoring with default International (`en`) fallback + operations review when signals are missing or tied. Purchased-coin debt after chargeback displays `0` available coins with a prominent top refund-debt banner in the user wallet (`wallet-debt-{ar,tr,en}.png`), blocks all new spending including gifted coins with a localized explanation instead of raw error codes (`order-debt-blocked-{ar,tr,en}.png`), and is surfaced in Chinese in Admin → Users list & user detail modal ([admin-debt-zh.png](admin-debt-zh.png)); see [the decision & preflight log](registration-refund-preflight.md).

The exact UI assertions live in `tests/e2e/regions.spec.ts`, including fixed expected translations, separate 70/30 balances, 12px gifted-first note, absence of ordinary-wallet outcome labels and visible raw region codes, internal option values, operations-specific copy, consent, RTL and actual successful approval. Run the capture command below to regenerate the screenshots using disposable test data.

Claude / Antigravity reproduction from the PR checkout:

```sh
pnpm install --frozen-lockfile
pnpm exec prisma generate
pnpm validate
pnpm lint
pnpm test:unit --maxWorkers=2 --minWorkers=1
pnpm test:integration --maxWorkers=1 --minWorkers=1
pnpm test:e2e --workers=1
pnpm build
REGION_CAPTURE_EVIDENCE=1 pnpm exec playwright test tests/e2e/regions.spec.ts --workers=1
```

The browser test captures three locales, checks mobile overflow, submits a real request, makes the actual operations decision and checks final balances. PostgreSQL cases require dedicated clean test databases and run in CI's `postgres` job; v13 snapshots remain explicitly unsupported by the phase 1 v11/v12 mirror importer.

For API isolation, refund buckets, failed-disk rollback, placement and pagination, run `pnpm exec vitest run tests/integration/regions.spec.ts tests/integration/region-migration-cli.spec.ts --maxWorkers=1 --minWorkers=1`. The migration CLI rejects malformed structure before creating output, defaults to dry-run, only accepts explicitly confirmed disposable temporary copies and refuses rollback after any runtime state change. See [the operational contract](../../user-regions.md) for transaction limits, product ambiguity, App phase 2 and absent activity/payout backends.
