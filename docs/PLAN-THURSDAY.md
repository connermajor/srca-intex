# The Plan for Thursday: Who Does What

**Written for: Heber and Sharon, as the work split for the last stretch.** Everything is due **Thursday 12/3 at 11:59 PM**. We present **Friday 12/4**.

## Where We Are

About **72%** of the official checklist is done. All the AWS requirements are met, the field app works end to end, and the CRM, review queue, map and contact form are live at https://www.solomonrise-care.org.

**What's left, biggest first:** the AI features (none built), site management (staff editing pages and stories), the Our Businesses page, the IS 404 PDF items, email setup, the backup restore test, and the final documents.

## Rules So We Don't Collide

1. **Stay in your own files.**
   - **Sharon:** `views/` (public pages), `public/css/`, `brand/`.
   - **Heber:** `db/migrations/`, `src/routes/crm.js`, the IS 402 files.
   - **Conner:** `infra/`, `src/routes/field.js`, `public/field/`, the review queue, projects, deploys.
2. **Tell the others before you touch someone else's files.** Heber approves any new table or column.
3. **Merge to `main` through a pull request, and wait for the green check.** Small pull requests are easier than big ones.
4. **Conner is the only person who deploys.** When your change is merged, post "ready to deploy" in the chat.
5. **Add your AI use to `AI-DISCLOSURE.md`** (one line per change). It becomes our AI statement on Thursday.
6. **Write SR&C, never SRCA,** in anything people read.

## Sharon: Frontend and Product Owner (about 10 to 12 hours)

- [ ] **Our Businesses page:** a profile for each business. Conner adds a helper tonight that gives you the data.
- [ ] **About page additions:** board, legal status, partners (use placeholders marked clearly if SR&C hasn't sent them).
- [ ] **Logos:** finish the full and compact versions in color, black and white, and the exports (SVG, PNG, PDF).
- [ ] **IS 401 package:** the daily FigJam PNGs, the problem/solution matrix (a draft is in `docs/is401/`), the Trello burndown.
- [ ] **Pitch deck design:** Conner writes the content (`docs/pitch/`); you make it look right.
- [ ] **Keyboard check on your pages:** can you reach and use everything with only the Tab key?
- [ ] *If time:* success stories on the pillar pages.

## Heber: CRM, Database and IS 402 (about 9 to 11 hours)

- [ ] **Get Involved and the donation inquiry form** (in progress).
- [ ] **IS 402 package:** the final 3NF spreadsheet (one tab per step), the surrogate keys tab, the ERD, and the SQL script, plus a test that the script runs cleanly on an empty database.
- [ ] **AI triage screen in the CRM:** a suggestion panel (type, pillar, owner) with an override that is logged. Conner builds the service behind it and gives you one function to call.
- [ ] **Maintain screens** for tables that don't have one yet.
- [ ] **Dry run of the admin guide:** follow `docs/admin-guide.md` as if you were SR&C staff with no developer: publish an update, approve a field entry, export the CRM. Write down anything confusing.
- [ ] **Agree with Conner on one new table** for site management (Thursday morning).

## Conner: AWS, Backend and Submission (about 14 to 16 hours, with his AI assistant)

- [ ] **Email setup** (SES, SPF, DKIM, DMARC) and the **backup restore test.**
- [ ] **IS 404 PDF items:** the saved Beanstalk configuration, the CloudShell outputs, the remaining blanks in the handoff.
- [ ] **Site management:** staff can edit stories and page text, with drafts, publishing and version history.
- [ ] **The AI service,** its documentation (service, data, cost, behavior when down), and the **30-inquiry accuracy test.**
- [ ] **Real-phone test** of the field app, the spending alarm, and **asking SR&C** for contact names, the Messenger link and reports.
- [ ] **Assembling** the AI disclosure, the pitch content, the final PDF, the code zip, and the submission.

## What We're Not Building (and Will Say So in the Pitch)

The brief asks us to be honest about unfinished work. We have chosen **not** to build: the **university project board**, **AI donor updates**, and the **conflict screen** in the field app (where staff pick between two versions of the same entry).

**If we fall behind, cut in this order:** success stories on the pillar pages, then AI draft replies (triage is the core), then maintain screens for the lesser tables.

## Schedule

| When | What |
|---|---|
| **Tonight** | Tick your own items on `docs/TEAM-STATUS.md`. Conner adds the Our Businesses data helper. |
| **Thursday until 2 PM** | Build. **Feature freeze at 2 PM:** after that, only fixes. |
| **Thursday 2 to 6 PM** | One final deploy, check everything on the live site, rehearse the pitch once. |
| **Thursday 6 to 10 PM** | Final PDF, code zip, AI statement. **Submit by 10 PM,** not 11:59. |
| **Friday** | Rehearse an hour before our slot. Every one of us should be able to explain any part. |

## How to Ask for Help

If something blocks you for more than 20 minutes, post it in the chat right away. Someone else can often unblock you in two minutes.
