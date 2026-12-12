# Le3eb mobile, phase 1

Expo SDK 58, React Native and TypeScript. Four tabs: Home, Explore, Messages and Me. Messages and Me are placeholders; Me exposes sign-in/sign-out and language switching. Discovery, game-scoped listings, companion services/reviews and email/profile authentication use the existing backend. No ordering, wallet, purchases or chat implementation is included.

## Local development

From the repository root, use Node 22+ and pnpm 9.15.0:

```sh
pnpm install --frozen-lockfile
pnpm dev
pnpm --dir mobile start
```

The backend does not automatically load `.env`. Export its variables in the shell before starting it. For a safe seeded backend that never uses the checkout's storage, run:

```sh
pnpm exec tsx scripts/mobile-fixture.ts
```

This prints the disposable API origin and temporary directory. Set `EXPO_PUBLIC_API_URL` to that origin before starting Metro; stop the fixture with Ctrl-C. Its temporary storage is then removed. `MOBILE_FIXTURE_INFO=/tmp/le3eb-fixture.json` optionally writes the origin/root for local QA tooling. Only repository seed accounts and synthetic `.invalid` email addresses may appear in evidence.

### Simulators and physical devices

- iOS Simulator defaults to `http://localhost:3000` in development.
- Android Emulator defaults to `http://10.0.2.2:3000` in development.
- A physical phone must use the computer's LAN IPv4 address, for example `EXPO_PUBLIC_API_URL=http://192.168.1.100:3000`. Put the value in `mobile/.env.local` (ignored by Git), or export it when starting Metro. For the disposable backend, use its printed port instead of 3000. Connect phone and computer to the same network, allow incoming Node connections, and verify `http://<LAN-IP>:<port>/healthz` from the phone. `localhost` on a phone points at that phone. Metro and the API have separate ports; an Expo tunnel alone does not expose the API.

Local cleartext HTTP is enabled only in development native configuration. Restart Metro after changing `EXPO_PUBLIC_API_URL`. Release config and the runtime both reject missing URLs, HTTP, local IP ranges, localhost, credentials, paths, queries and fragments. Set an explicit public HTTPS origin for any release build; there is no production fallback. Config values prefixed `EXPO_PUBLIC_` are public, never secrets. Bundle validation can use an inert HTTPS example origin without deploying anything:

```sh
cd mobile
EXPO_PUBLIC_API_URL=https://api.le3eb.example npx --yes @expo/agent-cli@latest export --platform ios --platform android --output-dir /tmp/le3eb-mobile-bundles
```

## Authentication and account rules

The app uses `/api/auth/welcome/email` and `/api/auth/welcome/complete`, including adult birth date, country, immutable confirmed gender, validated nickname and the default avatar. Existing emails log into the original account; registration waits for profile completion. Six-digit email codes use the existing five-minute expiry, five-attempt limit and sixty-second resend cooldown. Development mail is written only to the disposable backend's `logs/dev.log`; production requires the existing mail provider configuration.

The access/refresh pair is saved as one versioned SecureStore record, with device-only iOS keychain accessibility. User data stays in memory and is fetched from `/api/auth/session` on restore. A 401 triggers one shared refresh request and one retry; late 401s use the already rotated pair. Invalid refresh clears the local session. Network failure retains credentials for retry. Logout clears local credentials first and attempts server revocation; offline server revocation cannot be guaranteed until expiry. A generation check prevents an old refresh from restoring a logged-out session. SecureStore and reload failures require actual device QA; unit storage tests use an injected storage adapter.

### Apple

iOS uses `expo-apple-authentication` and backend-issued single-use nonces. The server checks Apple JWKS signature, RS256, issuer, exact audience, expiry and nonce. `appleSubject` is an optional stable team-scoped binding, compatible with existing JSON records. Returning subjects work without a fresh name/email payload. The app collects its own nickname and never trusts the client-provided Apple name/email as identity proof. A new signed private-relay email is accepted; an existing same-email account requires the existing email-code proof and conflict checks before linking, preserving user ID, Google binding and business data. Hide My Email does not expose the underlying email; it cannot silently merge accounts with different addresses. Production mail to a relay address requires the developer's Apple relay configuration.

Set backend `APPLE_AUTH_CLIENT_ID` to the registered iOS bundle identifier. The placeholder bundle identifier is `club.le3eb.mobile`; the owner must confirm it before platform registration. The app sets `ios.usesAppleSignIn` and the Apple config plugin. Apple native end-to-end testing is **待开发者账号**. A successful unit JWT test or Expo bundle is not an Apple device sign-in test.

Android Apple uses a system browser and the server's `form_post` callback. Configure backend `APPLE_AUTH_SERVICE_ID` and `APPLE_AUTH_REDIRECT_URI` with the existing developer account's Services ID and registered HTTPS callback, ending `/api/auth/welcome/browser/callback`. No Android Apple developer registration or actual provider login was performed here.

### Google system-browser sign-in

Both platforms use the backend browser OAuth route, authorization code exchange with PKCE and a nonce-validated Google identity token. Configure server-only `GOOGLE_AUTH_CLIENT_ID`, `GOOGLE_AUTH_CLIENT_SECRET` and `GOOGLE_AUTH_REDIRECT_URI` (the registered HTTPS callback ending `/api/auth/welcome/browser/callback`). The client secret never enters mobile configuration. This uses a web/server OAuth client; native installed-app redirect rules are not substituted for the HTTPS server callback.

The browser redirects only to the exact allowlisted `club.le3eb.mobile://oauth?state=…&code=…`. The code is random, expires after at most 60 seconds, is stored hashed and is consumed atomically once. Access tokens, refresh tokens and provider identity tokens are never placed there. The app generates a 256-bit local verifier using `expo-crypto`, retains it only in memory and sends its SHA-256 challenge when starting the transaction. The result POST requires the transaction state, callback code, local verifier and exact original redirect URI together; no result polling or state-only session retrieval is available. The app rejects mismatched state, duplicate parameters, extra credential parameters and non-exact callback destinations. Cancel or process death requires restarting sign-in. A development build with the custom scheme is needed to validate this callback flow; Expo Go cannot own the app's custom scheme. Until platform credentials and a reachable registered HTTPS callback are supplied, email remains available and the provider paths fail with a localized unavailable message. Actual Google and Android Apple provider sign-ins are unverified.

Account binding, auth routes, `appleSubject` storage and frozen-account refresh behavior require owner **@sogeryou CODEOWNERS review** before merge. No role permissions are added. Rolling back the app/server leaves the optional subject field in existing JSON; do not discard users or business data to roll back authentication code.

Main's PostgreSQL snapshot mirror also includes a nullable unique `User.appleSubject` column and an additive migration. JSON remains the business store. The strict importer accepts the optional field, and synthetic transaction tests check its round trip. Existing rows stay NULL; rollback should leave the unused column in place rather than erase identity bindings. No database migration was applied to a real environment.

## Languages and direction

English, Arabic and Turkish are the only mobile options. Stable web key names are reused in `shared/mobileMessages.ts`; web translation files are untouched. The selected language persists in SecureStore. Arabic sets native `I18nManager.forceRTL(true)` and reloads before rendering navigation; English/Turkish switch back to LTR. Text alignment, writing direction and back arrows follow the selected language; email content remains LTR. Search casing and displayed numbers/dates use `en-US`, `ar-SA` and `tr-TR`, including Turkish dotted/dotless I and ç ğ ı İ ö ş ü. Server content such as game names, nicknames and user reviews is displayed as provided.

## Checks

```sh
pnpm mobile:typecheck
pnpm mobile:lint
pnpm mobile:test
pnpm validate
pnpm lint
pnpm test:unit
pnpm test:integration
pnpm build
CI=true pnpm test:e2e
```

Mobile CI runs in a parallel job; existing web/server/Docker gates remain. JWT tests use generated local RSA keys; route tests replace only the provider verification boundary. The real-backend integration test uses disposable seed data and real HTTP, email proof, profile creation, refresh and logout.

## Website links and pending dependencies

Set `EXPO_PUBLIC_WEB_URL` to the public website origin for `/privacy`, `/terms` and opening the website to cancel account deletion. Development may reuse the API origin; releases never fall back to it or to a LAN/simulator website. Missing website configuration gives a localized unavailable message. No token, cancellation credential or login code is appended to these links. Legal-site reachability and the combined cancellation flow still require dependency integration and service configuration. Labels and the cooling-off notice are provided in English, Arabic and Turkish.

Both the web Google credential endpoint and the app browser Google exchange call the same identity decision: a bound Google subject must have the same normalized verified email as its existing account, otherwise sign-in fails without relinking or changing business data. Existing same-email unbound accounts still require email-code proof.

PR #46's `kind: deletion` response is a restricted account lifecycle result, not a normal session or a profile ticket. The app shows a notice to sign in on the website and cancel there; it neither persists nor forwards cancellation credentials. A defensive server adapter recognizes the pending lifecycle marker without adding its storage schema. This is isolated contract coverage, not end-to-end deletion acceptance.

Pending integration (all still open at this review): #40 supplies the actual legal routes and its owner-reviewed legal text; #46 supplies the deletion lifecycle and web cancellation UI; #47 supplies shared server placement for all new registrations. After #47 merges, preserve that shared registration/placement path when reconciling `welcomeAuth.ts`; do not overwrite it with this branch's older handler or issue a normal unplaced session. New clients should use explicit nationality under the final contract; the current `country` payload is unchanged here and its legacy compatibility requires the owner's decision. Language never establishes nationality. No app region signal collection is added in phase 1. Rebase and run combined contract/integration tests after those dependencies merge; no combined acceptance is claimed now.

## Native acceptance, Claude visual review and Antigravity QA

On 2026-12-11 the owner deferred all 12 iOS and 12 Android screenshots, Arabic native RTL reload and SecureStore simulator acceptance until before store release. These remain unverified and are not phase 1 delivery gates. Do not restore Xcode or install the Android SDK for this follow-up; the procedure below is for that later acceptance.

1. With full Xcode and an iOS runtime installed, start the disposable backend, export its origin, then run `npx --yes @expo/agent-cli@latest dev --ios --detach --wait-ready` from `mobile/`. Use `dev:logs` to inspect connection/bundle failures and `navigate / --ios` to open the root. For browser OAuth use a development build with the app scheme; start with Expo Go for discovery/email acceptance.
2. In each language, navigate Home → a Popular Game → an actual companion. Capture Home, Game, Companion Detail and Login, giving 12 iOS screenshots. Suggested filenames: `ios-{en,ar,tr}-{home,game,companion,login}.png` under `docs/testing/mobile-phase-1/screenshots/`. Capture using `xcrun simctl io <UDID> screenshot <path>`. Screenshots must be from that native simulator, with no real account or personal information. Repeat the same 12 captures on Android using its native emulator screenshot tooling and the `android-` filename prefix. Both platforms are deferred by the owner until before store release and are not phase 1 delivery gates.
3. Switch EN → العربية → Türkçe → EN through the visible controls. After each direction change, verify a successful native reload, tab order, back arrow, horizontal games, card rows, form alignment, scroll position and keyboard access. Kill/relaunch and verify language persistence. Check Turkish glyphs, casing and a displayed review date/price. Check long text and larger accessibility font sizes.
4. For **Claude visual acceptance**, open this workspace in Claude, provide the actual screenshot files and this checklist, and request findings by screenshot filename and severity. Review clipping, hierarchy, contrast, empty/loading/error states and directionality. Claude review has not been performed unless a separate report explicitly records it; these are operating instructions, not a claimed review.
5. For **Antigravity QA**, open the same branch/workspace and run the checks above against a new disposable fixture. Exercise search/game filtering, retry after stopping/restarting the fixture, empty listings, email send cooldown, invalid/expired code, profile constraints, restart persistence, logout and failed refresh. Capture steps, expected/actual behavior and native screenshots. Do not run checkout, purchases, real email accounts, real credentials or live environments. Provider sign-ins remain marked blocked until owner-supplied configuration is available.

See [the evidence report](../docs/testing/mobile-phase-1/REPORT.md) for actual results and missing screenshot slots.

## Official references checked for this SDK

- [Expo SDK 58 AppleAuthentication](https://docs.expo.dev/versions/v58.0.0/sdk/apple-authentication/), [SecureStore](https://docs.expo.dev/versions/v58.0.0/sdk/securestore/), [Expo UI](https://docs.expo.dev/versions/v58.0.0/sdk/ui/), [localization and RTL](https://docs.expo.dev/guides/localization/).
- [Expo Google authentication integration](https://docs.expo.dev/guides/google-authentication/) distinguishes native libraries/development builds from browser OAuth.
- [Apple identity token](https://developer.apple.com/documentation/signinwithapple/receiving-a-users-identity-token) and [Apple user verification](https://developer.apple.com/documentation/signinwithapple/verifying-a-user).
- [Google OAuth web-server flow](https://developers.google.com/identity/protocols/oauth2/web-server) and [installed-app constraints](https://developers.google.com/identity/protocols/oauth2/native-app).
