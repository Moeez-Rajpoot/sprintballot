# Backend unit tests

**Type of test:** automated unit tests (Vitest). Each test gives one small piece of back end code some inputs and checks the answers. No server and no database are needed.

**How to run:** `npm run test:unit` (from `Testing/backend/`)

**Last run:** 2026-11-29 → **12 passed, 0 failed** (about 2 seconds)

## What we tested

| File | Tests | Result | What it checks |
|---|---|---|---|
| `tokens.test.js` | 4 | All passed | Invitation tokens (64 hex characters, always different, stored as a hash), 6-digit email codes, and login tokens. Fake, changed, expired, unsigned ("alg: none") and wrong-secret tokens are all refused. |
| `passwords.test.js` | 1 | All passed | A password is stored only as a bcrypt hash, the right password is accepted, a wrong one is refused, and the same password gives a different hash each time. |
| `validate.test.js` | 4 | All passed | The email rule (including `abc@gmail`), the password and text rules, extra fields in a sign-up are ignored, and bad ids become 404. |
| `resultHash.test.js` | 1 | All passed | The result hash of a vote is the same for the same numbers, and any change in the numbers changes it. |
| `errorHandler.test.js` | 2 | All passed | Errors we threw on purpose keep their shape, and an unexpected crash does not show technical details to the outside. |

## Errors found
None. Everything passed.
