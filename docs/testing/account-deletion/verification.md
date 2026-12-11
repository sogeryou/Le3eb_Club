# Account deletion verification

Baseline: `b95468d` (`origin/main` at dispatch). All execution used disposable local accounts, sandbox payments, isolated JSON copies and a new local PostgreSQL cluster. No production deletion, shared database write, deployment, main push or merge.

## Checks

| Command | Result |
| --- | --- |
| `pnpm validate` | Passed; configured money validation and 11 algorithm golden cases |
| `pnpm lint` | Passed; TypeScript clean, 432 existing warnings at the unchanged allowed ceiling |
| `pnpm test:unit` | 27 files, 104 tests passed |
| `pnpm test:integration --maxWorkers=1 --minWorkers=1 --testTimeout=30000` | 75 non-PG tests passed; PG tests verified separately below |
| `pnpm test:e2e --workers=1` | All 19 tests passed, including both new deletion journeys |
| `pnpm build` | Passed; existing large-chunk advisory remains |
| Native PostgreSQL 17.7 migration deploy | Three migrations applied to a newly initialized cluster at 127.0.0.1:55449 |
| `PG_IMPORT_TEST_URL=… PG_READY_TEST_URL=… pnpm exec vitest run tests/integration/pg-import.spec.ts tests/integration/pg-ready.spec.ts` | Four tests passed: rollback/idempotency, finalized lifecycle/ledger/chat JSON import, healthy and unhealthy readiness |

Local PG evidence: `/tmp/le3eb-account-deletion-pg-45pExI`; binaries reused read-only from the earlier installed native distribution. Cluster uses its own fresh data directory and only loopback. No existing database was cleared. Source import with finalized identity proves the mirror can represent the new state; it does not synchronize an old imported identity (see operations document).

Initial unbounded parallel integration runs exceeded existing five-second timeouts in unrelated seed/core tests on a busy workstation. The serial full rerun with a 30-second test timeout passed. A first new chat browser test had an unescaped regular expression for the synthetic `[LOCAL]` name; replacing it with a literal text filter made it pass, including the full E2E run. The tests now bound locator waits and always stop their disposable server even if page cleanup fails.

The first remote CI attempt exposed Vite's development WebSocket reloading the entire page when the temporary server restarted, which reset navigation to Home. Trace confirmed this was not removal of the peer message. The cache-redaction test now isolates only the development WebSocket, explicitly asserts that no document navigation occurred, checks both message bodies before execution, and writes due fixtures only while the disposable writer is stopped. Product HTTP APIs remain real. The repaired test passed locally with `CI=1`, together with the two lifecycle integration tests and lint, before rerunning the final CI SHA.

## Covered behavior

- Seven-day boundary, cancellation preserving module and operational bans, irrevocable deadline, no chat mutations on cancellation.
- Ongoing buyer/seller orders, unsettled completion, held funds, pending payment and withdrawal conditions; explicit diamond waiver, stale displayed balance rejection and execution-time amount recheck.
- Existing access/legacy/refresh sessions invalidated; old tokens stay invalid after cancellation. Cancellation proof cannot authorize normal APIs. Password and welcome email verification yield only a cancellation capability while pending. Google uses the same guarded issuance path; no live Google credential or Apple association was exercised.
- Deletion codes are bound to account and purpose, cannot log in or affect another account, use existing resend cooldown and five-attempt redemption, and are consumed once.
- The code input accepts Arabic-Indic digits and normalizes them to the six-digit verification format, consistent with the existing welcome screen; browser acceptance covers this.
- Idempotent per-currency forfeiture, purchased/gifted split contract, unknown legacy provenance treated as purchased, original ledger amounts unchanged, new ledger reconciliation after identity unlink.
- Forfeiture follows the existing newest-first ledger convention so it remains visible in the admin's newest-200 transaction stream even for accounts with long histories.
- Request/cancel/execution persistence faults restore affected collections and rows. Startup execution survives restart, clears credentials/provider subject and releases the original email for a new UUID user.
- Closing sender chat body and retry ID removed while peer content, sequence and timestamp remain. Last-message summaries derive the scrubbed body. Incremental polling removes already loaded bodies and shows three-language deletion hints.
- Current avatar cleanup keeps a durable retry flag; provider failure does not report deletion complete. Existing audit hash chains and external snapshots/mirrors remain untouched and explicitly require retention review.
- A local S3-protocol fixture verifies owned-prefix cleanup stops after ten batches when a provider keeps listing already deleted keys. Each provider call has a ten-second timeout; the durable flag schedules another attempt instead of letting a stale list monopolize the worker. No real S3 object was deleted.

## Real UI screenshots

All screenshots came from the real browser and isolated APIs, with a real sandbox wallet adjustment of 1,200 coins and 250 diamonds. No API mocking or HTML replacement was used. English, Arabic and Turkish layouts were inspected for clipping and RTL; there was no horizontal overflow at 390px.

| Screen | English | Arabic | Turkish |
| --- | --- | --- | --- |
| Settings entry | [View](screenshots/settings-en.png) | [عرض](screenshots/settings-ar.png) | [Gör](screenshots/settings-tr.png) |
| Explanation, balances, acknowledgements and email code | [View](screenshots/deletion-en.png) | [عرض](screenshots/deletion-ar.png) | [Gör](screenshots/deletion-tr.png) |
| Deleted sender body with peer message preserved | [View](screenshots/chat-deleted-en.png) | [عرض](screenshots/chat-deleted-ar.png) | [Gör](screenshots/chat-deleted-tr.png) |

Additional real states: [request accepted](screenshots/requested-tr.png), [verified login restricted to cancellation](screenshots/cancellation-tr.png).

## Review and release gates

Funds, authentication and storage require owner `@sogeryou` CODEOWNERS review. Merge/deployment is blocked on the wallet/region branch migration (v13) first, a rebase/regeneration and combined reconciliation tests afterward. Deletion reserves v14. This branch did not stack on or edit the wallet workspace. Policy pages remain PR #40 scope. The [operations and retention inventory](../../account-deletion-operations.md) identifies remaining personal free text, historical audit metadata, S3 versions/CDN, snapshots, cache/archive material and existing PG copies; this PR does not claim complete erasure or an enforced external 30-day/one-year/five-year retention schedule.
