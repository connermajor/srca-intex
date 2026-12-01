# Team Plan: SRCA INTEX

The working plan for the team (Sharon, Carlos, Heber, Conner). It lives in the repo so everyone sees the same version. Update it when something changes; do not keep a private copy.

*Last updated: Mon 2026-11-30, late evening.*

## The Dates

| When | What |
|---|---|
| Mon 11/30, 11:59 PM | IS 401 Monday PNG (FigJam section and the first half of the problem/solution matrix), board links |
| Tue 12/1, 11:59 PM | IS 401 Tuesday PNG |
| Wed 12/2, 11:59 PM | IS 401 Wednesday PNG |
| **Thu 12/3, 11:59 PM** | **Everything due:** live URL, IS 402 Excel file, IS 403 zipped code, IS 404 handoff PDF, AI disclosure statement, IS 401 Thursday PNG (with the second half of the matrix and total time worked) |
| Fri 12/4, 11:30 AM | KPMG lunch (W408/410) |
| Fri 12/4, your time slot | 40 minutes with the judges: 20 minutes of pitch and demo, 5 Q&A, then feedback |
| Fri 12/4, 11:59 PM | Peer evaluations |

The separate "Anyone, Anywhere" service-project pitch (Solomon Connections) is already submitted.

## Roles

| Person | Role this week |
|---|---|
| Sharon | Product Owner (also builds). Owns priorities, the problem/solution matrix, the daily FigJam PNGs, and the client's voice |
| Carlos | Scrum Master (also builds). Owns the Trello board, one burndown, one-card time tracking, and the Thursday time total |
| Heber | IS 402 data model: the normalization steps in Excel, the ERD, and `database/schema.sql`. Owner of the schema files |
| Conner | AWS environment (IS 404), the core app and admin login, the field app |

Everyone also writes their own lines in `AI-DISCLOSURE.md`, and everyone must be able to explain any part of the system on Friday.

## Where We Are (Mon Evening)

| Piece | State |
|---|---|
| Repo, CI, protected `main`, PR template | Done |
| Starter app (Express, EJS, PostgreSQL, login, admin screens) | Done |
| Field app (offline queue, photo shrinking, safe retries, browser test) | Built and merged (PR #1). Server routes wait on the schema |
| AWS setup guide and least-privilege database role | Merged (PR #2). Not yet run in AWS |
| CloudFormation template (extra credit) | Merged (PR #3). Still has to be deployed once as proof |
| Admin login: roles, authenticator-app sign-in, recovery codes, audit log | Built and merged (PR #4). Please scan the QR code with a real phone once |
| Build vs. buy, threat model, privacy policy | Drafts, merged (PR #5). Need a read-through by everyone |
| Data model (IS 402) | Heber, in progress. **Everything below that stores data waits on this** |
| Logo and brand (logo files, palette, fonts, photo guidance) | Built and merged. **Open question: is the logo on the kickoff title slide official?** |
| Public pages: Home, About, Our Work (3 pillars), Accountability, Privacy | Built and merged. Automated accessibility check passes (WCAG 2.2 AA) on every page |
| Pitch deck skeleton (15 slides, 20 minutes, speaker notes), outline, and judge Q&A prep | Drafted and merged. Red [FILL] items wait on features and numbers that do not exist yet |
| Admin guide and runbook (handoff documents) | First drafts for what exists today, merged. Publishing, field-entry approval, and CRM export steps are added when those screens exist |
| Inquiry form rules, spam checks, 5-business-day math, safe CSV export, email sender and templates (no database needed) | Built and merged. The form page, route, and CRM screens wait on the schema (see `docs/inquiry-and-email.md`) |
| Staff dashboard numbers and the external API call (exchange rate) | Built and merged. Meets two IS 403 requirements |
| IS 404 handoff PDF (pre-written, with architecture diagram and a build script) and the AI disclosure statement draft | Drafted, in an open PR. Blanks wait on the deployed environment and on each teammate's own words |
| Get Involved, Contact, Our Businesses, Impact Map, University Project Board | Not started (need the schema and content from SRCA, see `docs/content-needed.md`) |
| Inquiry form and CRM, content editing, AI features, public results, impact map | Not started (need the schema) |

## What To Build, In Order

**Tier 1, must ship (graded in every class):**
1. Schema v1 merged (Heber)
2. Public pages with content from the database (home, about, our work, our businesses, accountability, get involved, contact, privacy)
3. Inquiry form into the CRM list with statuses and notes
4. Field entries from the phone into an admin review queue, and approved entries into the public results
5. Logo and brand
6. Deployed on Elastic Beanstalk with HTTPS and a custom hostname
7. Handoff documents, AI disclosure, Excel and ERD, code zip

**Tier 2, should ship:** draft and publish with version history, consent withdrawal, AI triage and draft replies, CSV export (admins only, logged), impact map, university project board, the 5-business-day "no response" flag.

**Tier 3, stretch (call out honestly as known gaps):** AI donor updates, the Pijin toggle, a shared rate limiter, multi-AZ database.

## Next Tasks (Strawman: Take One, Say So in Slack)

| Task | Who | Needs |
|---|---|---|
| Read the merged docs and tell Conner what is wrong or missing; scan the sign-in QR code with your own phone to test it | Sharon, Carlos, Heber | Nothing |
| Schema v1 | Heber | Nothing. Keep the `users`, `user_role`, `mfa_*` and `audit_log` names from the migration in PR #4, and do not turn row-level security back on |
| Problem/solution matrix, daily PNGs | Sharon | Nothing |
| Trello board, burndown, time tracking | Carlos | Nothing |
| Research notes: phones and data in Honiara, history, WWII heritage (see `docs/is401/faculty-notes-2026-11-30.md`) | Sharon, Carlos | Nothing |
| Review the brand and the public pages (read `brand/BRAND.md`, look at every page on a phone), and ask the TA the open questions in `docs/content-needed.md` | Sharon, Carlos | Brand PR |
| Build AWS with the scripts, in order: `deploy-network.ps1`, `aws-10-iam.ps1`, `aws-20-bucket-and-secrets.ps1`, `aws-30-database.ps1`, then the CloudShell database setup (AWS guide, "The Fast Path"). Screenshot the CloudFormation stack | Conner | The script is tested against a fake AWS only; this is its first real run |
| Build the AWS environment from the guide | Conner | Schema for the final steps |
| Inquiry form, CRM list, staff notifications | Conner | Schema |
| Server routes for the field app (`docs/field-api.md`) | Conner | Schema |

## Day-by-Day

**Tue 12/1:** schema v1 merged. Public pages and the inquiry form talk to the database. Network and database built in AWS. Logo and brand drafted.

**Wed 12/2:** field sync endpoint and photo storage, admin review queue, results from approved entries. CRM statuses and the overdue flag. AI triage prototype and the 30-inquiry accuracy test. First real deploy to Beanstalk with HTTPS. Run the airplane-mode test on a real phone.

**Thu 12/3 (feature freeze at noon):** accessibility pass, backup and one restore test, audit log checked, email authentication checked, handoff documents, cost estimate, AI disclosure, Excel and ERD final, code zip. Fresh-clone test. Staff rehearsal: someone who did not build it publishes an update, approves a field entry, and exports the CRM. Submit before 11:59 PM.

**Fri 12/4:** rehearse the 20-minute pitch and demo. Every member explains any part. Submit peer evaluations.

## Rules That Keep Us Fast

- One branch and one pull request per Trello card. Small and often. Squash-merge into `main`. No direct pushes to `main`.
- Heber owns `database/schema.sql` and `db/migrations/`. Everyone else asks for schema changes through a pull request to those files.
- Never put a password, key, or authenticator code in chat, a screenshot, the repository, or an AI tool.
- Only a person touches the AWS console and credentials.
- Anything used in the Solomon Islands stays under 1 MB and works on slow 3G and offline.
- If you use AI, add a line to `AI-DISCLOSURE.md`.

## Open Questions

1. Can we add email DNS records (TXT, CNAME, MX) under our name on the IS 404 domain site? If not, email authentication uses a subdomain of a team member's own domain for the demo.
2. Which AI service for inquiry triage and draft replies, what does it cost, and what happens when it is down?
3. Where does the impact map get its coordinates (project locations only, or each business)?

## Where Everything Is

See `docs/README.md` for the index of every document.
