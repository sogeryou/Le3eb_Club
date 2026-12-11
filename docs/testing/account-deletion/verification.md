# Account deletion verification

Baseline: `b95468d` (`origin/main` at dispatch). All execution used disposable local accounts, sandbox payments, isolated JSON copies and a new local PostgreSQL cluster. No production deletion, shared database write, deployment, main push or merge.

## Checks

| Command | Result |
| --- | --- |
| `pnpm validate` | Passed; configured money validation (`money-v1-9ae384162951baaf7341`) and 11 algorithm golden cases |
| `pnpm lint` | Passed; TypeScript clean, 432 existing warnings at the unchanged allowed ceiling |
| `pnpm test:unit` | 28 files, 115 tests passed |
| `pnpm test:integration --maxWorkers=1 --minWorkers=1 --testTimeout=30000` | 20 non-PG files, 79 tests passed; PG gate verified in CI native PostgreSQL job |
| `pnpm test:e2e --workers=1` | All 20 tests passed, including 3 deletion journeys (settings/cancellation, chat redaction & peer labels, community/review redaction & admin conflict queue) |
| `pnpm build` | Passed; existing large-chunk advisory remains |

## Covered behavior

- **Frozen `moneyPolicy` rollback fix**: Live server integration test places a real order (attaching `Object.freeze(moneySnapshot())`) and immediately requests account deletion in the same run; server returns HTTP `409 DELETION_PENDING_ORDER` (no `TypeError` / `503`) with zero partial rollback across user, session, wallet, ledger, and order. Unit tests also confirm frozen policy preservation on persistence failures.
- **Restricted (`FROZEN` / `RISK_HOLD`) account deletion**: Verified password, email-code, and welcome-email/Google flows share one guarded issuance rule producing a `request-deletion` scoped token (never an ordinary session). Normal APIs reject the token (`401`). Request and cancellation preserve `accountStatus` and `banModules`. `ADMIN` cannot request deletion or obtain a deletion capability. Admin credit/resurrection endpoints (`wallet-adjust`, `voucher`, `coupon-grants`, `account-status`, `profile`) reject pending/deleted accounts (`409`).
- **Already executed store refunds**: `POST /api/admin/finance/store-refunds` (`FINANCE_RECON`) records a standalone `STORE_REFUND` ledger entry with `balanceEffect: 'NONE'` without changing available, purchased, gifted, or diamond balances (including during/after deletion and for frozen/risk accounts). Deduplicates `channel + eventId`, rejects cross-order reuse, links multiple deliveries for one order to one ledger row, sends ambiguous legacy `REFUNDED` orders to reconciliation, and rolls back atomically on persistence failure. Legacy `POST /api/recharge/chargeback` returns `410`.
- **Unwithdrawn diamond forfeiture & asset conflicts**: Preview returns canonical `revision`; stale revisions or execution-time asset drift open one deduplicated `ACCOUNT_DELETION_CONFLICT` review item (`GET /api/admin/account-deletion/conflicts`, `POST /api/admin/account-deletion/conflicts/:userId/retry`) and block direct `/api/admin/risk-events/:id/resolve` (`409`). Execution forfeits remaining purchased/gifted coins and unwithdrawn diamonds once (`ACCOUNT_FORFEIT`) while keeping historical ledger amounts intact.
- **Content redaction & three-language notices**: At execution, authored chat messages, community posts, comments, and reviews clear original bodies (`content: ''`, public image refs removed, local community media IDs queued in `communityMediaIds`) and display English, Arabic, and Turkish deletion notices in place alongside localized “Deleted account” labels while preserving peer messages and peer comments. Cancellation does not modify content.
- **Pre-#47 fail-closed gates**: `backend/state/jsonState.ts` refuses to silently upgrade existing pre-v14 (`v1`–`v13`) files without leaving them modified. `scripts/pg-import.ts` and `prisma/schema.prisma` remain pinned to v11/v12 and explicitly reject v13/v14 snapshots and unknown deletion/bucket fields until PR #47 merges.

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

Funds, authentication and storage require owner `@sogeryou` CODEOWNERS review. Merge/deployment is blocked on the wallet/region branch migration (v13) first, a rebase/regeneration and combined reconciliation tests afterward. Deletion reserves v14. This branch did not stack on or edit the wallet workspace. Policy pages remain PR #40 scope. The [operations and retention inventory](../../account-deletion-operations.md) identifies remaining personal free text, historical audit metadata, S3 versions/CDN, snapshots, cache/archive material and existing PG copies; this PR does not claim complete erasure or an enforced external 30-day/one-year/five-year retention schedule.
