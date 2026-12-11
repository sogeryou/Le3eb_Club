# Mobile phase 1 evidence

Status: implementation and automated validation in progress; native visual acceptance is blocked by this machine's missing Xcode installation. No native screenshot or Apple/Google provider sign-in is claimed as passing.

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

## Native screenshot matrix

The owner's updated delivery requirement is 12 iOS screenshots. Android's equivalent 12 shots are deferred until before store release and are not a merge gate; no Android SDK will be installed for this card.

| Platform | Locale | Login | Home | Game | Companion detail |
| --- | --- | --- | --- | --- | --- |
| iOS | English | Missing: Xcode unavailable | Missing: Xcode unavailable | Missing: Xcode unavailable | Missing: Xcode unavailable |
| iOS | Arabic | Missing: Xcode unavailable | Missing: Xcode unavailable | Missing: Xcode unavailable | Missing: Xcode unavailable |
| iOS | Turkish | Missing: Xcode unavailable | Missing: Xcode unavailable | Missing: Xcode unavailable | Missing: Xcode unavailable |
| Android | English | Deferred by owner | Deferred by owner | Deferred by owner | Deferred by owner |
| Android | Arabic | Deferred by owner | Deferred by owner | Deferred by owner | Deferred by owner |
| Android | Turkish | Deferred by owner | Deferred by owner | Deferred by owner | Deferred by owner |

Current local evidence: `xcode-select -p` returns `/Library/Developer/CommandLineTools`; `/Applications/Xcode.app` is absent; `xcrun simctl list devices` exits 72. Orca device inventory is empty and `orca emulator attach` reports `emulator_simctl_unavailable`. Expo's required `dev --ios --detach --wait-ready` attempt fails with `XCRUN_NOT_RUNNABLE`; `dev:logs` confirms no simulator could be inspected. `navigate / --ios` cannot resolve a dev-server URL after that failed launch. An indexed Xcode application search found no installation. These checks distinguish missing native tooling from an app that merely failed to attach. No browser/platform substitute images were generated.

Native acceptance must still verify actual language persistence, native forceRTL/reload in both directions, navigation/icons/forms/keyboard, real SecureStore and the 12 captures. Restore full Xcode plus an iOS runtime on this machine before continuing. The task is local; no billed cloud simulator, remote upload or developer registration was started.

## Provider/platform configuration still required

- Native Apple: **待开发者账号**; owner-confirmed bundle identifier, Apple capability and physical-device sign-in. Signing and live Apple identity were not tested.
- Android Apple: existing Services ID, registered HTTPS callback and private-relay mail settings; browser flow is implemented but no live provider sign-in was performed.
- Google: existing OAuth web client ID, server-only client secret and registered HTTPS callback; no live provider sign-in was performed. Browser callbacks require a development build owning `club.le3eb.mobile` rather than Expo Go.
- Release: owner-supplied public HTTPS API origin. No release environment, store account or real keys were created or changed.

See [mobile/README.md](../../../mobile/README.md) for physical-device LAN connection, disposable seed setup, detailed trust boundaries, Claude visual acceptance instructions and Antigravity QA steps. Neither named-agent visual/QA review has been claimed as executed.

## Review and delivery

One Draft [PR #44](https://github.com/sogeryou/Le3eb_Club/pull/44), on `sogeryou/mobile-phase-1`, with @sogeryou CODEOWNERS review required for `appleSubject`, account linking, OAuth/Apple routes, the optional PostgreSQL mirror column/migration and frozen-account refresh. CI and review findings will be followed without merging or deploying. No reviews or review comments had been submitted at the first CI audit.
