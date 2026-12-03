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
- [x] **Site-management table** (`page_versions`, migration 004): merged and applied to the live database. Heber: please add it to the ERD and the 3NF workbook.

## Conner: AWS, Backend and Submission (about 14 to 16 hours, with his AI assistant)

- [x] **Backup restore test:** done 2026-12-03. Restored `srca-db` to a new copy, five tables matched the original, copy deleted; screenshots saved (result in the handoff, runbook and Q&A, #67).
- [x] **Email setup** (SES, SPF, DKIM, DMARC): done 2026-12-03. Heber added the six DNS records; SES verified the domain; a test message passed SPF, DKIM and DMARC (`docs/is404/evidence/email-headers.png`); email is live in the site (`-EmailFrom`). The auto-reply reaches only SES-verified addresses until AWS lifts the sandbox; the logo in emails is fixed in #74.
- [x] **Assigned-staff email** (from the brief): a new owner is emailed when a contact is assigned to them, and a new inquiry from someone with an owner goes to that owner (#70).
- [x] **IS 404 PDF items:** done 2026-12-03. The saved configuration, the CloudShell output, the screenshots and every blank are filled from the real evidence, and the final 14-page PDF is built (`docs/is404/handoff.pdf`).
- [x] **Site management:** built as **Page Text** (#53), merged and live. Staff edit the three pillar pages with drafts, publishing and version history.
- [x] **The AI service,** its documentation (service, data, cost, behavior when down), and the **30-inquiry accuracy test.** _Built and documented (#52, `docs/ai/ai-services.md`). AWS refused model access for our account on 2026-12-03, so it runs on keyword rules (tested on our 30 inquiries); the documents explain this plainly and what SR&C does later._
- [ ] **Real-phone test** of the field app, and **asking SR&C** for contact names, the Messenger link and reports. _The spending alarm is done (budget `srca-project-cap`). The field app has not been tried on a real phone yet._
- [ ] **Assembling** the AI disclosure, the pitch content, the final PDF, the code zip, and the submission.
- [x] **Demo and submission documents:** `docs/DEMO-RUN-SHEET.md` (Friday's demo click by click, with the data to enter) and `docs/SUBMISSION.md` (the six things to hand in), #69. Staff sign-off test script: `docs/STAFF-SIGNOFF-TEST.md` (#70).

### Conner's list for Thursday 12/3 (due 11:59 PM; feature freeze 2 PM; aim to submit by 10 PM)

**Morning, before 2 PM** (about 3 hours of hands-on work; email adds up to an hour)
- [ ] Check the live site on a phone on cellular, signed out and signed in (5 minutes).
- [ ] Add the two demo projects in Admin, Projects, and check Field Review for old test entries (10 minutes). Exact entries: `docs/DEMO-RUN-SHEET.md`, Part 1.
- [ ] iPhone field-app test: install, sign in inside the app, two entries in airplane mode, sync, see them in Field Review (20 minutes). Write down the result for the AI statement.
- [ ] Message Heber (DNS records, Excel file with a surrogate-keys tab and `page_versions`, burndown and time) and Sharon (FigJam Thursday PNG with matrix part 2, total time, review of Our Businesses and About). Follow up through the day.
- [ ] If the DNS records arrive: `node scripts/check-email-dns.js` until all OK, `aws-50-ses.ps1`, a test message, the Gmail headers screenshot, then deploy with `-EmailFrom` (45 to 60 minutes with waiting).
- [ ] Staff sign-off test with a stand-in tester (about 40 minutes): `docs/STAFF-SIGNOFF-TEST.md`.
- [ ] Read and merge Heber's and Sharon's pull requests as they come in.

**2 to 6 PM**
- [ ] Your parts of the AI statement (`docs/ai-disclosure-statement.md`: the iPhone result, the sign-off result, who rehearsed, who wrote "Solomon Connections", the date) and make sure Heber and Sharon finish theirs (about 30 minutes).
- [ ] Last pass over the pitch's red blanks, then rebuild: `python3 docs/pitch/build_pitch.py` (about 25 minutes).
- [ ] Rehearse the demo twice on the laptop you will present from, not the Domo laptop (about 45 minutes).

**6 to 10 PM**
- [ ] `git checkout main && git pull`, then `node scripts/make-submission-zip.js --verify`. Rebuild the PDF if any document changed: `node docs/is404/build-handoff-pdf.mjs --final`.
- [ ] Collect the IS 402 Excel from Heber and submit the six items on the Intex site (`docs/SUBMISSION.md`), about 45 minutes.

**Friday**
- [ ] Present (`docs/DEMO-RUN-SHEET.md`). Peer evaluations are due 11:59 PM.
- [ ] After the project: delete the temporary AWS access key and the teammates' IAM users; ask SR&C for the items in `docs/content-needed.md`.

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
