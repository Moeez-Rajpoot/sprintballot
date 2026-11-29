# Frontend unit tests

**Type of test:** automated unit tests (Vitest). Each test gives one small piece of code some inputs and checks the answers. No browser, no server needed.

**How to run:** `npm run test:unit` (from `Testing/frontend/`)

**Last run:** 2026-11-29 → **13 passed, 0 failed** (about 2 seconds)

## What we tested

| File | Tests | Result | What it checks |
|---|---|---|---|
| `format.test.js` | 4 | All passed | Shortening wallet addresses, readable durations (never negative), date conversions that lose nothing, vote counts in the order of the candidates |
| `errors.test.js` | 2 | All passed | An API error shows the sentence of the server. A rejected wallet request and a smart contract error turn into one plain sentence. |
| `capacityHint.test.js` | 3 | All passed | The sprint-capacity hint: no hint when there is nothing to say, a warning when the items are too small, and how many picks a voter needs |
| `components.test.jsx` | 2 | All passed | The status badge shows a friendly name. The "are you sure?" dialog calls the right function for Confirm and for Cancel. |
| `email.test.js` | 2 | All passed | The new email check: good emails are accepted, and 8 bad ones (including `abc@gmail`) are refused |

## Errors found
None. Everything passed.

## Not covered
Pages and full user journeys are not unit tested. They are covered by the security tests and the manual workflow checklists.
