# Frontend testing

Tests for the web app (`frontend/`), all written in plain JavaScript. They run against the app in mock mode, so no database or blockchain is needed.

| Folder | Type | Status | Result |
|---|---|---|---|
| `unit/` | Automated unit tests (Vitest) | Done | 13 passed, 0 failed |
| `security/` | Automated security checks (Playwright) | Done | 10 passed, 0 failed |
| `workflow/` | Manual checklists with screenshots | In progress | 2 bugs found by hand and fixed, checklists not finished yet |

**Total automated: 23 passed, 0 failed.**

## Open problems (to fix later)
None at the moment.

## Problems found and fixed
1. **Sign-up accepted `abc@gmail`**, an email with no ending like `.com`. Fixed on 2026-11-29. Details in `security/README.md`.
2. **An existing person was asked to set a new password** when invited to a second project (found by manual testing). Now they only enter their current password. Details in `workflow/README.md`.
3. **The proposal date pickers allowed past dates** (found by manual testing). Past dates are now disabled. Details in `workflow/README.md`.

## How to run
From this folder, after `npm install` (and `npx playwright install chromium` the first time):

- `npm run test:unit`
- `npm run test:security`

Each subfolder has its own README with the full list of tests and results.
