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
| 2026-12-01 | Heber | Claude Code | Restyled the public and admin site after getdesign.md's Oura style analysis (paper background, thin serif headings, pill buttons, soft cards, dark bands) | Chose the direction, kept WCAG AA contrast where the spec's colors fell short, reviewed the pages locally |
| 2026-12-01 | Heber | Claude Code | Wrote the design system (brand/DESIGN.md and the tokens in site.css), moved the palette to ocean blue, sun yellow, tan and black, rebuilt the home hero, and added placeholder Unsplash photos through one photos file | Chose the colors and direction, picked the placeholder photos, will replace them with SRCA's own; ran the accessibility and page-weight checks |
| 2026-12-01 | Heber | Claude Code | Rewrote the home page "How We Work" band and the Job Creation page to lead with local teams, checked results and the jobs SRCA creates, replacing the earlier microloan story | Decided the message, checked the wording against what SRCA told us, ran the tests |
