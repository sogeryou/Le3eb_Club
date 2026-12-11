# Account deletion design (owner review required)

Baseline: origin/main b95468d. This isolated branch changes web and backend only. No production deletion, deployment, main push or merge is authorized. Money, authentication and storage changes require @sogeryou CODEOWNERS review.

## Proposed approach

Use a persisted lifecycle on the existing user: requestedAt, executeAfter, requestId and deletion state, independent of operational accountStatus and banModules. A single synchronous JSON mutation boundary snapshots affected state, applies checks and changes without awaiting, persists once, and restores objects in place if persistence fails. This matches the current single-process JSON authority; multiple writers must remain unsupported. Do not create a parallel wallet system. A separate job collection would increase reconciliation surface, while immediate deletion would violate cancellation; the user lifecycle is recommended.

## Request and cancellation

An authenticated settings page displays actual coin and diamond balances, pending orders, payment verification and withdrawals. It explains purchased and gifted coins expire; legacy coins are classified as purchased without inventing provenance. Require explicit acknowledgement of lost diamonds. Use the trusted existing email with a deletion-specific purpose and account/request binding, five-minute expiry, bounded attempts and existing send throttling. Redeem once and fail closed when mail or persistence fails. Reject ongoing or disputed orders, held funds, unsettled completed orders, pending withdrawals and in-flight recharge verification before requesting and again before execution.

During seven days the account is invisible and all business entry points reject it. Existing sessions are invalidated. All password, email, Google, legacy-token and refresh entry points must inspect lifecycle. Verified login during cooling issues only a short-lived cancellation capability, never a normal access or refresh token. Cancellation persists atomically, keeps operational restrictions and cannot succeed after the deadline. No mobile UI changes; App 2 may call these endpoints.

## Execution and retention

The existing backend timer mechanism scans due requests by immutable userId plus requestId, checks conditions again and applies idempotent balance forfeiture ledger entries with historical amounts preserved. Financial records retain a pseudonymous user tombstone so existing restrictive Postgres relationships and ledger reconciliation remain valid. Remove credentials, login email and provider subjects, profile fields and profile-bearing snapshots; original email can register a fresh userId. Keep deletion audit metadata minimal and credential-free.

Personal data removal must complete within thirty days, security and fraud retention is one year, financial retention is five years under the supplied policy. Implementation must inventory conversations, posts/comments, reviews, support tickets, moderation, risk, audit metadata, local media, S3, JSON snapshots, restore procedures, external backups and Postgres mirrors. Object cleanup uses a durable retry manifest and deletion is not reported complete while required work remains. Never rewrite hashed audit history casually or destroy financial records; identify safe archival/redaction strategy for owner review. Policy copy remains PR #40 scope.

## Dependencies and open decisions

Coordinator confirmed wallet branch `sogeryou/user-region-isolation`, checkpoint `77e71f5`: `balance` is total, `giftedBalance` is a subset; ledger uses `currency`, `giftedAmount` and `giftedBalanceAfter`. Reuse these exact optional fields, preserve unknown provenance as purchased, merge wallet branch first, then rebase and regenerate the complete mirror. Wallet migration owns v13; deletion reserves v14. No stacking or edits to that workspace.

Owner subsequently confirmed chat policy: at execution remove the closing sender body and user-visible copies; retain deletion markers, sequence, timestamp and the other participant messages. Cancellation never mutates chat data. Remove client retry identifiers from deleted messages. Incremental polling must clear previously loaded bodies, not just new pages. Display deletion hints in English, Arabic and Turkish.

External backups, legacy hashed audit content and existing Postgres mirrors remain outside automatic runtime deletion. Do not rewrite hash chains or claim those copies are anonymized. Keep `retentionReviewRequired` until separately authorized operational handling; avatar cleanup has a separate durable retry flag. Policy pages remain PR #40 scope.

## Validation

Use isolated storage and fake providers. Integration covers request restrictions, cancellation, due execution and retries, duplicate requests/jobs, token entry points, account/provider unlink, fresh registration, audit and ledger reconciliation, and write failures. Run validate, lint, unit, integration, E2E and build. Capture real English, Arabic and Turkish settings/deletion screens. Push only the isolated branch, create one PR, require owner review, inspect reviews and CI at the final SHA, and never merge.
