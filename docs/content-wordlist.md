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

- `en`, `ar`, `tr`: arrays of strings (default to `[]` if omitted). Single words and multi-word phrases are supported.
- Optional metadata keys: `version` (positive integer), `updatedAt` (string), `reviewed` (boolean), `notes` (string). Unknown top-level keys are rejected.
- To update terms, edit the external JSON file and restart the backend process.

### Startup Behavior & Fail Mode

| Condition | Startup Behavior | Structured Log Event |
| --- | --- | --- |
| `CONTENT_WORDLIST_PATH` unset or blank | Starts with empty filter (pass-through) | `warn`: `content_wordlist_disabled` |
| Configured file does not exist (`ENOENT`) | Starts with empty filter (pass-through) | `warn`: `content_wordlist_missing` |
| File is valid JSON/schema with 0 usable terms | Starts with empty filter (pass-through) | `warn`: `content_wordlist_empty` |
| File has malformed JSON or invalid schema | **Fails fast** (`ContentWordlistConfigError`, no file content echoed) | Process exits before accepting traffic |
| File loaded with >= 1 usable terms | Active filter enabled | `info`: `content_wordlist_loaded` (counts only; terms are never logged) |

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
| Companion Apply (direct/legacy submit) | `POST /api/companions/apply` | `intro` | `intro` |
| User Nickname (onboarding) | `POST /api/auth/welcome/complete` | `username` | `username` |
| User Nickname (dev/test registration) | `POST /api/auth/register` | `username` | `username` |
| User Nickname (email-code signup) | `POST /api/auth/email-code/login` (new user) | `username` | `username` |

Notes:
- Community posts are immutable after creation (`PATCH /api/community/posts/:id` returns `405 COMMUNITY_POST_IMMUTABLE`), and comments have no edit endpoint.
- On `PATCH /api/profile/me` and `PUT /api/profile/me/playlinks/:gameId`, validation is atomic: if either checked field is blocked, no changes are persisted. Unmodified fields are not retroactively scanned.
- **Draft saves are NOT blocked**: `PUT /api/player/drafts/:draftId` allows users to save in-progress drafts freely; wordlist checks run only when submitting via `POST /api/player/applications` (leaving the draft intact if rejected).

### Explicitly Out of Scope

- **Draft Saves**: `PUT /api/player/drafts/:draftId` is intentionally unblocked so users can save work in progress before submission.
- **Private Chat (`IM`)**: `/api/conversations/:id/messages` is intentionally not filtered by this wordlist.
- **Order Reviews**: `/api/reviews` retains its existing moderation flow untouched.
- **Existing Stored Content**: Stored posts, comments, nicknames, bios, playlinks, and approved companion profiles are never retroactively scanned or altered.

## Normalization & Matching Rules

Implementation lives in `backend/domain/contentWordlist.ts`:

- **Unicode & Invisible Characters**: Applies `NFKC` normalization and strips zero-width / format / soft-hyphen characters (`U+200B–U+200F`, `U+202A–U+202E`, `U+2060–U+206F`, `U+FEFF`, `U+00AD`, `U+034F`, `U+061C`, `U+180E`).
- **Case Folding**:
  - `en` / `ar` bucket uses standard folding (`İ -> i`, `I -> i`, strips stray combining dot `\u0307` and `\p{Mn}`).
  - `tr` bucket uses Turkish-aware folding (`İ -> i`, `I -> ı`, preserving dotless `ı` distinct from `i` so normal Turkish words like `sık` are not conflated with dotted-`i` terms).
- **Arabic Normalization**: Strips harakat/diacritics and tatweel (`ـ`), normalizes Alef variants (`أ إ آ ٱ -> ا`), Ya/Alef Maqsura (`ى ی -> ي`), Ta Marbuta (`ة -> ه`), Hamza carriers (`ؤ -> و`, `ئ -> ي`), and Farsi Kaf (`ک -> ك`).
- **Repeated Characters**: Uses run-length matching (`1` in term matches `1` or `>= 3`; `N >= 2` in term matches `>= N`), catching stretched evasions (`spaaaam`) while preserving normal double-letter words and preventing shorter single-letter words from false-positiving on double-letter terms.
- **Separators & Word Boundaries**: Token-boundary matching prevents substring false positives (Scunthorpe problem) while catching punctuation-obfuscated tokens (`s.p.a.m`, `s-p-a-m`) and space-separated single letters (`s p a m`).
