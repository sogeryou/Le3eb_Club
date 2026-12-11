# Registration, storage and refund integration preflight

Proposal only: backend changes require the owner's confirmation on item 17. No backend rules or real data have been changed for this investigation. Reviewed main `b95468d`, region head `6f89f36`, open Apple/mobile PR #44 `d4f5238`, and open account-deletion PR #46 `2905387` through Git objects, without using their workspaces.

## Registration and authentication

- Production email and Google new-account flows both use `POST /api/auth/welcome/complete`. The current profile schema accepts either `nationality` or `country`, but placement only receives `nationality`. A country-only client can therefore complete with no region or a proxy-selected region. Missing/neutral signals do not guarantee placement. Proof consumption currently happens before user creation; validation must finish before consuming that proof or writing state.
- Nonproduction `POST /api/auth/register` permits missing nationality and can create an unplaced user. Nonproduction `POST /api/auth/email-code/login` creates users without calling registration placement at all. Production redirects new users from these legacy endpoints to welcome completion. Existing-user login and Google linking are separate paths; they must not change an already locked region.
- PR #44 is still open. It adds Apple and browser OAuth identity routes, shared `identityResult`, `appleSubject`, and mobile registration. Apple/email/Google new accounts ultimately use the common welcome completion route. Its current mobile contract sends `country` rather than `nationality`; the provider identity response itself does not establish nationality. Merging its old completion handler unchanged would overwrite regional placement.

Recommended contract after owner confirmation: require an explicit valid origin country at every account-creation boundary, derive the region server-side from it, then create user and wallet in one rollback-capable persistence boundary and issue a session only after success. New clients send `nationality`; treat legacy registration-only `country` as an explicit compatibility alias for origin only if that compatibility decision is approved. Save that normalized value as nationality. Ordinary editable profile `country` remains residence and never changes placement. Explicit nationality wins when both fields exist; document any conflict. Refuse missing/invalid origin without creating an account or consuming its proof; do not default such users to an ecosystem. App native proxy signal collection remains phase 2.

The owner's no-legacy-user-review direction changes the former migration policy: test accounts with a reliable registration country should map directly to a region, without requiring country/language agreement or adding a mass operations queue. Missing registration country needs an explicit test fixture correction or approved fixture manifest; no silent nationality guessing from current residence/IP. No real migration is authorized.

## Version sequence and merge dependencies

- Main is JSON v12. Region PR #47 is v13: startup adds REGION_REVIEW only to SUPER_ADMIN and treats unknown bucket provenance as purchased; it currently does not place old users on startup. Its separate offline migration places nationality or agreeing country/language, so it must be revised before the new test-country-only policy is claimed implemented.
- PR #46 currently declares v14 but contains no explicit v13 region initialization step. If it merges first, current #47 rejects v14; if its code replaces startup after #47, a direct v12→v14 path can skip region initialization/permission/backfill. Resolve the chain explicitly as v12→v13 regions→v14 deletion, with repeatability and direct-upgrade tests. If an already deployed v14 needs a new region repair, use a distinct reviewed later version rather than pretending the v13 step ran.
- Main's PostgreSQL mirror accepts strict v11/v12 and deliberately rejects region v13. #46 expands its importer version union to v13/v14 without the full region schema, and #44 adds Apple identity. Version acceptance alone cannot establish compatibility: preserve rejection until every region/request/bucket/order-split/Apple/deletion field and its transaction semantics are represented. Do not strip unknown fields to import.
- Preferred integration gate: #44's provider handler/contract must be reconciled with #47's common registration completion, then #46 must rebase on the reconciled v13 boundary and keep it in v14. Actual merge order remains the owner's decision; do not independently merge or modify those workspaces.

## Deleted shells before #46 merges

Main has `email`, `username`, `passwordHash` and `accountStatus`, but no user `deletion` field. #46's final tombstone has username `Deleted account`, passwordHash empty, accountStatus `FROZEN`, and a reserved `deleted-<UUID>@deleted.invalid` email, with identity/region fields removed. Pending deletion has a different lifecycle and is not the final shell.

A compatible, narrowly scoped unplaced-list predicate can match that complete reserved tombstone signature using existing fields; do not hide every FROZEN user or every missing-region user, and do not read an unmerged `deletion` property through an unsafe cast. Test a matching shell, ordinary frozen account, invalid-address near match and live user separately. After #46 is actually integrated, reconcile with its canonical deletion state. This list-only backend change is also awaiting confirmation under the current backend gate.

## Refund and purchased debt

`POST /api/recharge/chargeback` reverses a successful purchase out of the purchased bucket, leaving gifts unchanged. `coinSplit` computes purchased = total balance − gifted balance. This can legitimately be negative even when total balance is positive. Existing unit tests already retain this debt and migration preserves it; region approval rejects any negative bucket. Do not clamp purchased to zero, reclassify gifts, forgive debt or change diamonds.

Isolated HTTP evidence: begin with total 50 = purchased 20 + gifted 30 and a synthetic successful recharge of 40, charge it back, then total becomes 10 = purchased −20 + gifted 30. A new 7-coin order currently succeeds because the order route checks total balance only; it spends gifts first. Cancellation restores the original buckets. A region-change approval then returns 409 REGION_BALANCE_INVALID. A negative-total chargeback writes a risk event/log, but the route does not itself freeze the user; the console message is not an account-status mutation.

Options requiring an owner choice:

1. **Recommended debt guard:** preserve the signed purchased debt in storage/ledger; block new spending and region change while purchased < 0, keep refunds idempotent and in their original buckets, allow genuine purchased top-ups to repay debt, and display debt distinctly if ordinary balance labels would mislead. Order cancellation/refund and account history stay accessible. Keep diamond settlement/waiver prerequisites unchanged.
2. **Retain current spending policy:** keep the same signed debt and transfer block, but allow new gifted spending only while total balance covers it. This explicitly permits some gift consumption while purchased is negative and needs product approval; it must never become hidden debt forgiveness.

Before changing either policy, cover privileged chargeback authorization, repeated refund, persistence failure, purchased-top-up concurrency, bucket-specific debt, held orders and region approval consistency in the existing atomic persistence model. Real Apple/Google refund webhooks are not implemented by this synthetic admin chargeback endpoint.
