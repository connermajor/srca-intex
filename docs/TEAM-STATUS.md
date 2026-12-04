# Team Status Board

**One place to see who is working on what, so no two of us build the same thing.** Last full update: Tue 2026-12-01 evening. Everything is due **Thu 2026-12-03 11:59 PM**; presenting Fri 2026-12-04.

## How to use this page (30 seconds)

1. **Before you start something,** look through this page. If someone's name is on it, ask them first.
2. **Claim it:** add a line under your name in **Working on now** (or write your name in the **Up for Grabs** table) and merge that tiny change right away. A claim that only lives on your laptop does not count.
3. **When you finish,** change `[ ]` to `[x]` and add the PR number, like `(#23)`.
4. **Keep it short.** One line per item. The details live in the PR and the Trello card, not here.
5. Editing this file never conflicts for long: each person edits only their own section.

Legend: `[x]` done and merged · `[ ]` not done · **Working on now** = claimed, in progress.

**The live test site** (HTTP only, a test environment that may be shut down): http://srca-intex-prod.eba-mfzudhj4.us-west-2.elasticbeanstalk.com

---

## Up for Grabs (Nobody Has Claimed These)

Heber's schema is merged, so the database work below is unblocked. Write your name in the Owner column **before** you start.

| Item | Why it matters | Needs | Owner |
|---|---|---|---|
| Field sync routes: the server side of `docs/field-api.md` (`/api/field/*`) | The acceptance test: 10 entries with photos in airplane mode, none lost, none duplicated | Heber's tables, S3 photo upload | **Done**: Conner (#29) |
| Inquiry form + Contact page, saved to the database | Core of the CRM; uses `src/lib/inquiry.js` | Heber's tables | **Done**: Conner (#35). Still needs SR&C's contact names and Messenger link |
| CRM list in admin: statuses, notes, 5-business-day overdue flag, CSV export | IS 402 and IS 403 demo | Inquiry form | **Done**: Heber (#30) |
| Review queue: staff approve field entries before they count | Public results must come only from approved entries | Field sync routes | **Done**: Conner (#32) |
| Public results calculated from approved entries, with an "as of" date | Graded requirement; never typed in | Review queue | **Done** (Conner, in review). The map (#27, Heber) and the new "Recorded in the Field" block on the home and Accountability pages are calculated from approved entries. SR&C's own November 2026 program totals stay as dated, attributed baseline figures, because the field app does not record those things |
| Content from SR&C: names, partners, reports, consent wording | Real content in place of placeholders (`docs/content-needed.md`) | SR&C or the TA | |
| Replace the Unsplash stock photos | Third-party hotlinks, two show people | Real photos with consent | |
| New logo | Current one is a placeholder | Sharon (said she will add it) | **Done**: Sharon (#25, #28) |
| Real-phone tests: QR code for two-step sign-in, field app on a low-cost Android | Not yet done on any real phone | A phone | **Ready to do.** The live site is on HTTPS and deployed (2026-12-02), so a phone can now install the field app. Needs a person with an Android phone |
| Email from the SR&C domain (SPF, DKIM, DMARC) | Graded requirement | The domain `solomonrise-care.org` (DNS is at Squarespace, Heber's account) | **In progress.** SES script, DNS checker and guide are merged (#60, #61). The SES domain exists; AWS production access is requested and AWS asked for more detail (answered). **Blocked on the six DNS records at Squarespace** (see `docs/is404/email-setup-guide.md`, step 3). Until then emails print to the server log |
| Custom domain + HTTPS with redirect | IS 404 requirement | A domain | **Done**: Heber and Conner (#36). `https://www.solomonrise-care.org` is live, HTTP redirects to HTTPS, the bare domain redirects to `www`, listener settings kept in `.ebextensions/https.config` |
| Site management: staff edit page text with drafts, publishing and history | Graded requirement | Heber's OK on the new table | **Done and live** (Page Text, #53). Covers the three pillar pages only, not business profiles or stories |
| AI inquiry triage: type, pillar, owner, priority, draft reply | Graded requirement | A Bedrock model switched on | **Built and merged** (#52 service, #55 CRM panel, Heber). **AWS refused model access for our account on 2026-12-03**, so it runs on keyword rules and the screen says so. Documented in `docs/ai/ai-services.md`, with what SR&C does later |
| Backup restore test (one, with a screenshot) | IS 404 / brief requirement | Database exists | **Done 2026-12-03** (Conner): restored to a new copy, five tables matched the original, copy deleted. Screenshots in `docs/is404/evidence/` |
| Pijin language toggle (optional stretch) | Faculty mentioned it | A fluent reviewer | |

---

## Conner

**Working on now:** nothing in progress; resting before Thursday. Today's list is in `docs/PLAN-THURSDAY.md` ("Conner's list for Thursday"): live-site and iPhone checks, the demo data, the sign-off test, email if the DNS records arrive, the AI statement, then the zip and the submission.

**Done and merged**
- [x] Repo, protected `main`, CI, local setup guide (#1, #7)
- [x] Offline field app: queue, photo compression, safe re-sync, airplane-mode test (#1, #13)
- [x] Staff sign-in: three roles, authenticator-app two-step, recovery codes, audit log (#4)
- [x] Dashboard numbers and the exchange-rate API call (#8)
- [x] Brand, placeholder logo, and the first public pages, with accessibility checks (#6)
- [x] Inquiry and email building blocks: validation, business days, CSV, mailer (#9)
- [x] Docs: build vs buy, threat model, privacy policy, admin guide, runbook (#5, #10)
- [x] Pitch deck skeleton and judge Q&A prep (#11)
- [x] Draft problem/solution matrix wording for Sharon (#12)
- [x] IS 404 handoff package and AI disclosure statement drafts (#14)
- [x] CloudFormation network template, deployed (extra credit) (#3, #15)
- [x] AWS scripts: roles, bucket and secrets, database, tables, web servers (#18, #20, #21, #22, #23)
- [x] **AWS environment live:** network, database, two web servers in two zones behind a load balancer, secrets from Secrets Manager (deployed 2026-12-02, Green)
- [x] Field sync routes: entries and photos saved exactly once, checked on the server, photos to S3, proved in real Chrome in airplane mode (#29)
- [x] Field review queue: approve, reject or reopen; photos only with recorded consent; audited (#32)
- [x] AWS spending alarm script (#31) and cost estimate with region choice, from AWS's own price list (#33)
- [x] Contact page and inquiry form: spam traps, consent, no cookie, no stored address, saved through the CRM (#35)
- [x] Teammates can deploy: find-resources script and `docs/DEPLOY.md` (#37)
- [x] Field staff can add a project or business from the phone (also offline); it arrives Planned with no map position for office staff to review
- [x] Projects screen: staff add the projects and places the field app records against and the public map shows (without it the live field app had nothing to choose)
- [x] Live deploy 2026-12-02: database updated with the CRM change (migration 003), then all of the above released to `https://www.solomonrise-care.org`
- [x] Public results calculated from approved entries, with an "as of" date; SR&C's November totals shown as a labeled baseline
- [x] AI inquiry triage service with keyword fallback and its documentation (#52)
- [x] IS 404 handoff corrected against the real deployment, rolling deploys and log streaming in the deploy script, one-run evidence script (#56)
- [x] Pitch deck and judge Q&A filled in with the facts that are true (#57)
- [x] Email: SES setup script, DNS checker, deploy flags, click-by-click guide (#60, #61)
- [x] Page Text (site management): staff edit the three pillar pages with drafts, publishing and history; merged and live (#53)
- [x] Our Businesses page and the About page's legal status, partners and leadership (#65)
- [x] Backup restore test, with the result written into the handoff, runbook, setup guide, pitch and Q&A (#67)
- [x] IS 404 handoff PDF: every blank filled from the real CloudShell evidence and the final 14-page PDF built (#56, #67; kept on Conner's computer because it shows the AWS account number)
- [x] AI wording: AWS refused model access, keyword rules today, why no other AI service was added, what SR&C does later (#68)
- [x] Friday demo run sheet and Thursday submission checklist (#69)
- [x] Assigned-staff email ("Assigned to you") and new inquiries going to an existing owner; staff sign-off test script (#70)
- [x] AI disclosure statement drafted for everyone, with CONFIRM and FILL markers (#71)
- [x] Docs and pitch describe the three people finishing the project; Heber recorded as Scrum Master (#66, #67)

**Still to do**
- [x] Spending alarm: budget `srca-project-cap` ($100 a month, alerts at $25, $50, $75 and $90) exists
- [x] Headline numbers on the home page calculated from approved entries
- [x] Two-step sign-in tested on the live site with a real phone's authenticator app (set up, signed out, signed in again with a code)
- [ ] Real-phone test: install the field app, record entries in airplane mode, reconnect, check the review queue (20 minutes)
- [x] Email on the real domain: DNS records added (Heber), SES verified, SPF/DKIM/DMARC pass, live in the site. Sandbox note: the auto-reply reaches only SES-verified addresses until AWS approves production access
- [x] AI model: **not available** (AWS refused every model for our account, 2026-12-03). Decided not to add another AI service; documented in `docs/ai/ai-services.md` and the disclosure statement
- [x] Redeploy done 2026-12-03 (Health Green, rolling): the new field app, Page Text, the CRM AI panel, project cards, Our Businesses and About additions are live. Email and an AI model stay off
- [x] Backup restore test with a screenshot (2026-12-03)
- [x] IS 404 handoff blanks all filled and the final PDF built. The evidence screenshots stay on Conner's computer on purpose (they show the AWS account number); they are not committed
- [ ] Check the live site on a phone on cellular, then add the two demo projects and check Field Review (15 minutes; `docs/DEMO-RUN-SHEET.md`)
- [ ] Staff sign-off test with a stand-in tester (40 minutes; `docs/STAFF-SIGNOFF-TEST.md`)
- [ ] Chase Heber (DNS records, Excel with surrogate keys and `page_versions`, burndown and time) and Sharon (FigJam PNG with matrix part 2, total time, design review)
- [ ] Your parts of the AI statement, and make sure the others finish theirs (30 minutes)
- [ ] Last pass on the pitch blanks, then rehearse the demo twice on a non-Domo laptop (70 minutes)
- [ ] Build the zip last (`node scripts/make-submission-zip.js --verify`) and submit the six items by 10 PM (`docs/SUBMISSION.md`)
- [ ] After the project: delete the temporary AWS access key and the teammates' users

---

## Heber

**Working on now:** _(add a line, for example: "Design pass on the Get Involved page, branch `feat/...`")_

**Done and merged** _(filled in from the merged PRs; Heber, please correct)_
- [x] About page: Meet the Family, Photos from the Field (#38)
- [x] About page: legal status, partners and leadership from the client's briefing (Conner, Our Businesses PR)
- [x] Our Businesses page, built by Conner while Sharon was away: **Sharon, please review the design and adjust the styling**
- [x] Get Involved page: ways to help, a per-type inquiry form (#43), in two steps with photo buttons (#59)
- [x] Staff dashboard and the Metrics page with weekly trend charts (#46)
- [x] AI triage panel in the CRM: suggestion with accept or override, logged (#55)
- [x] Field app redesign: one step per screen with picture buttons (#58)
- [ ] Where We Work project cards from approved field entries (PR #62, open)
- [x] Design system, blue and yellow palette, photo hero, credibility wording (#16)
- [x] Schema v1: 3NF data model (migration 002), sample data, IS 402 notes, ERD (#19)
- [x] Where We Work map of approved field entries and consented photos (#27)
- [x] Lite CRM: contacts, timeline, follow-ups, consent history, audited CSV export, staff layout (#30), and its polish (#34)
- [x] HTTPS for `www.solomonrise-care.org`, kept in `.ebextensions/https.config` (#36)

**Still to do**
- [ ] _(add yours)_

---

## Sharon

**Working on now:** _(add a line)_

**Done and merged** _(filled in from the merged PRs; Sharon, please correct and add your IS 401 work)_
- [x] Website follow-ups, SR&C branding, homepage and navigation redesign (#40, #48)
- [x] Official brand identity on the website (#25) and the selected logo in the header, favicon and footer (#28)
- [ ] _(add yours: for example the IS 401 matrix and the daily PNGs)_

**Still to do**
- [ ] _(add yours)_

---

## Carlos

Carlos was never able to take part in the project. **Heber is now the Scrum Master** (Sharon is the Product Owner). Heber, please confirm you now own the Trello burndown and time tracking too.

---

## Thursday Checklist (Everyone)

- [ ] Live URL works over HTTPS on our domain
- [ ] IS 402: Excel normalization workbook, ERD, SQL build script
- [ ] IS 403: zipped code
- [ ] IS 404: handoff PDF built with `node docs/is404/build-handoff-pdf.mjs --final`
- [ ] AI disclosure statement: each person completes their own parts
- [ ] IS 401: Thursday PNG, matrix part 2, total time worked, (Heber is the Scrum Master; confirm he owns the Trello burndown and time tracking)
- [ ] Peer evaluations (Fri 11:59 PM)
