# Account deletion implementation plan

**Goal:** Provide a reversible seven-day deletion request, restricted cancellation authentication, and retryable profile anonymization with reconcilable forfeiture.

**Architecture:** JSON remains authoritative and mutations are synchronous with rollback. User lifecycle and session epoch are separate from operational bans. Wallet adapter consumes total/gifted contract from 77e71f5 without stacking.

**Constraints:** No production data, deployment, merge, main push, mobile changes, destructive chat-body processing, audit hash rewriting or external mirror/snapshot removal. Owner CODEOWNERS approval required for funds, permissions and storage.

- [ ] Domain: add lifecycle JSON, authVersion and a focused lifecycle service; test seven-day bounds, pending conditions, explicit diamond acknowledgement, rollback, idempotent forfeiture and tombstone amounts before implementing.
- [ ] Authentication: test all token entry points against pending/deleted lifecycle, then add cancellation-only signed proof and session version checks. Keep previous operational restrictions and reject normal sessions.
- [ ] Routes: authenticated preview/send/request and capability-only cancellation; existing trusted email delivery, bounded attempts, account and operation binding, existing cooldown. Recheck conditions synchronously at commit after asynchronous mail/rate checks.
- [ ] Privacy: hide pending users in public companion, social, conversation and order entry points; strip structured identity fields at execution. Persist pending review markers for undecided chat bodies and external retention boundaries.
- [ ] Persistence: update generated Postgres mirror from domain types, migration and strict snapshot schema; test old snapshots and new lifecycle import validation.
- [ ] Web: three-language settings entry and explanation panel with actual balance preview, acknowledgement, code and pending cancellation flow. Integrate cancellation result in welcome authentication without storing business credentials.
- [ ] Verification: run `pnpm validate`, `pnpm lint`, `pnpm test:unit`, `pnpm test:integration`, `pnpm test:e2e`, `pnpm build`; capture English/Arabic/Turkish browser screenshots and inspect them.
- [ ] Delivery: document wallet merge order, financial reconciliation, audit field inventory, retention and deployment steps; create one PR, inspect CI and reviews at final SHA and address actionable findings without merging.
