# Postgres phase 1 implementation plan

Scope: build the relational mirror of schema v11, keeping all business reads and writes on JSON. The requested original snapshot is absent; validation uses the repository's explicit local seed and a separate synthetic all-collection fixture in a temporary directory.

1. Inventory `PersistedState`, ops types, shared money/chat/payment types, request schemas and README storage documentation. Model all scalar fields, finite states, stable keys and core ownership relations; preserve nested snapshots as validated JSON. Preserve timestamps as numeric epoch milliseconds and decimal money without rounding to four places.
2. Test import validation before implementation. Validate v11 strictly before touching PG, import in dependency order in one transaction, preserve source records, reject conflicting existing rows, and compare actual per-entity counts and contents on both runs.
3. Add a real bounded PG SELECT probe to readiness. No configured PG remains optional for existing JSON-only development; configured unreachable PG yields HTTP 503.
4. Attempt Docker Compose, then use an isolated temporary native PostgreSQL cluster if unavailable. Generate migration with migrate dev, verify deploy on another clean database and migration status without resetting databases or shared volumes.
5. Generate local seed and synthetic fixture outside the repository, run each import twice, test rollback and unreachable readiness, run lint/test/build, document redacted evidence, review diff, and commit locally. No push or PR.
