# Turkish web acceptance

Branch: `feat/web-turkish`. Base: `feb8a3b` (includes the presentation component/page splits).

## Coverage

- Turkish explicitly translates all 285 English message keys, without `...en` inheritance. Unit tests enforce exact key and interpolation-placeholder parity.
- The web supports only `en`, `ar`, and `tr`, each with 285 effective keys. Obsolete zh-CN/fr/ru dictionaries and language choices were removed; their saved preferences migrate to English. Arabic retains its existing English fallback for keys outside its 188 explicit translations.
- Authored web labels, sort/filter options, forms, empty/error states, order statuses, relationship actions, notifications, community and welcome screens use i18n copy. Game titles, user names, user posts and stored enum values retain their original data.
- Local search and display casing use the current locale. Turkish uses `tr-TR` for Intl formatting, including `İ/i` and `I/ı` tests, `1.234,5`, USD amounts and `11 Aralık 2026`.
- The native `Türkçe` entry is available on the signed-out welcome/login screen and in Settings. It switches the interface to LTR; switching to Arabic retains RTL. Display formatting does not change amount calculations, account identity normalization or persisted data. CSS casing is disabled on user data, game names and identifiers; compact numeric counts use Intl.
- Welcome and legacy code requests carry the locale to the server. Mail subjects/bodies support Turkish and Arabic; missing/unsupported mail locales fall back to English. Provider calls are mocked in unit tests; browser mail uses the disposable console sender. Google SDK `hl` and button `locale` are tested using a script stub, without OAuth.
- Turkish count nouns remain singular for every quantity, including `0 Takipçi`, `0 Sipariş` and `0 Değerlendirme`; plural tab/section headings remain plural. Translated ID prefixes and their bidi-isolated values have an explicit separating space on companion, checkout, account and order-detail views. The Turkish service-terms navigation label is `Hizmet Şartları`; legal-page content remains PR #40's responsibility.

## Locale priority and migration

1. A nonempty saved `le3eb_locale` wins over the browser. Supported preferences are retained; obsolete or invalid saved preferences become `en`, even if the browser prefers Turkish or Arabic.
2. Without a saved preference, use the browser's first preferred language. Regional tags such as `tr-TR`, `ar-SA` and `en-US` map to tr/ar/en; zh-CN/fr/ru and other unsupported languages fall back to English.
3. Persist the resolved choice, and preserve later explicit picker choices across reloads. If browser storage is unavailable, language selection still works for the current page.

Welcome/login and Settings expose only English, العربية and Türkçe. Browser tests cover saved-vs-browser priority, each obsolete preference, browser-language fallback, preference repair, a changed selection surviving reload, and ID-label separation in all three languages. Legacy Arabic browser scenarios now explicitly request an Arabic browser locale rather than depending on a product-wide default.

## Nine Chromium screenshots

The screenshots are 390 × 844 browser viewports, full-page captures, with animations disabled, recaptured after merging `origin/main` (PR #48 presentation/state split). Only explicitly labeled local seed accounts and disposable data are shown. The Google button in the login capture is a mocked SDK control, not a live Google session.

| Order | Page | Evidence |
| --- | --- | --- |
| 1 | Home (Turkish) | [01-home.png](screenshots/01-home.png) |
| 2 | PUBG Mobile game (Turkish) | [02-game.png](screenshots/02-game.png) |
| 3 | Local companion detail (Turkish) | [03-companion.png](screenshots/03-companion.png) |
| 4 | Order confirmation (Turkish) | [04-order.png](screenshots/04-order.png) |
| 5 | Wallet (Turkish) | [05-wallet.png](screenshots/05-wallet.png) |
| 6 | Email login, mocked Google button (Turkish) | [06-login.png](screenshots/06-login.png) |
| 7 | Me (Turkish) | [07-me.png](screenshots/07-me.png) |
| 8 | Home (Arabic RTL, `dir="rtl"`) | [08-home-ar.png](screenshots/08-home-ar.png) |
| 9 | Settings language picker (`English`, `العربية`, `Türkçe`) | [09-language-picker.png](screenshots/09-language-picker.png) |

Reproduce from this branch:

```sh
pnpm install --frozen-lockfile
pnpm exec playwright install chromium
TURKISH_SCREENSHOTS=1 pnpm exec playwright test tests/e2e/turkish.spec.ts --workers=1
```

The test copies the app into a temporary directory with `isolatedApp`, removes external-service credentials, seeds labeled local fixtures, starts its own random localhost port, and deletes the directory afterward. It opens Home → PUBG Mobile → companion (Service tab, localized unit), checks the Turkish chat-options menu without sending a message or blocking anyone, then opens order review. It returns through Me → Wallet → Settings → Language (capturing the 3-language picker), switches to Arabic (capturing the Arabic RTL Home screen), switches back to Turkish, captures Me, then uses a fresh signed-out context to select Türkçe through the welcome picker, open login and request a local verification code. It does not submit an order or call real payment, mail or OAuth services.

## Validation and dependencies

- `pnpm validate`: passed.
- `pnpm test:unit`: 27 files / 100 tests passed after the locale-narrowing follow-up.
- `pnpm test:integration -- --maxWorkers=2 --minWorkers=1` (equivalent direct Vitest invocation): 19 files / 73 tests passed; 2 files / 3 PostgreSQL tests skipped by existing environment gates. The unrestricted first run had three timing failures under concurrent local workloads; the bounded rerun passed without changing those tests.
- `pnpm lint`: warnings reduced from the inherited 432 limit to 431; the script limit is ratcheted accordingly.
- `pnpm build`: passed; the existing large-bundle warning remains.
- Chromium E2E: all 20 tests passed locally with one worker, including the preference-migration and three-language ID-label scenarios; final same-SHA CI results are recorded in the PR.
- Claude provides the UI re-review and QA for the follow-up under the owner's instruction. The previous Antigravity quota failure is historical evidence, not a completed QA result; no Antigravity retry is started.

The locale-narrowing follow-up adds `tests/unit/locale-preferences.spec.ts` and `tests/e2e/locale-preferences.spec.ts`; the new targeted browser matrix and Turkish capture walkthrough passed (3 tests), and the full unit suite passed 100 tests. `admin/HomeBannerManager.tsx` only drops the now-unreachable zh-CN label selector to remain compatible with the shared narrowed locale type; no admin workflow or permissions changed. Per the owner's later instruction, Claude performs QA while Antigravity quota is unavailable; no replacement QA or repeated Antigravity run is started. Final same-SHA CI/review results are recorded in PR #45.

After the UI fixes, Turkish walkthrough and welcome/login/Arabic-profile checks passed again. A concurrent local run of the Google-only check hit the existing Vite HMR port 24678 startup collision; an isolated rerun passed (including tr SDK/button locale), without changing application or test-harness rules.

Privacy and terms content is owned by [PR #40](https://github.com/sogeryou/Le3eb_Club/pull/40), which is still open. This branch does not copy its unmerged `legalCopy.ts` / `LegalPage.tsx` files or commits; validate Turkish legal navigation after that PR is integrated. Deployment, merging, main pushes, admin UI changes and product/auth/payment rule changes are outside this card.
