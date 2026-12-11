# Turkish web implementation plan

Goal: make Turkish a complete web locale while preserving Arabic direction and business rules.

1. Add regression tests for explicit dictionary parity, Turkish casing, formatting, and mail copy; observe the baseline failures.
2. Translate all English message keys explicitly, retain existing other-language coverage, and extend source labels and bilingual copy through the i18n layer.
3. Pass locale through welcome authentication, Google button configuration, and verification mail; test with mocks only.
4. Use locale-aware casing for display/search and Intl formatting without changing identifiers, amounts, or persistence.
5. Run validate, lint, unit, integration, E2E and build; capture seven Chromium screens with disposable fixtures.
6. Open one PR, request Claude UI review and Antigravity QA, resolve findings and CI failures without merging.

Legal copy is owned by the parallel release card. Do not duplicate its unmerged files or commits; report the integration dependency.
