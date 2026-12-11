# User Regions Implementation Plan

Goal: implement the approved region placement, isolation, operations review and safe transfer workflow in the existing JSON runtime.

Architecture: pure placement/review functions, explicit persisted optional region fields, route-level visibility predicates, synchronous rollback-capable transfer commit using the current ledger and audit chain.

- [ ] Add contract and pure placement tests, observe failure, implement mapping, scoring and streak behavior.
- [ ] Extend schema and registration without reinterpreting residence country; update local synthetic seed explicitly.
- [ ] Cover and implement companion/community/profile/banner/message/order isolation and global admin region filters.
- [ ] Add request/approval tests for permissions, asset changes, orders, withdrawals, idempotency and persistence failure; implement one-save transfer.
- [ ] Add tr/en/ar registration labels and user/admin transfer screens with actual asset snapshots.
- [ ] Add offline migration/rollback tests and CLI with dry-run default and compare-and-swap protection.
- [ ] Run validate, lint, unit, integration, E2E and build; capture actual tr/en/ar screens using disposable data; open owner-review PR and track CI.

No deployments, real data operations, main pushes or merges. Sole implementation in this worker; no subagents. Owner CODEOWNERS review is mandatory for money, permission and storage changes.
