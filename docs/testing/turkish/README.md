# Turkish web acceptance

Branch: `feat/web-turkish`. Base: `feb8a3b` (includes the presentation component/page splits).

## Coverage

- Turkish explicitly translates all 285 English message keys, without `...en` inheritance. Unit tests enforce exact key and interpolation-placeholder parity.
- Existing effective dictionary sizes remain 285 for every locale. Explicit entries: en 285, zh-CN 285, ar 188, fr 68, ru 68, tr 285. The other locales retain their existing English fallbacks; this card does not expand their translation scope.
- Authored web labels, sort/filter options, forms, empty/error states, order statuses, relationship actions, notifications, community and welcome screens use i18n copy. Game titles, user names, user posts and stored enum values retain their original data.
- Local search and display casing use the current locale. Turkish uses `tr-TR` for Intl formatting, including `İ/i` and `I/ı` tests, `1.234,5`, USD amounts and `11 Aralık 2026`.
- The native `Türkçe` entry is available on the signed-out welcome/login screen and in Settings. It switches the interface to LTR; switching to Arabic retains RTL. Display formatting does not change amount calculations, account identity normalization or persisted data. CSS casing is disabled on user data, game names and identifiers; compact numeric counts use Intl.
- Welcome and legacy code requests carry the locale to the server. Mail subjects/bodies support Turkish and Arabic; missing/unsupported mail locales fall back to English. Provider calls are mocked in unit tests; browser mail uses the disposable console sender. Google SDK `hl` and button `locale` are tested using a script stub, without OAuth.

## Seven Chromium screenshots

The screenshots are 390 × 844 browser viewports, full-page captures, with animations disabled. Only explicitly labeled local seed accounts and disposable data are shown. The Google button in the login capture is a mocked SDK control, not a live Google session.

| Order | Page | Evidence |
| --- | --- | --- |
| 1 | Home | [01-home.png](screenshots/01-home.png) |
| 2 | PUBG Mobile game | [02-game.png](screenshots/02-game.png) |
| 3 | Local companion detail | [03-companion.png](screenshots/03-companion.png) |
| 4 | Order confirmation | [04-order.png](screenshots/04-order.png) |
| 5 | Wallet | [05-wallet.png](screenshots/05-wallet.png) |
| 6 | Email login, mocked Google button | [06-login.png](screenshots/06-login.png) |
| 7 | Me | [07-me.png](screenshots/07-me.png) |

Reproduce from this branch:

```sh
pnpm install --frozen-lockfile
pnpm exec playwright install chromium
TURKISH_SCREENSHOTS=1 pnpm exec playwright test tests/e2e/turkish.spec.ts --workers=1
```

The test copies the app into a temporary directory with `isolatedApp`, removes external-service credentials, seeds labeled local fixtures, starts its own random localhost port, and deletes the directory afterward. It opens Home → PUBG Mobile → companion (Service tab, localized unit), checks the Turkish chat-options menu without sending a message or blocking anyone, then opens order review. It returns through Me → Wallet, switches Turkish → Arabic → Turkish through Settings, captures Me, then uses a fresh signed-out context to select Türkçe through the welcome picker, open login and request a local verification code. It does not submit an order or call real payment, mail or OAuth services.

## Validation and dependencies

- `pnpm validate`: passed.
- `pnpm test:unit`: 26 files / 97 tests passed; the earlier reported occasional unit failure did not recur in two complete runs.
- `pnpm test:integration -- --maxWorkers=2 --minWorkers=1` (equivalent direct Vitest invocation): 19 files / 73 tests passed; 2 files / 3 PostgreSQL tests skipped by existing environment gates. The unrestricted first run had three timing failures under concurrent local workloads; the bounded rerun passed without changing those tests.
- `pnpm lint`: warnings reduced from the inherited 432 limit to 431; the script limit is ratcheted accordingly.
- `pnpm build`: passed; the existing large-bundle warning remains.
- Chromium E2E: all 17 existing tests passed with one worker; the new Turkish seven-page walkthrough also passed (18 total), including locale switching, mocked Google and local mail locale propagation.
- Independent Claude UI and Antigravity QA reviews: results recorded in the PR after completion.

After the UI fixes, Turkish walkthrough and welcome/login/Arabic-profile checks passed again. A concurrent local run of the Google-only check hit the existing Vite HMR port 24678 startup collision; an isolated rerun passed (including tr SDK/button locale), without changing application or test-harness rules.

Privacy and terms content is owned by [PR #40](https://github.com/sogeryou/Le3eb_Club/pull/40), which is still open. This branch does not copy its unmerged `legalCopy.ts` / `LegalPage.tsx` files or commits; validate Turkish legal navigation after that PR is integrated. Deployment, merging, main pushes, admin UI changes and product/auth/payment rule changes are outside this card.
