# Backend security tests

**Type of test:** basic security checks (Vitest). We send bad, fake and tricky requests to the real back end (with the separate `sprintballot_test` database) and check that it refuses them and gives nothing away.

**How to run:** `npm run test:security` (from `Testing/backend/`). PostgreSQL must be running on port 5433.

**Last run:** 2026-11-29 → **10 passed, 0 failed** (about 10 seconds)

## What we tested

| File | Tests | Result | What it checks |
|---|---|---|---|
| `login-required.test.js` | 2 | All passed | 12 private addresses (one of each kind) refuse a request with no token (401). Fake tokens are refused: not a token, changed by one character, wrong secret, expired, "alg: none", a person who does not exist, and the wrong kind of header. A real token still works. |
| `access-control.test.js` | 3 | All passed | A stranger (logged in, not in the project) gets 404 for everything, cannot change anything, and the data stays as it was. A Team Member can read but gets 403 for every change. A stolen invitation link does not work with a wrong password. |
| `bad-input-and-leaks.test.js` | 5 | All passed | No password, hash or invitation link in any answer, and a wrong password and an unknown email give the same answer. SQL-style text, script text and strange ids are treated as plain text. Broken JSON gives 400 and a huge body gives 413. A sign-up cannot confirm itself, and the email code locks after 5 wrong guesses. Only our own web site is allowed by CORS, and the dev mailbox is hidden in production mode. |

## Errors found
None. Everything passed.

## Things to know (not failures)
- **The dev mailbox is open without a login while the back end is not in production mode.** It shows the verification codes and invitation links. This is on purpose for the demo, and it is hidden in production mode (tested). Never run the back end in a public place without `NODE_ENV=production`.
- **Unknown addresses give 401 to people who are not logged in**, not 404. That is good for security, because strangers learn nothing about what exists.

## Not covered
Brute-force protection on the login (rate limiting), penetration testing and dependency scanning are outside the scope of this basic prototype.
