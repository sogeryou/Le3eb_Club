# Mobile phase 1 evidence

Status: implementation and automated validation are recorded below. On 2026-12-11 the owner deferred both platforms' simulator screenshots, Arabic native RTL reload and SecureStore simulator acceptance until before store release; these are not phase 1 delivery gates. No native screenshot, native runtime acceptance or Apple/Google provider sign-in is claimed as passing. This documentation-only follow-up does not restore Xcode or change application code.

## Scope

- `mobile/` is an Expo SDK 58 / React Native / TypeScript pnpm workspace app with Home, Explore, Messages and Me tabs, discovery/game/detail screens and login/profile completion.
- Shared auth/discovery contracts and locale keys live under `shared/`; the web translation files are untouched.
- Email proof, Google browser OAuth and native iOS / browser Android Apple sign-in preserve existing account rules. `appleSubject` is optional and requires owner review. New frozen-account refresh rejection also requires owner review.
- After bringing in latest main (`b95468d`), the strict PostgreSQL snapshot mirror was extended with the same optional Apple subject, an additive nullable/unique column migration and preservation tests. Existing JSON business storage and user IDs remain unchanged.
- English, Arabic RTL and Turkish LTR use persistent language selection and locale-specific casing/date/number formatting.
- No orders, wallet, purchases, chat, developer account registration, deployments or store submissions are included.

## Automated evidence

Verified locally on 2026-12-11:

- `pnpm validate`: passed, including 11 algorithm golden tests.
- Latest-main unit/regression/golden run: **123 tests passed**, including the four final session-race cases.
- Full final local integration, `vitest run tests/integration --maxWorkers=1 --minWorkers=1`: **79 passed, three skipped** across 23 files. The skips are the existing PostgreSQL tests without local DB configuration; GitHub's PostgreSQL job runs those against its isolated database and passed. Earlier overlapping local runs hit startup/time limits; the final serial run and the focused 15-case core-journey rerun both passed without weakening assertions.
- Focused signed Apple route and real mobile API integration: six tests passed, including existing-subject conflict, original ID retention, FROZEN refresh rejection and administrator refresh compatibility. Unit JWT/account/session/locale checks also passed.
- `pnpm lint`: passed with latest main's existing 432-warning ceiling; no added mobile lint warnings.
- `pnpm build`: passed. Existing Vite large-chunk advisory remains.
- `pnpm mobile:typecheck`, `pnpm mobile:lint` and `pnpm mobile:test`: passed, **14 tests** and zero mobile lint warnings. Regression cases include pending sign-in vs logout, deduplicated foreground hydration, late retry vs a new login, and refresh independence across sessions.
- Expo Doctor: 20/20 checks passed.
- iOS and Android production Hermes bundle export: passed using the explicit inert HTTPS origin `https://api.le3eb.example`; this does not prove native runtime behavior or connectivity to a deployed API.
- Initial default parallel E2E: 15 passed, two disposable-server startup/restart failures. The `CI=true` single-worker rerun completed with 15 passing and two retry passes reported as flaky (both welcome-auth tests, startup failures on the first attempt). No tests were disabled or assertions weakened.
- First GitHub run [48645234125](https://github.com/sogeryou/Le3eb_Club/actions/runs/48645234125): mobile, PostgreSQL and Docker jobs passed. The web/server job failed because its filtered install omitted Expo while root tests imported pure mobile modules and Vite read their Expo-based tsconfig. The install step was corrected to include workspace dependencies; all gates remain.
- Final commit CI and review state are available on [PR #44 checks](https://github.com/sogeryou/Le3eb_Club/pull/44/checks), including both production/staging Docker builds, PostgreSQL migration/import tests, mobile checks and the full web/server gate. Local Docker/PostgreSQL services were unavailable, so their GitHub jobs are the execution evidence.

The real HTTP mobile test starts `tests/helpers/isolatedApp({ client: true })`, uses repository seed discovery data, creates a synthetic `.invalid` email account through code/profile proof, validates concurrent refresh after access revocation, and verifies logout revocation. Account tests cover same-email linking without changing user ID/business data, conflicting subjects on the same account and another account, returning subjects without repeat email/name, frozen accounts, native nonce replay and one-time browser results. JWT tests generate local RSA keys and validate claims/signatures without contacting real accounts. Native SecureStore and native RTL reload are still unverified on-device; storage/direction tests inject adapters.

## OAuth defensive follow-up (owner item e307)

The previous automated results above describe the phase 1 baseline. This follow-up binds browser completion to a locally generated app verifier (only its hash is sent at start), transaction state, the exact allowlisted app URI and a short-lived one-time callback code. The result endpoint requires all proofs in a POST and issues no session from polling. Callback URLs contain only state/code, with no-store/no-referrer responses. Missing proofs, wrong values, unknown state, both expiry stages, concurrent consumption, replay and provider failure have isolated rejection tests; provider tokens and accounts are synthetic. No attack reproduction script or real login was used.

Follow-up local validation: validate, root lint (the unchanged 432-warning ceiling), build, **141 unit/regression/golden tests**, **79 integration tests with three local PostgreSQL skips**, mobile typecheck/lint and **21 mobile tests** passed. Expo Doctor passed **20/20**; both iOS and Android Hermes bundles exported using inert HTTPS API/website origins. The Android exporter emitted its forced-exit advisory after writing metadata and the bundle, with exit status 0; this is compilation evidence only. The provider-adapter test initially loaded native Flow syntax under Node; fixing the explicit test-only module mocks made both root and mobile runs pass.

The web credential and app browser Google endpoints now use one account decision, including #40's normalized-email equality rule for an already bound Google subject. Targeted unit and isolated real-HTTP integration tests (`tests/integration/google-browser-auth.spec.ts`) verify signed RS256 Google ID tokens (`email_verified: false` rejection, non-authoritative domain confirmation, normalized-email matching, same-email code linking preserving user ID/wallet, mismatch/conflict `409 AUTH_GOOGLE_ALREADY_LINKED`, and frozen/banned-device blocking) plus one-time callback code rejection for wrong codes, used codes, wrong verifiers, cross-instance redemption and no-session redirects (with 60s/600s expiry in `tests/unit/browser-identity.spec.ts`). #46 pending-deletion markers yield a non-session notice before registration/session issuance while still enforcing banned-device/admin blocks; valid email proof is required on email login. App response tests prevent a deletion result from entering the profile path and exercise the local-verifier callback adapter. Three-language privacy/terms links are exposed on both the Login screen and the Me tab via a separately configured website origin; release links never fall back to development.

Latest local verification after Me-tab legal links, guard tightening and Google browser OAuth integration tests: `pnpm validate` (11 golden tests), `pnpm lint` (unchanged 432-warning ceiling), `pnpm build`, `pnpm test:unit` (**144 unit/regression/golden tests**), `pnpm mobile:typecheck`, `pnpm mobile:lint` (0 warnings), `pnpm mobile:test` (**23 mobile tests**), and focused serial auth/Google/mobile integration (`google-browser-auth`, `mobile-api`, `apple-auth`, `welcome-auth`: **12 passed**).

### Dependency integration & final closure (2026-12-12, merged `origin/main` `cbfa86e`)

All prerequisite PRs (`#40`, `#45`, `#47`, `#46`, `#49`, `#50`, `#51`) are now merged into `sogeryou/mobile-phase-1` and reconciled cleanly:

- **Unified `#47` server-side region placement**: `backend/routes/welcomeAuth.ts` retains `main`'s unified `#47` `placeAtRegistration` + `registrationOriginCountry` + `observeAtLogin` flow across Web and App (Email, Google browser OAuth, native/browser Apple). `backend/routes/browserIdentity.ts` accepts optional `regionSignals` on `/api/auth/welcome/browser/result` and forwards `req` for `observeAtLogin`. Mobile profile completion (`mobile/src/app/login.tsx`, `mobile/src/lib/region-signals.ts`) validates ISO country codes plus `ZZ` via `RegistrationCountrySchema` and attaches advisory OS-derived `regionSignals` (`platform`, `systemLanguage`, `timezone`). Invalid country codes (e.g., `XX`) are rejected with `422 AUTH_PROFILE_INVALID`; `ZZ` registrations fall back to server-side multi-signal placement or default `'en'` + `regionReviewRequired: true`; banned devices remain prioritized (`403`).
- **End-to-end `#46` deletion cooling-off & `#51` session revocation**: `backend/routes/auth.ts` and `backend/routes/welcomeAuth.ts` retain `#46` lifecycle checks (`authVersion`, `deletion`, `FROZEN`/`RISK_HOLD` restricted responses) and `#51` password auth + `tokenEpoch` dual-revocation. When an account is in the 7-day deletion cooling-off period, App Email, Google browser OAuth, and Apple Sign-In all recognize `kind: 'deletion'`, issue **no normal session**, and never link new Google/Apple subjects. `mobile/src/lib/login-result.ts` and `mobile/src/app/login.tsx` route `kind: 'deletion'` to the website (`openWebPath('/')` with zero appended tokens) with three-language (`en` / `ar` RTL / `tr`) guidance (`mobile.deletion`, `mobile.deletionDeadline` + localized `formatDate(locale, executeAfter)`, `mobile.openWeb`), route `kind: 'deletion-request'` (`FROZEN`/`RISK_HOLD`) to `mobile.accountBlocked`, and `MobileClient.accept()` rejects restricted tokens (`AUTH_INVALID_SESSION`) so cancellation/deletion credentials are never persisted in mobile storage. After cancelling deletion on the website (`POST /api/account/deletion/cancel`), App Email, Google, and Apple logins recover cleanly.
- **Preserved `#49` tickets & `#50` moderation appeals**: No regression to support ticket loops, system notifications, moderation takedowns/appeals, or private attachments.
- **Ordered PostgreSQL mirror & migration**: Moved `#44`'s additive migration to `prisma/migrations/20261212133000_apple_subject/migration.sql` (strictly after `20261212123000_password_auth_user_fields`), keeping `appleSubject String? @unique` in `prisma/schema.prisma`, `scripts/generate-pg-models.mjs`, `scripts/pg-snapshot-schema.ts`, `scripts/pg-import.ts`, and `docs/postgres-field-inventory.md` aligned with schema v11–v14.
- **Web cancellation UI reference evidence** (native simulator/device screenshots remain deferred by owner decision until pre-release):
  - `/Users/soger/orca/workspaces/Le3eb_Club/mobile-phase-1/docs/testing/account-deletion/screenshots/cancellation-tr.png`
  - `/Users/soger/orca/workspaces/Le3eb_Club/mobile-phase-1/docs/testing/account-deletion/screenshots/deletion-en.png`
  - `/Users/soger/orca/workspaces/Le3eb_Club/mobile-phase-1/docs/testing/account-deletion/screenshots/deletion-ar.png`
  - `/Users/soger/orca/workspaces/Le3eb_Club/mobile-phase-1/docs/testing/account-deletion/screenshots/deletion-tr.png`

Final local verification on 2026-12-12 after merging `origin/main` (`cbfa86e`):

- `pnpm mobile:typecheck`: passed.
- `pnpm mobile:lint`: passed (**0 warnings**).
- `pnpm mobile:test`: passed (**6 files, 25 tests**, including `#46` restricted credential rejection, `deletion`/`deletion-request` routing, 3-language cooling-off copy & RTL direction, and `#47` mobile region signals).
- Expo Doctor: **19/20 checks passed** (only upstream Expo SDK 58 patch-update advisory for `expo`, `expo-router`, `@expo/ui`); iOS and Android Hermes production bundles exported cleanly (`3.2MB` each, exit 0) with inert HTTPS origins.
- `pnpm validate`: passed (money policy + **11 algorithm golden tests**).
- `pnpm lint`: passed (`tsc --noEmit` + `eslint . --max-warnings=431`, **0 errors**).
- `pnpm test:unit`: passed (**53 files, 257 tests**).
- Full serial `vitest run tests/integration --maxWorkers=1 --minWorkers=1`: passed (**32 files passed / 129 tests passed**, 2 PostgreSQL files / 4 tests skipped locally without `DATABASE_URL`; verified in GitHub Actions `postgres` job). Includes merged E2E HTTP integration coverage for App Email / Google browser OAuth / Apple cooling-off recognition, web cancellation recovery, `#47` server placement (`SA`/`TR`/`ZZ` + `regionSignals`), banned-device priority blocking, `#51` `tokenEpoch` revocation, and `#40` Google email normalization/consistency + one-time callback code binding.
- `pnpm build`: passed (`vite build && tsc -p tsconfig.server.json`).
- Playwright E2E (`CI=true`, `--workers=1` across `welcome-auth.spec.ts`, `account-deletion.spec.ts`, `regions.spec.ts`, `password-auth.spec.ts`): **9 passed** (0 failures, 0 retries).

No live provider, physical device/simulator, or production deployment/migration is claimed. Native simulator screenshots remain deferred by owner decision until before store release.

## Native screenshot matrix

The owner's latest decision defers all 12 iOS screenshots and the equivalent 12 Android screenshots until before store release. Neither platform's screenshots, Arabic native RTL reload nor SecureStore simulator acceptance is a phase 1 delivery gate. All slots below remain unverified; deferral is not a passing result. No Xcode restoration or Android SDK installation is part of this follow-up.

| Platform | Locale | Login | Home | Game | Companion detail |
| --- | --- | --- | --- | --- | --- |
| iOS | English | Deferred by owner | Deferred by owner | Deferred by owner | Deferred by owner |
| iOS | Arabic | Deferred by owner | Deferred by owner | Deferred by owner | Deferred by owner |
| iOS | Turkish | Deferred by owner | Deferred by owner | Deferred by owner | Deferred by owner |
| Android | English | Deferred by owner | Deferred by owner | Deferred by owner | Deferred by owner |
| Android | Arabic | Deferred by owner | Deferred by owner | Deferred by owner | Deferred by owner |
| Android | Turkish | Deferred by owner | Deferred by owner | Deferred by owner | Deferred by owner |

Previously recorded local evidence: `xcode-select -p` returns `/Library/Developer/CommandLineTools`; `/Applications/Xcode.app` is absent; `xcrun simctl list devices` exits 72. Orca device inventory is empty and `orca emulator attach` reports `emulator_simctl_unavailable`. Expo's required `dev --ios --detach --wait-ready` attempt fails with `XCRUN_NOT_RUNNABLE`; `dev:logs` confirms no simulator could be inspected. `navigate / --ios` cannot resolve a dev-server URL after that failed launch. An indexed Xcode application search found no installation. These checks distinguish missing native tooling from an app that merely failed to attach. No browser/platform substitute images were generated.

Before store release, native acceptance must still verify actual language persistence, native forceRTL/reload in both directions, navigation/icons/forms/keyboard, real SecureStore and all 24 captures across both platforms. That later acceptance requires working native tooling; Xcode will not be restored in this phase 1 follow-up. The task is local; no billed cloud simulator, remote upload or developer registration was started.

## Provider/platform configuration still required

- Native Apple: **待开发者账号**; owner-confirmed bundle identifier, Apple capability and physical-device sign-in. Signing and live Apple identity were not tested.
- Android Apple: existing Services ID, registered HTTPS callback and private-relay mail settings; browser flow is implemented but no live provider sign-in was performed.
- Google: existing OAuth web client ID, server-only client secret and registered HTTPS callback; no live provider sign-in was performed. Browser callbacks require a development build owning `club.le3eb.mobile` rather than Expo Go.
- Release: owner-supplied public HTTPS API origin. No release environment, store account or real keys were created or changed.

See [mobile/README.md](../../../mobile/README.md) for physical-device LAN connection, disposable seed setup, detailed trust boundaries, Claude visual acceptance instructions and Antigravity QA steps. Neither named-agent visual/QA review has been claimed as executed.

## Review and delivery

One Draft [PR #44](https://github.com/sogeryou/Le3eb_Club/pull/44), on `sogeryou/mobile-phase-1`, with @sogeryou CODEOWNERS review required for `appleSubject`, account linking, OAuth/Apple routes, the optional PostgreSQL mirror column/migration and frozen-account refresh. This follow-up also requires owner review of the one-time-code exchange, shared Google identity policy, deletion-result admission and changed ephemeral browser-cache record. Old in-flight browser transactions are rejected rather than supported through a weaker fallback; no persisted user/database storage format was added in this follow-up. CI and review findings will be followed without merging or deploying. No reviews or review comments had been submitted at the first CI audit.
