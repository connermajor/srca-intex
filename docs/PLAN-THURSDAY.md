# The Plan for Thursday: Who Does What

**Written for: Heber and Sharon, as the work split for the last stretch.** Everything is due **Thursday 12/3 at 11:59 PM**. We present **Friday 12/4**.

## Where We Are

About **72%** of the official checklist was done on Wednesday night; more has landed since (see the lists below). All the AWS requirements are met, the field app works end to end, and the CRM, review queue, map and contact form are live at https://www.solomonrise-care.org.

**What's left, biggest first (updated Thu 12/3, early morning):** the one deploy that turns on email and the AI model, the six DNS records for email (Heber), the IS 402 Excel export (Heber), the Accountability page (needs SR&C's documents) and SQL script, the IS 404 evidence and restore test, the real-phone test, and the final documents. Site management and the AI features are built and waiting on a person (Heber's OK on one table, a Bedrock model).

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

- [x] **Our Businesses page:** built (`/our-businesses`), with figures only from approved field entries; Sharon, please review the design.
- [x] **About page additions:** legal status, partners and leadership added, using only what the client's briefing says; unconfirmed items are marked "to be confirmed" (`docs/content-needed.md` 24 to 27).
- [~] **Logos:** finish the full and compact versions in color, black and white, and the exports (SVG, PNG, PDF). _Files are in `brand/` (color, black and white; PNG, PDF, SVG): Sharon, please confirm and tick._
- [ ] **IS 401 package:** the daily FigJam PNGs, the problem/solution matrix (a draft is in `docs/is401/`), the Trello burndown.
- [ ] **Pitch deck design:** Conner writes the content (`docs/pitch/`); you make it look right.
- [ ] **Keyboard check on your pages:** can you reach and use everything with only the Tab key?
- [ ] *If time:* success stories on the pillar pages.

## Heber: CRM, Database and IS 402 (about 9 to 11 hours)

- [x] **Get Involved and the inquiry form:** done (#43, #59). There is no donation payment flow, by design: the brief's Q&A said only inquiries and the CRM.
- [ ] **IS 402 package:** the final 3NF spreadsheet (one tab per step), the surrogate keys tab, the ERD, and the SQL script, plus a test that the script runs cleanly on an empty database.
- [x] **AI triage screen in the CRM:** done (#55). It names the engine that made each suggestion and logs accepts and overrides.
- [ ] **Maintain screens** for tables that don't have one yet.
- [ ] **Dry run of the admin guide:** follow `docs/admin-guide.md` as if you were SR&C staff with no developer: publish an update, approve a field entry, export the CRM. Write down anything confusing.
- [ ] **Approve the site-management table:** `db/migrations/004_page_versions.sql` in PR #53 (one new table, `page_versions`). Then add it to the ERD and the 3NF workbook.

## Conner: AWS, Backend and Submission (about 14 to 16 hours, with his AI assistant)

- [ ] **Email setup** (SES, SPF, DKIM, DMARC) and the **backup restore test.** _Restore test DONE 2026-12-03 (counts matched, screenshots saved). Email: script, checker and guide are merged (#60, #61); waiting on the six DNS records at Squarespace (Heber), then verify, test, deploy._
- [ ] **IS 404 PDF items:** the saved Beanstalk configuration, the CloudShell outputs, the remaining blanks in the handoff. _Handoff text corrected and `infra/cloudshell-evidence.sh` written (#56). Still to do: run it in CloudShell, take the RDS Databases list screenshot, the restore result, then build with `--final`._
- [~] **Site management:** built as **Page Text** (PR #53). Waiting on Heber's OK for the migration, then a deploy with the database step.
- [~] **The AI service,** its documentation (service, data, cost, behavior when down), and the **30-inquiry accuracy test.** _Built and documented (#52, `docs/ai/ai-services.md`). Still to do: switch on a Bedrock model (Heber is enabling it), run the 30-inquiry test with the model, and add 10 inquiries each from Sharon and Heber so the test is not only our own wording._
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
