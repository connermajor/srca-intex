# AI Disclosure Log

INTEX requires a statement of what we used AI for and what we did ourselves. Add one line per meaningful use, as it happens. At submission we turn this into the final statement.

| Date | Who | Tool | What it was used for | What we did ourselves (review, tests, decisions) |
|---|---|---|---|---|
| 2026-11-30 | Conner | Claude Code | Planned the project and created the starter repo from an earlier course project's Express/PostgreSQL skeleton | Chose the stack, reviewed the code, ran the tests |
| 2026-11-30 | Conner | Claude Code | Drafted the build-vs-buy comparison, threat model and privacy policy | Chose the recommendations, will have SRCA's contacts fill in the brackets, reviewed for accuracy against what is actually built |
| 2026-11-30 | Conner | Claude Code | Wrote the first version of the offline field app (local database, photo compression, sync with retries, service worker) and its browser test | Chose the design, reviewed the code, ran the test, will test on a real Android phone |
| 2026-11-30 | Conner | Claude Code | Wrote the staff roles, authenticator-app sign in, recovery codes, audit log, and their tests | Chose the design (two steps, three roles, encrypted secrets), reviewed the code, ran the tests and looked at every screen in Chrome |
| 2026-11-30 | Conner | Claude Code | Wrote the CloudFormation network template (extra credit) and tests that guard the address-range rule | Chose the design, will deploy it ourselves and confirm it builds the stack, reviewed the code |
| 2026-11-30 | Conner | Claude Code | Wrote the AWS setup guide (docs/is404) and the DATABASE_INIT=off switch, and found the row-level-security problem with a restricted database role | Chose the architecture, will run every AWS step ourselves, reviewed the code, ran the tests |
| 2026-11-30 | Conner | Claude Code | Wrote the work log and the Trello sprint backlog (card text, points, checklists) | Chose the priorities, will re-estimate and assign cards with the team |
| 2026-11-30 | Conner | Claude Code | Designed the logo and brand guide, built the public pages, and added automated accessibility checks | Chose the direction, will have SRCA review the logo and wording, reviewed every page in Chrome |
| 2026-11-30 | Conner | Claude Code | Wrote the local setup guide, fixed a .gitignore rule that hid .env.example, and tested the guide from a fresh clone | Ran the steps ourselves; teammates will confirm it works on their machines |
| 2026-11-30 | Conner | Claude Code | Drafted wording for the problem and solution matrix as suggestions for Sharon | Sharon owns and edits the real matrix in FigJam |
| 2026-11-30 | Conner | Claude Code | Drafted the pitch deck skeleton, speaker notes, outline, and the judge Q&A prep | Chose the story and demos; the team will fill the red placeholders from what is really built and rehearse it |
| 2026-11-30 | Conner | Claude Code | Wrote the admin guide and runbook, and applied the Title Case rule to headings and buttons | Chose what to include; a staff member with no developer help must test the guide before sign-off |
| 2026-11-30 | Conner | Claude Code | Wrote the inquiry validation and spam checks, business-day math, safe CSV export, mail sender with SES, and email templates, with tests | Chose the rules from the brief, reviewed the emails as rendered, ran the tests |
| 2026-11-30 | Conner | Claude Code | Wrote the exchange-rate API client and the staff dashboard numbers, with tests | Chose the service and the metrics, read its usage rules, checked the live result in Chrome |
| 2026-11-30 | Conner | Claude Code | Wrote the PowerShell deploy script for the network stack and its tests against a fake AWS tool | Chose the safety rules (show the account, ask first, one stack only); will run it myself with my own AWS sign-in |
| 2026-11-30 | Conner | Claude Code | Drafted the IS 404 handoff document, architecture diagram and PDF builder, and the AI disclosure statement | Chose what to claim; the team fills each blank from the real environment and from their own work, and verifies every claim before submitting |
| 2026-11-30 | Conner | Claude Code | Added a safe return-to-page after sign-in and a field-app sign-in link; ran a dependency audit, a secret scan and Lighthouse | Chose the checks, reviewed results, will confirm on a real phone |
