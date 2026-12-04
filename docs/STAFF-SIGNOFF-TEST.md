# Staff Sign-Off Test (the brief's handoff requirement)

**Written for: you, as the observer, and a friend or family member who is not a developer.** The brief says: "Before sign-off, an SRCA staff member with no developer help publishes an update, approves a field entry, and exports the CRM." We cannot use an SR&C staff member this week, so we stand in with someone who has never seen the system and is comfortable with a web browser. It takes about 20 minutes.

## Before they arrive (5 minutes)
- [ ] Sign in as an admin. Open **Admin → Users → Add User** and make a temporary account for the tester with the role **Admin** (only admins can export the CRM). Use an email they can open, and give them a password. They will set up the authenticator app on their own phone as part of the test, so they must bring it.
- [ ] Make sure there is **one pending field entry** to approve: record one in the field app (see `docs/DEMO-RUN-SHEET.md`), so Field Review has an entry waiting.
- [ ] Make sure there is **at least one contact** in the CRM (the demo inquiry does).
- [ ] Open `docs/admin-guide.md` on a laptop screen or print it. **That guide is all the help they get.**
- [ ] Decide your one rule: **you do not touch the keyboard, and you do not explain where things are.** You only say "try the guide" and write down where they got stuck.

## The three tasks (read them aloud; do not demonstrate)
Give them the laptop, the admin guide and a timer.

1. ~~**Publish an update to a public page.**~~ **Removed on 2026-12-03:** the Page Text editor is no longer part of the site, so this task is not run. The test is now two tasks. (First run, 2026-12-03: both completed alone in about 10 minutes.)
2. **Approve a field entry.** "A field worker sent in a visit. Check it and approve it." *(Admin guide section 11.)* Success: the entry says Approved and the project's reviewed-entry count on the Our Work page goes up.
3. **Export the CRM to a spreadsheet.** "Get a spreadsheet of everyone in the CRM." *(Admin guide section 10.)* Success: a file named `srca-crm-<date>.csv` downloads.

## What to write down (this is the evidence)
| | Task 1: publish | Task 2: approve | Task 3: export |
|---|---|---|---|
| Finished alone? (yes / only after a hint) | | | |
| Minutes it took | | | |
| Where they got stuck or hesitated | | | |
| What they said out loud | | | |
| What we should change (a label, a button, a sentence in the guide) | | | |

## After
- [ ] **Fix the one or two things that tripped them up** (a clearer label in the guide, or a button name). Small fixes are the point of the test, and they make a good pitch story.
- [ ] **Delete the tester's account** (Admin → Users) and ask them to remove the code from their authenticator app.
- [ ] **Write the result in three sentences** and put them in the pitch ("How SR&C takes over" slide), the handoff and the AI disclosure statement. For example: "On [date], [a friend with no technical background] completed all three tasks using only the admin guide, in [N] minutes. They hesitated at [X]; we changed [Y]."
- [ ] Tick the box on `docs/TEAM-STATUS.md`.

## Be honest in the pitch
Say it was a stand-in tester, not SR&C staff, and that SR&C's own staff should repeat it at handoff. That is accurate, and judges will respect it more than a claim that SR&C did it.
