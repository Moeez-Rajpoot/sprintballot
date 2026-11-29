# Frontend workflow tests

**Type of test:** manual workflow testing. A person follows the app in the browser, step by step, and takes screenshots as evidence.

**Status:** manual testing has started. The written checklists and the screenshots are not finished yet.

## Planned checklists

1. Login and logout
2. Sign up and verify the email code
3. Create a project
4. Add backlog items
5. Create a proposal, vote, close, finalise and see the sprint plan
6. Invite a team member

## How it is done
Follow each checklist in the browser, mark each step Pass or Fail, and save the screenshots for that checklist in `screenshots/`.

## Problems found by manual testing (both fixed)

These two bugs were found by hand while testing the workflows, and then fixed in the code.

### 1. A person who already had an account was asked to set a new password (FIXED)
- **Found during:** inviting a team member (checklist 6).
- **What happened:** a Project Manager invited a person, and the person got the email and set a password. When the Project Manager invited the same person to a second project, the invitation page again showed "set your password", although the person already had an account.
- **What it should do:** an existing person should only enter their current password, and then join the new project.
- **The fix:** the invitation page now checks whether the person already has an account. If so, it asks for the current password only (`app/accept-invite/page.tsx`). The back end already supported this.
- **Automated check:** the back end test `api/invitations.test.js` → "lets a person who already has an account join with their existing password" and the security test "does not add somebody to a project when the invitation link is used with a wrong password" cover the back end side.
- **To re-check by hand:** invite the same email to a second project and confirm that only a password box is shown (no "repeat password").

### 2. The proposal date pickers allowed past dates (FIXED)
- **Found during:** creating a proposal (checklist 5).
- **What happened:** when the Project Manager chose the start date and the end date of a proposal, the calendar also let them pick dates that had already passed.
- **What it should do:** past dates cannot be chosen, for both the start and the end.
- **The fix:** the start and end date fields now have a minimum date (`components/ProposalForm.tsx`), so past dates are disabled. The end date also cannot be earlier than the start.
- **Automated check:** none yet. To re-check by hand, open the date picker for both fields and confirm that past dates cannot be selected.

## Results
The pass and fail result for each checklist will be added here when the checklists are finished.
