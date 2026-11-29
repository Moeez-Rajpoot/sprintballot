# SprintBallot testing record

One page that keeps track of every test we did, what passed and what failed. Each folder has its own README with the details.

Only basic testing, because this is a prototype: unit tests, security checks and workflow checks. Each test checks one clear idea, so the whole set is small enough to explain.

| Part | Unit tests | Security checks | Workflow checks | Status |
|---|---|---|---|---|
| `frontend/` | 13 passed, 0 failed | 10 passed, 0 failed | manual, in progress (2 bugs found and fixed) | In progress |
| `backend/` | 12 passed, 0 failed | 10 passed, 0 failed | 13 passed, 0 failed (automated API workflows) | Done |
| `contract/` | 9 passed, 0 failed | 4 passed, 0 failed | 2 passed, 0 failed (full proposal lifecycle) | Done |
| `logic/` | 11 passed, 0 failed | not needed (no users or network) | 2 passed, 0 failed (ballots to sprint plan) | Done |
| `system/` (the whole system together) | not applicable | 4 passed, 0 failed | 5 passed, 0 failed (API and blockchain) and 5 passed, 0 failed (real Chrome, with 33 screenshots) | Done |

**Total automated: 100 tests, 100 passed, 0 failed.**

Last updated: 2026-11-29

## Open problems (to fix later)

None at the moment.

## Problems found and fixed

| # | Where | Problem | Fixed on | Details |
|---|---|---|---|---|
| 1 | Frontend, sign-up | `abc@gmail` (an email with no `.com` or other ending) was accepted | 2026-11-29 | `frontend/security/README.md` |
| 2 | Frontend, invitations (found by manual testing) | A person who already had an account was asked to set a new password when invited to a second project. Now they only enter their current password. | 2026-11-29 | `frontend/workflow/README.md` |
| 3 | Frontend, proposal dates (found by manual testing) | The start and end date pickers allowed dates in the past. Past dates are now disabled. | 2026-11-29 | `frontend/workflow/README.md` |

Problems 2 and 3 were found by hand, by following the workflows in the browser, and fixed in the code. Problem 2 is also covered on the back end side by automated tests. Problem 3 has no automated check yet.

## What the test types mean
- **Unit test:** checks one small piece of code with a few inputs. Fast, and needs nothing else running.
- **Security check:** tries bad input or unauthorised access (wrong emails, wrong passwords, script injection, private pages) and checks the app refuses it.
- **Workflow check:** follows a real user journey from start to end, like creating a project and voting. The frontend ones are done by hand with screenshots as evidence. The other parts are automated.
