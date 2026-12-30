# Trilingual Content Wordlist Filter (`en`, `ar`, `tr`)

This document describes the server-side content wordlist filter for **English (`en`)**, **Arabic (`ar`)**, and **Turkish (`tr`)** text submissions.

> **Public-repo safety**: Production wordlists are **never** committed to this repository. Deployments load the wordlist from an external file configured via `CONTENT_WORDLIST_PATH`.

## Configuration

Set the `CONTENT_WORDLIST_PATH` environment variable to the path of a UTF-8 JSON file accessible by the backend process:

```bash
CONTENT_WORDLIST_PATH=/etc/le3eb/content-wordlist.json
```

### File Schema (Example with Placeholder Terms)

```json
{
  "version": 1,
  "updatedAt": "2026-12-30",
  "reviewed": true,
  "notes": "Managed by trust & safety ops outside git.",
  "en": ["badword_en_test", "mock phrase"],
  "ar": ["كلمة_اختبار"],
  "tr": ["yasak_ornek"]
}
```

- `en`, `ar`, `tr`: arrays of entries (default to `[]` if omitted). Single words and multi-word phrases are supported.
- An entry is either a string, matched as written, or an object `{ "term": "…", "inflect": true }`. A marked entry also matches the common endings of its language (see *Prefixes and endings* below). Marking is per term and is ignored for terms shorter than 4 letters.
- Optional metadata keys: `version` (positive integer), `updatedAt` (string), `reviewed` (boolean), `notes` (string). Unknown top-level keys are rejected.
- To update terms, edit the external JSON file and restart the backend process.

### Checking a file before it is deployed

```bash
pnpm run wordlist:check /path/to/content-wordlist.json
```

The three lists apply together to every text, whatever language it is written in. The check therefore reports:

- `REJECT`: a term that matches an everyday word of one of the other two languages (list in `scripts/content-wordlist-common-words.ts`). The command exits with code 1; remove the term.
- `REVIEW`: any other term of two or three letters, for a human decision. Add `--strict` to fail on these as well.

The output names terms, so run it where the file itself may be read.

### Startup Behavior & Fail Mode

Setting `CONTENT_WORDLIST_PATH` is what turns the filter on. In production (`NODE_ENV=production`) a configured file that cannot be used stops the server; in local and test runs the same problem is only a warning.

| Condition | Production | Local / test | Structured Log Event |
| --- | --- | --- | --- |
| `CONTENT_WORDLIST_PATH` unset or blank | Starts, filter off | Starts, filter off | `warn`: `content_wordlist_disabled` |
| Configured file does not exist or cannot be read | **Startup fails** with the path and the reason | Starts, filter off | `warn`: `content_wordlist_missing` |
| File has malformed JSON or an invalid schema | **Startup fails** with the path and the reason | Starts, filter off | `warn`: `content_wordlist_invalid` |
| File is valid with 0 usable terms | Starts, filter off | Starts, filter off | `warn`: `content_wordlist_empty` |
| File loaded with >= 1 usable terms | Filter on | Filter on | `info`: `content_wordlist_loaded` (counts only; terms are never logged) |

The startup error is a `ContentWordlistConfigError`. It names `CONTENT_WORDLIST_PATH`, the resolved path and what is wrong (not found, invalid JSON, or which keys fail the schema); file contents are never echoed.

**Deployment checklist**: provide the JSON file to the backend process, set `CONTENT_WORDLIST_PATH` to its path, run `pnpm run wordlist:check` on the file, and confirm `content_wordlist_loaded` with the expected counts in the startup log.

## Covered Surfaces & API Error Contract

All covered endpoints validate input **before** mutating storage, moving uploaded files, consuming registration tickets / email verification codes, or emitting notifications.

### Rejection Response

- **HTTP Status**: `422 Unprocessable Entity`
- **Error Code**: `CONTENT_WORDLIST_BLOCKED` (`CONTENT_WORDLIST_BLOCKED_CODE` in `shared/moderation.ts`)
- **Payload**:

```json
{
  "error": {
    "code": "CONTENT_WORDLIST_BLOCKED",
    "message": "Content contains prohibited language",
    "details": {
      "field": "content"
    }
  },
  "legacyError": "Content contains prohibited language"
}
```

The matched term, rule, and language are **never** included in the API response or public error message.

### Endpoint & `error.details.field` Matrix

| Surface | Endpoint(s) | Checked Field | `error.details.field` |
| --- | --- | --- | --- |
| Community Post (create) | `POST /api/community/posts` | `metadata.content` | `content` |
| Community Comment (create) | `POST /api/community/posts/:id/comments` | `content` | `content` |
| User Nickname (profile update) | `PATCH /api/profile/me` | `username` | `username` |
| User Bio (profile update) | `PATCH /api/profile/me` | `bio` | `bio` |
| Playlink Nickname (create/update) | `PUT /api/profile/me/playlinks/:gameId` | `nickname` | `nickname` |
| Playlink Style (create/update) | `PUT /api/profile/me/playlinks/:gameId` | `style` | `style` |
| Companion Application / Live Profile Edit (submit) | `POST /api/player/applications` (`FIRST_PLAYER`, `ADD_GAME`, `EDIT_GAME_PROFILE`) | `gameDetails.introduction` | `introduction` |
| Companion Application / Live Profile Edit (submit) | `POST /api/player/applications` (`FIRST_PLAYER`, `ADD_GAME`, `EDIT_GAME_PROFILE`) | `presentation.coverIntro` | `coverIntro` |
| Companion Application (submit) | `POST /api/player/applications` (`FIRST_PLAYER`, `ADD_GAME`, `EDIT_GAME_PROFILE`) | `gameDetails.style` | `style` |
| Companion Application, services submitted with it | `POST /api/player/applications` (`FIRST_PLAYER`, `ADD_GAME`) | `services[].name`, `services[].description` | `name`, `description` |
| Player Service (create) | `POST /api/player/games/:gameId/services` | `name`, `description` | `name`, `description` |
| Player Service (edit) | `PATCH /api/player/services/:serviceId` | `name`, `description` | `name`, `description` |
| Agency (create / resubmit) | `POST /api/agencies/applications`, `PUT /api/agencies/applications/:applicationId` | `name`, `intro` | `name`, `intro` |
| Agency (profile change) | `POST /api/agencies/:agencyId/profile-changes` | `name`, `intro` | `name`, `intro` |
| Order Review (written at completion or later) | `POST /api/reviews` | `content` | `content` |
| Companion Apply (direct/legacy submit) | `POST /api/companions/apply` | `intro` | `intro` |
| User Nickname (onboarding) | `POST /api/auth/welcome/complete` | `username` | `username` |
| User Nickname (dev/test registration) | `POST /api/auth/register` | `username` | `username` |
| User Nickname (email-code signup) | `POST /api/auth/email-code/login` (new user) | `username` | `username` |

Notes:
- Community posts are immutable after creation (`PATCH /api/community/posts/:id` returns `405 COMMUNITY_POST_IMMUTABLE`), and comments have no edit endpoint.
- On `PATCH /api/profile/me` and `PUT /api/profile/me/playlinks/:gameId`, validation is atomic: if either checked field is blocked, no changes are persisted.
- **Only text the request changes is checked.** On every edit route (profile, playlink, service, agency profile change, `EDIT_GAME_PROFILE`, legacy apply) a field sent back with its saved value is skipped, so text saved under an earlier wordlist never blocks an edit to something else. New submissions (`FIRST_PLAYER`, `ADD_GAME`, agency creation and resubmission, registration) check every listed field.
- To cover another field, add its name to `contentWordlistFields` in `shared/moderation.ts` and call `rejectIfWordlistBlocked(ctx, res, field, text, savedValue?)` after validation and before any write.
- **Order reviews**: a refused review creates no review record, so the buyer can correct the text and submit again for the same order; the rating is not stored either. The older keyword handling on `/api/reviews` still applies to text that passes.
- **Draft saves are NOT blocked**: `PUT /api/player/drafts/:draftId` allows users to save in-progress drafts freely; wordlist checks run only when submitting via `POST /api/player/applications` (leaving the draft intact if rejected).

### Explicitly Out of Scope

- **Draft Saves**: `PUT /api/player/drafts/:draftId` is intentionally unblocked so users can save work in progress before submission.
- **Private Chat (`IM`)**: `/api/conversations/:id/messages` is intentionally not filtered by this wordlist.
- **Existing Stored Content**: Stored posts, comments, nicknames, bios, playlinks, and approved companion profiles are never retroactively scanned or altered.

## Normalization & Matching Rules

Implementation lives in `backend/domain/contentWordlist.ts`:

- **Unicode & Invisible Characters**: Applies `NFKC` normalization and strips zero-width / format / soft-hyphen characters (`U+200B–U+200F`, `U+202A–U+202E`, `U+2060–U+206F`, `U+FEFF`, `U+00AD`, `U+034F`, `U+061C`, `U+180E`).
- **Case Folding**:
  - `en` / `ar` bucket uses standard folding (`İ -> i`, `I -> i`, strips stray combining dot `\u0307` and `\p{Mn}`).
  - `tr` bucket uses Turkish-aware folding (`İ -> i`, `I -> ı`, preserving dotless `ı` distinct from `i` so normal Turkish words like `sık` are not conflated with dotted-`i` terms).
- **Arabic Normalization**: Strips harakat/diacritics and tatweel (`ـ`), normalizes Alef variants (`أ إ آ ٱ -> ا`), Ya/Alef Maqsura (`ى ی -> ي`), Ta Marbuta (`ة -> ه`), Hamza carriers (`ؤ -> و`, `ئ -> ي`), and Farsi Kaf (`ک -> ك`).
- **Repeated Characters**: Uses run-length matching (`1` in term matches `1` or `>= 3`; `N >= 2` in term matches `>= N`), catching stretched evasions (`spaaaam`) while preserving normal double-letter words and preventing shorter single-letter words from false-positiving on double-letter terms.
- **Prefixes and endings** (whole words only; the obfuscation rules below are unchanged by them):
  - Arabic terms also match behind the article and its combinations with a conjunction or preposition (`ال`, `وال`, `فال`, `بال`, `كال`, `لل`, `ولل`, `فلل`, `وبال`, `فبال`, `وكال`) when the term has at least 3 letters, and behind a bare `و` / `ف` when it has at least 4. No marking is needed.
  - Turkish terms marked `inflect` also match with a plural ending (`-lar`, `-ler`), a possessive or person ending, or both.
  - English terms marked `inflect` also match with `-s` / `-es`.
  - A marked term shorter than 4 letters is matched as written only; unmarked terms never take endings. In a phrase the Arabic prefix may precede any word and a marked ending may follow the last word.
- **Separators & Word Boundaries**: Token-boundary matching prevents substring false positives (Scunthorpe problem) while catching punctuation-obfuscated tokens (`s.p.a.m`, `s-p-a-m`) and space-separated single letters (`s p a m`).
