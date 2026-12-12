# Account deletion verification

Baseline: `5426193` (`origin/main` after merging PR #40, PR #45, and PR #47). All execution used disposable local accounts, sandbox payments, and isolated JSON copies; PG migration and strict import are verified in CI's isolated native PostgreSQL job. No production deletion, shared database write, deployment, main push or merge.

## Checks

| Command | Result |
| --- | --- |
| `pnpm validate` | Passed; configured money validation (`money-v1-9ae384162951baaf7341`) and 11 algorithm golden cases |
| `pnpm lint` | Passed; TypeScript clean, 0 errors (430 warnings within allowed ceiling 431) |
| `pnpm test:unit` | 40 files, 188 tests passed |
| `pnpm test:integration` | 24 non-PG files, 99 tests passed; PG mirror & migration verified in CI native PostgreSQL job (`pg-import.spec.ts` & `pg-ready.spec.ts`) |
| `pnpm test:e2e` | All 30 tests passed (including account deletion, regions/chargeback debt, Turkish i18n, and trilingual legal links) |
| `pnpm build` | Passed (`vite build` + `tsc -p tsconfig.server.json`) |

## Covered behavior

- **Frozen `moneyPolicy` rollback fix**: Live server integration test places a real order (attaching `Object.freeze(moneySnapshot())`) and immediately requests account deletion in the same run; server returns HTTP `409 DELETION_PENDING_ORDER` (no `TypeError` / `503`) with zero partial rollback across user, session, wallet, ledger, and order. Unit tests also confirm frozen policy preservation on persistence failures.
- **Restricted (`FROZEN` / `RISK_HOLD`) account deletion**: Verified password, email-code, and welcome-email/Google flows share one guarded issuance rule producing a `request-deletion` scoped token (never an ordinary session). Normal APIs reject the token (`401`). Request and cancellation preserve `accountStatus` and `banModules`. `ADMIN` cannot request deletion or obtain a deletion capability. Admin credit/resurrection endpoints (`wallet-adjust`, `voucher`, `coupon-grants`, `account-status`, `profile`) reject pending/deleted accounts (`409`).
- **Store refunds & chargeback debt coexistence**: `POST /api/admin/finance/store-refunds` (`FINANCE_RECON`) records a standalone `STORE_REFUND` ledger entry with `balanceEffect: 'NONE'` without changing available, purchased, gifted, or diamond balances (including during/after deletion and for frozen/risk accounts). Deduplicates `channel + eventId`, rejects cross-order reuse, links multiple deliveries for one order to one ledger row, sends ambiguous legacy `REFUNDED` orders to reconciliation, and rolls back atomically on persistence failure. `POST /api/recharge/chargeback` continues to support PR #47 purchased-bucket chargeback debt for active accounts, is blocked (`409 DELETION_FUNDS_FROZEN`) during account deletion, and cannot double-refund store-refunded orders.
- **Unwithdrawn diamond forfeiture & asset conflicts**: Preview returns canonical `revision`; stale revisions or execution-time asset drift open one deduplicated `ACCOUNT_DELETION_CONFLICT` review item (`GET /api/admin/account-deletion/conflicts`, `POST /api/admin/account-deletion/conflicts/:userId/retry`) and block direct `/api/admin/risk-events/:id/resolve` (`409`). Admin conflict queue UI is fully localized in Chinese with next-step reconciliation guidance and clickable entry actions (`核对用户资产`, `前往财务对账`, `重新核验`). Execution forfeits remaining purchased/gifted coins and unwithdrawn diamonds once (`ACCOUNT_FORFEIT`) while keeping historical ledger amounts intact.
- **Content redaction & three-language notices**: At execution, authored chat messages, community posts, comments, and reviews clear original bodies (`content: ''`, public image refs removed, local community media IDs queued in `communityMediaIds`) and display English, Arabic, and Turkish deletion notices in place alongside localized “Deleted account” labels and localized read-only chat hints (`Mesajlaşma kullanılamıyor.` in Turkish) while preserving peer messages and peer comments. Cancellation does not modify content.
- **`v12 → v13 → v14` migration & region mutual exclusion**: `jsonState.ts` runs `v12 → v13 → v14` sequentially (never skipping `v13` initialization). `prisma/schema.prisma`, `prisma/migrations/20261212053000_regions_and_account_deletion/migration.sql`, and `scripts/pg-import.ts` validate `v11`–`v14` strictly without stripping fields or mutating `schemaVersion`. Pending region changes block deletion (`409 DELETION_PENDING_REGION_CHANGE`); pending/completed deletion blocks region changes/placement (`409 REGION_DELETION_PENDING`) and filters deleted shells from region review queues.
- **Trilingual order debt guard & Turkish `jeton` unification**: Order confirmation dialog immediately shows the localized refund-debt notice and disables the order submission button (`Place order` / `Sipariş Ver` / `إرسال الطلب`) in all three locales when `purchasedCoins < 0`; all remaining Turkish `altın` coin labels in `RegionChangePanel.tsx` are unified to `jeton`.

## Real UI screenshots

All screenshots came from the real browser and isolated APIs, with a real sandbox wallet adjustment of 1,200 coins and 250 diamonds. No API mocking or HTML replacement was used. English, Arabic and Turkish layouts were inspected for clipping and RTL; there was no horizontal overflow at 390px.

| Screen | English | Arabic | Turkish |
| --- | --- | --- | --- |
| Settings entry | [View](screenshots/settings-en.png) | [عرض](screenshots/settings-ar.png) | [Gör](screenshots/settings-tr.png) |
| Explanation, balances, acknowledgements and email code | [View](screenshots/deletion-en.png) | [عرض](screenshots/deletion-ar.png) | [Gör](screenshots/deletion-tr.png) |
| Deleted sender body, peer message & localized peer label | [View](screenshots/chat-deleted-en.png) | [عرض](screenshots/chat-deleted-ar.png) | [Gör](screenshots/chat-deleted-tr.png) |
| Deleted post & comment notices with peer reply preserved | [View](screenshots/content-deleted-en.png) | [عرض](screenshots/content-deleted-ar.png) | [Gör](screenshots/content-deleted-tr.png) |

Additional real states: [request accepted](screenshots/requested-tr.png), [verified login restricted to cancellation](screenshots/cancellation-tr.png), [actionable admin conflict review queue](screenshots/admin-conflict-queue.png).

## Review and release gates

Funds, authentication, storage, and PG migration require owner `@sogeryou` CODEOWNERS review before merging. PR #40, PR #45, and PR #47 are already merged into `origin/main` and integrated here with combined `v12 → v13 → v14` migrations and mutual-exclusion verification. The [operations and retention inventory](../../account-deletion-operations.md) identifies remaining personal free text, historical audit metadata, S3 versions/CDN, snapshots, cache/archive material and existing PG copies; this PR does not claim complete erasure or an enforced external 30-day/one-year/five-year retention schedule.
