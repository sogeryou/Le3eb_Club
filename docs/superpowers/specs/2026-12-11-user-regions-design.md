# User regions

Approved task: three server-owned ecosystems, independent of display language. Explicit nationality wins; residence remains the existing editable `country`. No client geographic headers are trusted. Unknown users have no ecosystem visibility. Arabic League countries map to ar, TR to tr, other valid countries to en. Northern Cyprus requires a configured exact signal match, never a blanket CY override.

Use the existing synchronous JSON commit pattern for requests and approvals: recheck all live assets, update copies, append existing audit/ledger entries and save once, restoring every changed reference on failure. Never await inside the financial commit. Existing asynchronous payment/payout operations require a persistent transfer guard or fail closed. Requests retain the user's asset snapshot and diamond waiver; changed assets require a fresh request. Only REGION_REVIEW can approve, and reasons are mandatory. No automatic region changes.

Persist derived placement scores and review streaks on users. Nationality is immutable after registration. Ambiguous legacy country/language records enter review; migration is an explicit offline dry run with compare-and-swap rollback. Schema v13 requires PR #38's importer to be extended before importing v13; do not incorporate its unmerged work.

App signal collection is phase 2 because the separate mobile phase 1 workspace is active; publish and validate an independent contract here. Web sends system language/timezone. IP remains neutral until a trusted server provider is configured; raw client geographic claims are rejected.

Isolation is enforced before ranking/pagination and on IDs/images/order creation/message writes. Old cross-region conversations are readable by existing participants only. Accounts/wallets/admin remain global. Existing banners require explicit region assignment; activities have no backend and receive a documented future contract.
