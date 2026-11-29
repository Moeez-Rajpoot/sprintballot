# Frontend security tests

**Type of test:** basic security checks, automated with Playwright (a real browser clicks through the app). The app runs in mock mode on port 3100, so no database or blockchain is needed. We try bad input and unauthorised access and check that the app refuses them.

**How to run:** `npm run test:security` (from `Testing/frontend/`, takes about 40 seconds)

**Last run:** 2026-11-29 → **10 passed, 0 failed**. One failure found earlier was fixed, see below.

## What we tested

| File | Tests | Result | What it checks |
|---|---|---|---|
| `email-and-password.spec.js` | 3 | All passed (after the fix) | Sign-up refuses 4 bad emails (including `abc@gmail`) and a short password. One control test checks that good details still work. |
| `login-errors.spec.js` | 2 | All passed | A wrong password and an unknown email are refused with the same message (nothing is given away). SQL-style text as a password is refused. |
| `script-injection.spec.js` | 2 | All passed | A `<script>` tag as a project name and a broken-image attack as a backlog title show as plain text and never run. |
| `protected-pages.spec.js` | 3 | All passed | A private page sends you to login and shows no data. After log out, the Back button does not show private data. The "next" address cannot send you to another website. |

## Errors found

### 1. Sign-up accepted `abc@gmail` (FOUND, then FIXED on 2026-11-29)
- **Test:** `email-and-password.spec.js` → sign-up refuses bad emails
- **What happened:** the sign-up went through and moved on to the verification page, with an email that has no `.com` or other ending.
- **Why:** the only check is the browser's own email box, which accepts any text with an `@`. The app adds no stricter check.
- **The fix:** a new check (`frontend/src/lib/email.ts`) requires a dot and an ending of 2 or more letters after the `@`. It is used on the sign-up form, the invite form on the Team page and the mock API. A message now says "Please enter a valid email address, for example name@example.com."
- **Backend:** already refused `abc@gmail`, so it needed no change. The login form was left alone on purpose, so nobody with an existing account is locked out.
- **Result after the fix:** the test passes. The check also has its own unit tests in `unit/email.test.js`.

## Note about how the tests were written
Our first run passed everything, but the "bad input" tests looked at the page too early and could pass for the wrong reason. We added a short wait before those checks, and the second run then found the `abc@gmail` bug above.

## Not covered
Brute-force and rate limiting, penetration testing and dependency scanning are outside the scope of this basic prototype. Backend security checks (tokens, access between projects, stored passwords) are in `Testing/backend/`.
