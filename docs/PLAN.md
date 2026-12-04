# Team Plan: SR&C INTEX

The working plan for the team (Sharon, Carlos, Heber, Conner). Carlos was never able to take part, so the tasks listed under his name below were done by the rest of the team; Heber is the Scrum Master. It lives in the repo so everyone sees the same version. Update it when something changes; do not keep a private copy.

*Last updated: Wed 2026-12-02, afternoon.*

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

## Where We Are (Wed 2026-12-02, Afternoon)

**The site is live at https://www.solomonrise-care.org** (HTTPS, two servers in two zones, a private PostgreSQL database, secrets from Secrets Manager). It was last deployed Wed 12/2 and was Green.

| Piece | State |
|---|---|
| Repo, CI, protected `main`, PR template, 148 automated tests | Done |
| AWS environment: network (CloudFormation, extra credit), roles, photo bucket, secrets, database with all tables, two web servers behind a load balancer | **Live and Green.** Built from scripts in `infra/`, all run against the real account |
| HTTPS, custom domain `www.solomonrise-care.org`, HTTP redirects to HTTPS, bare domain redirects to `www` | **Live** (Heber and Conner, #36). Settings also kept in `.ebextensions/https.config` |
| Field app (offline queue, photo shrinking, safe retries, installable app) | **Built, deployed, tested in real Chrome in airplane mode against the real server and database.** Not yet tested on a real phone |
| Field sync routes: entries and photos saved exactly once, checked on the server, photos to S3 | **Done** (#29) |
| Field review queue: staff approve or reject entries; only approved entries count | **Done** (#32). Approval is what puts an entry on the public map |
| Admin login: roles, authenticator-app sign-in, recovery codes, audit log | Built, merged and deployed. **Tested on the live site with a real phone's authenticator app (2026-12-02): setup, sign-out and a second sign-in with a code all worked** |
| Data model (IS 402), 24 tables | **Done** (Heber, #19 and #30) |
| Lite CRM: contacts, timeline, follow-ups, consent history, audited CSV export | **Done** (Heber, #30, #34) |
| Public Contact page and inquiry form (no cookie, no stored address, spam traps, consent, saved through the CRM) | **Done** (#35). Waiting on SR&C for contact names and the Messenger link |
| Where We Work map of approved field entries | **Done** (Heber, #27) |
| Public pages and brand: Home, About, Our Work, Accountability, Privacy, Contact, official logo | Built and deployed. Accessibility check passes (WCAG 2.2 AA) on every page and on the form's error state |
| Home page numbers calculated from approved entries | **Done** (in review): a "Recorded in the Field" block, calculated live from approved entries, with an as-of date. SR&C's own November 2026 program totals remain as dated, attributed baseline figures (the field app cannot recalculate them) |
| Email (SPF, DKIM, DMARC) | **Not done.** Emails are printed to the server log until Amazon SES and the DNS records at Squarespace are set up |
| Cost estimate and hosting region choice | **Done** (#33): about $67 a month, Oregon not Sydney |
| Spending alarm | Script merged (#31). **Conner has to run it** |
| IS 404 handoff PDF, AI disclosure statement, pitch deck, problem/solution matrix | Drafted. Red [FILL] blanks wait on evidence screenshots and each teammate's own words |
| Backup restore test | **Not done** |
| Get Involved, Our Businesses, University Project Board | Not started (not required for the minimum; the team chose not to build them this week) |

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
