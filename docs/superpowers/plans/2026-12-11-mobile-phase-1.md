# Mobile phase 1 implementation plan

The owner authorized implementation in this isolated workspace from origin/main (`dc6afee`), one branch and one PR. Execute inline without helper workers. The updated language scope is English, Arabic and Turkish.

Architecture: Expo Router screens call the existing Express APIs through a typed mobile HTTP client. Shared authentication and discovery contracts have one definition in `shared/`. SecureStore holds the rotating credential pair. Authentication uses the existing welcome/profile rules; Apple adds a stable optional subject with email proof before linking an existing account. Browser OAuth callbacks exchange a one-time secret held by the initiating app; credentials never enter a redirect URL.

- [x] Add pnpm workspace and SDK-compatible Expo dependencies; keep server Docker builds isolated from mobile dependencies.
- [x] Extract reusable contracts from the existing web API service into `shared/contracts.ts`, leaving web import compatibility.
- [x] Write tests for Apple JWT validation and account identity binding, then implement Apple routes and browser OAuth using server configuration only. Cover issuer, audience, signature, expiry, nonce, single use, email conflicts, retained user ID and blocked accounts.
- [x] Write mobile tests for SecureStore hydration, refresh deduplication, 401 retry, expired refresh, network failure, logout races, invalid configuration, JSON errors, and locale direction/formatting.
- [x] Implement API/session and persistent en/ar/tr locale state; native RTL changes require reload before navigation renders.
- [x] Implement four tabs and home/game/companion/login screens with real API calls and loading/error/empty states. No purchase, wallet or chat functionality.
- [x] Add mobile checks to CI; run existing validate, lint, unit, integration, E2E and build gates plus mobile typecheck/lint/tests and platform bundles.
- [ ] Deferred by owner until before store release: 12 iOS screenshots, 12 Android screenshots, Arabic native RTL reload and SecureStore simulator acceptance. These are not phase 1 delivery gates and remain unverified in `docs/testing/mobile-phase-1/REPORT.md`. Do not restore Xcode or install the Android SDK for this follow-up.
- [x] Document platform credentials, LAN development, release URL validation, Claude visual review and Antigravity QA procedure. Open one PR with owner CODEOWNERS review, validation results and evidence.
- [ ] Follow PR #44 through final CI and owner review without merging or deploying; the owner has deferred simulator evidence until before store release, without claiming native acceptance passed.
