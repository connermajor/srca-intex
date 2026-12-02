# Trello Board: Sprint Backlog and Work Log

*Made Mon 2026-11-30. Update the board in Trello, and keep this file as the snapshot of where we started.*

Written for the team (Sharon as Product Owner, Carlos as Scrum Master, Heber, Conner) to paste into the INTEX Trello board.

## How To Use This

The brief says one Trello board holds all of the week's work, for every class, with one burndown covering every card, and everyone clocked in on exactly one card at a time. The columns below match the ones the brief names.

| List | Meaning |
|---|---|
| **Product Backlog** | Later or stretch work |
| **Sprint Backlog** | What we plan to do this week. Tier 1 cards are the must-ship ones |
| **In Progress** | Someone is working on it, or it is built and waiting for review |
| **Done** | Finished and merged |
| **Accepted** | The Product Owner (Sharon) has looked and accepted it. Nothing is here yet: Sharon moves cards when she is satisfied |

**Tiers:** Sprint Backlog cards are tagged **Tier 1** (must ship; graded in every class) or **Tier 2** (should ship, and the first to cut if time runs short). This matches docs/PLAN.md.

**Labels:** one for each class (IS 401, IS 402, IS 403, IS 404) and one for type (Feature, Docs, Infrastructure, Quality, Brand, Risk, Stretch).

**Points** are rough sizes (1, 2, 3, 5, 8, 13) made by Conner and Claude to get the board started. **Re-estimate together in sprint planning.** Time worked is left for each person to record on the card they clock in to; we have not guessed any.

**Links:** the repository is https://github.com/connermajor/srca-intex. Pull requests are numbered #1 to #6; #1 to #5 are merged and #6 is open for review.

## Board at a Glance

| List | Cards | Points |
|---|---|---|
| Product Backlog | 6 | 28 |
| Sprint Backlog | 29 | 186 |
| In Progress | 4 | 16 |
| Done | 16 | 70 |
| Accepted | 0 | 0 |

The Sprint Backlog is bigger than four people can finish in four days, on purpose: it holds everything the brief mentions. That is what the tiers are for. Do Tier 1 first, take Tier 2 as time allows, and say honestly in the handoff what was not finished.

## Work Log: Everything Done So Far

What has been built and decided since kickoff on Monday 11/30, in the order it happened. Each entry points at its pull request.

- **Plan and repository.** Read the project brief, the client's presentation, and the kickoff slides. Wrote a plan, chose one technology stack that satisfies every class (Node, Express, PostgreSQL, deployed to Elastic Beanstalk), created the public repository with automated tests, a PR template with an AI-use box, and a protected main branch. Started from the team's earlier course website skeleton with that project's content removed. *(Initial commit, 16 starter tests)*
- **Field app (PR #1).** An installable web app that works in airplane mode, shrinks photos on the phone, and syncs safely with no lost or duplicated entries. Proved with a real-browser test: 10 entries with photos offline, then a flaky reconnect (3 server answers lost): exactly 10 entries and 10 photos arrive. Cold load on slow 3G is about 30 KB. The test also caught a real screen bug (entries shown twice) that is fixed. *(5 browser checks)*
- **AWS guide and database safety (PR #2).** Wrote the click-by-click guide for the whole AWS build. While testing least-privilege access we found that the schema's row-level security would have locked the app out of its own tables on AWS, so we removed it and added a switch for the app to run as a role that cannot change tables. Added the faculty meeting notes and what they mean for design. The gotcha was saved in the team's shared notes. *(Restricted-role test)*
- **CloudFormation template (PR #3).** Infrastructure as code for the network (extra credit): VPC, four subnets across two zones, routes, S3 endpoint, three security groups, database subnet group. Lint-clean; tests guard the "do not overlap 10.10.0.0/16" rule. *(3 tests)*
- **Staff login: roles, two-step verification, audit log (PR #4).** Three roles enforced from the database on every admin request; password then an authenticator-app code with recovery codes; encrypted secrets; replay protection and rate limits; an admin-only audit log. The one-time-code generator is checked against the official RFC 6238 test values. Screens reviewed in Chrome. *(35 tests in total)*
- **Decision documents and team plan (PR #5).** Build vs. buy, threat model, privacy policy draft, team plan, and a documentation index. *(Docs)*
- **Brand and public pages (PR #6, open).** Placeholder logo, brand guide with computed contrast ratios, headings font self-hosted, five public pages, field app rebranded with real app icons, and automated accessibility checks on every page. *(20 page checks)*
- **Merging.** All five earlier pull requests merged into main in order. The branch rule requires one approval and an author cannot approve their own pull request, so at Conner's direction they were merged with the repo admin's override. *(CI green on main)*

**Decisions worth remembering:**
- One Node monolith on Elastic Beanstalk, because IS 404 requires it and Supabase or Vercel do not satisfy it.
- Region us-west-2 (Oregon), two zones. AWS has no Solomon Islands region; the "works well in both places" goal is met by the offline field app and very small pages.
- RDS PostgreSQL single instance recommended over Aurora, to avoid the pause delay and to save money. Real spend is probably $10 to $20 for the week the environment is up.
- Build the lite CRM and a small page editor; configure Amazon SES for email (see build-vs-buy.md).
- Public numbers come from approved data with an as-of date, never typed into a page.
- The logo is a placeholder; a new one comes later.
- No Claude co-author lines on commits; AI use is logged in AI-DISCLOSURE.md.

**Open questions:** is the logo on the kickoff slide official; can we add email DNS records under the IS 404 domain; which AI service for triage; the content in `docs/content-needed.md`.

## Product Backlog

### New logo to replace the placeholder

**Labels:** IS 401, Brand  |  **Points:** 5  |  **Suggested owner:** Team

Design the real logo, then swap the files and revisit the palette.

**Done when:**
- [ ] Full and compact versions in color, black, and white; editable source plus SVG, PNG, and PDF

### Pijin option (needs a fluent reviewer)

**Labels:** Stretch  |  **Points:** 8  |  **Suggested owner:** Team

Optional Pijin labels, starting with the field app. Do not publish machine-translated text without a fluent reviewer.

**Done when:**
- [ ] Reviewed by a fluent speaker

### Shared login rate limiter across servers

**Labels:** Stretch, Quality  |  **Points:** 3  |  **Suggested owner:** Conner

The limiter lives in each server's memory, so two servers allow about twice the attempts.

**Done when:**
- [ ] Limit holds across servers

### Background sync while the field app is closed

**Labels:** Stretch  |  **Points:** 5  |  **Suggested owner:** Conner

Use the browser's background sync where supported.

**Done when:**
- [ ] Works on supported Android browsers

### Multi-zone database and optional content delivery network

**Labels:** Stretch, IS 404  |  **Points:** 5  |  **Suggested owner:** Conner

If the project continues: a standby database in a second zone, and a content delivery network in front of public pages for faster loads in the Pacific.

**Done when:**
- [ ] Cost and trade-offs written down

### Change-my-own-password page

**Labels:** Stretch  |  **Points:** 2  |  **Suggested owner:** Conner

Not required by the brief; staff currently ask an admin.

**Done when:**
- [ ] Old password required; change is audited

## Sprint Backlog

### Normalize the data to 3NF in Excel (one step per tab)

**Labels:** IS 402, Tier 1  |  **Points:** 8  |  **Suggested owner:** Heber  |  **Link:** https://github.com/connermajor/srca-intex/pull/5

Decide what data SR&C needs (from the brief and its draft fields), then document each normalization step in a spreadsheet, one step per tab, then add surrogate keys in a separate tab.

**Done when:**
- [ ] Every table in 3NF with the steps shown
- [ ] Surrogate keys added in their own tab
- [ ] Keep the user_role, mfa_* and audit_log names; do not re-enable row-level security

### ERD with fields, types, relationships, cardinality, optionality

**Labels:** IS 402, Tier 1  |  **Points:** 5  |  **Suggested owner:** Heber

Entity relationship diagram showing every field with its type, and each relationship with cardinality and optionality.

**Done when:**
- [ ] Matches the Excel file and the SQL script exactly

### Schema v1: SQL script that creates and fills the database

**Labels:** IS 402, IS 404, Tier 1  |  **Points:** 8  |  **Suggested owner:** Heber

database/schema.sql plus numbered migrations. Includes inquiries, contacts, notes, partners, projects, businesses, field entries, photos, consent records, stories, page versions, university applications and scores. Must be safe to run twice.

**Done when:**
- [ ] Builds from empty and loads sample data (tested in CI)
- [ ] Unblocks the inquiry form, CRM, field routes, and results

### Inquiry form with validation, consent, and spam protection

**Labels:** IS 403, IS 402, Feature, Tier 1  |  **Points:** 8  |  **Suggested owner:** Conner

Public form with the draft fields (type, name, email, phone, organization, country, pillars, support, giving range, university, message, newsletter, consent, source page). Rate limiting, honeypot, match repeat submitters by email, and do not store the IP address with the inquiry.

**Done when:**
- [ ] Required fields enforced on the server
- [ ] Consent to be contacted is required
- [ ] Auto-reply sent from SR&C's domain

### Lite CRM: list, statuses, owners, notes, filters, CSV export

**Labels:** IS 403, IS 402, Feature, Tier 1  |  **Points:** 13  |  **Suggested owner:** Conner

Staff can add notes and contacts, assign an owner, move through New, Contacted, In conversation, Partner/Donor, Closed, filter by type, status, pillar, owner, and export to CSV (admins only, logged). Flag inquiries with no response after 5 business days. Email the assigned staff member.

**Done when:**
- [ ] Create, read, update, and delete on every table
- [ ] CSV export is admin-only and appears in the audit log
- [ ] Overdue flag works (tested)

### Field app server routes and photo storage in S3

**Labels:** IS 403, IS 404, Feature, Tier 1  |  **Points:** 8  |  **Suggested owner:** Conner  |  **Link:** https://github.com/connermajor/srca-intex/pull/1

Build the four routes in docs/field-api.md. Re-check every rule on the server. Check photo bytes, cap size, store in a private S3 bucket under random names.

**Done when:**
- [ ] npm run test:field passes against the real routes
- [ ] 10 entries with photos in airplane mode all appear in admin, none lost or duplicated

### Admin review queue and public results from approved entries

**Labels:** IS 403, IS 402, Feature, Tier 1  |  **Points:** 8  |  **Suggested owner:** Conner

Entries land in admin as pending. An editor or admin approves or rejects. Only approved entries count. Replace the baseline in src/lib/results.js with a query over approved entries (and import the kickoff figures as the first entries).

**Done when:**
- [ ] Home page numbers change when an entry is approved
- [ ] Every figure shows an as-of date

### Field app: edit a record and "see both versions and choose"

**Labels:** IS 403, Feature, Tier 2  |  **Points:** 8  |  **Suggested owner:** Conner  |  **Link:** https://github.com/connermajor/srca-intex/pull/1

If two people edit the same record before syncing, nothing is lost silently: staff see both versions and choose.

**Done when:**
- [ ] Conflict case covered by a test

### Field app: sign-in screen and expired sessions

**Labels:** IS 403, Feature, Tier 1  |  **Points:** 3  |  **Suggested owner:** Conner

Sign in from inside /field/, and a clear message when a phone's session expires while offline (entries stay queued).

**Done when:**
- [ ] Staff can sign in on a phone and sync

### Admin: edit pages with draft, publish, and version history

**Labels:** IS 403, Feature, Tier 2  |  **Points:** 8  |  **Suggested owner:** Conner

Staff edit public pages, business profiles, and stories without a developer. Changes are saved as drafts and published by an editor or admin, with version history.

**Done when:**
- [ ] A staff member with no developer help publishes an update (rehearsed)

### Story and photo consent records, and withdrawal

**Labels:** IS 403, IS 402, Feature, Tier 2  |  **Points:** 5  |  **Suggested owner:** Conner

Each story and photo records who gave consent and when. Withdrawing consent takes the item off the public site. A child needs a guardian's consent.

**Done when:**
- [ ] Withdrawn item disappears from public pages immediately (tested)

### Get Involved (3 paths), Contact (named people), and Our Businesses pages

**Labels:** IS 403, IS 401, Feature, Tier 1  |  **Points:** 8  |  **Suggested owner:** Team  |  **Link:** https://github.com/connermajor/srca-intex/pull/6

Separate paths for donors, universities, and businesses, each ending at the inquiry form with the type already chosen. Contact lists named people and a Messenger link. Our Businesses shows one profile per business.

**Done when:**
- [ ] Needs the content in docs/content-needed.md from SR&C
- [ ] Pages stay under 1 MB

### Impact Map

**Labels:** IS 403, Feature, Tier 2  |  **Points:** 8  |  **Suggested owner:** Team

A map of the Solomon Islands showing projects and businesses from approved field entries, with photos and details. Stays light enough for slow connections.

**Done when:**
- [ ] Only approved entries appear
- [ ] Needs project locations from SR&C

### University Project Board with applications and rubric scoring

**Labels:** IS 403, IS 402, Feature, Tier 2  |  **Points:** 8  |  **Suggested owner:** Team

Open problems for university teams. Teams apply, reviewers score against a rubric in the admin site, approved teams get milestone-gated funding with progress reports.

**Done when:**
- [ ] Scoring and status visible in admin

### AI helpers: inquiry triage, draft replies, donor updates

**Labels:** IS 403, IS 401, Feature, Tier 2  |  **Points:** 13  |  **Suggested owner:** Conner

Classify each inquiry by type, pillar, and likely value, flag spam, suggest an owner (staff can override, overrides are logged). Draft replies for staff to edit. Turn approved field entries into a draft donor update with each figure linked to its source. A human approves everything. No beneficiary personal information and no photos go to the AI service.

**Done when:**
- [ ] Accuracy tested on at least 30 real or realistic inquiries and reported
- [ ] Documented: which service, what data it receives, monthly cost, behavior when it is down

### AWS: deploy the CloudFormation network and screenshot it (extra credit)

**Labels:** IS 404, Infrastructure, Tier 2  |  **Points:** 3  |  **Suggested owner:** Conner  |  **Link:** https://github.com/connermajor/srca-intex/pull/3

Create the stack from infra/srca-network.yaml in us-west-2. Screenshot the Events tab reaching CREATE_COMPLETE and keep the outputs.

**Done when:**
- [ ] Stack is CREATE_COMPLETE
- [ ] Screenshot saved for the handoff

### AWS: database, secrets, Beanstalk, HTTPS, custom domain

**Labels:** IS 404, Infrastructure, Tier 1  |  **Points:** 13  |  **Suggested owner:** Conner  |  **Link:** https://github.com/connermajor/srca-intex/pull/2

Follow docs/is404/aws-setup-guide.md: RDS PostgreSQL, secrets, Beanstalk across two zones, HTTPS with redirect, custom hostname, least-privilege database role, schema applied by an admin in a VPC CloudShell.

**Done when:**
- [ ] Live on a custom hostname over HTTPS, HTTP redirects to HTTPS
- [ ] DROP TABLE fails as the app role (proves least privilege)

### AWS: email from SR&C's domain with SPF, DKIM, DMARC

**Labels:** IS 404, IS 403, Infrastructure, Tier 2  |  **Points:** 5  |  **Suggested owner:** Conner  |  **Link:** https://github.com/connermajor/srca-intex/pull/2

Verify a domain in SES, add the records, request production access early. Demo may use a subdomain of a team member's own domain; the handoff explains moving to SR&C's own.

**Done when:**
- [ ] A test message passes SPF, DKIM, and DMARC in the recipient's "show original"

### Backups and one tested restore

**Labels:** IS 404, Infrastructure, Tier 1  |  **Points:** 3  |  **Suggested owner:** Conner  |  **Link:** https://github.com/connermajor/srca-intex/pull/2

Automated daily backups (7 days) and one restore to a new instance, compared with the original, then deleted.

**Done when:**
- [ ] Row counts match; documented with a screenshot and date

### IS 404 handoff PDF and cost estimate

**Labels:** IS 404, Docs, Tier 1  |  **Points:** 8  |  **Suggested owner:** Conner  |  **Link:** https://github.com/connermajor/srca-intex/pull/2

Why the customer can trust the solution; security, reliability, and scalability features; labeled architecture diagram; traffic path; health checks and troubleshooting; every database role and its grants; monthly cost range with assumptions; Beanstalk saved configuration; CloudShell command output; Aurora/RDS console screenshot; link to a merged pull request.

**Done when:**
- [ ] Every item in the IS 404 deliverable checklist ticked

### Handoff documents: admin guide, technical README, runbook

**Labels:** IS 401, IS 403, Docs, Tier 1  |  **Points:** 8  |  **Suggested owner:** Team

An admin guide a non-developer can follow, a technical README, and a runbook for common tasks (publish an update, approve a field entry, export the CRM, reset a lost authenticator, rotate a secret, restore a backup).

**Done when:**
- [ ] A staff member with no developer help publishes an update, approves a field entry, and exports the CRM (rehearsed before submission)

### AI disclosure statement

**Labels:** IS 401, Docs, Tier 1  |  **Points:** 2  |  **Suggested owner:** Team

Built from AI-DISCLOSURE.md: what we used AI for and what we did ourselves.

**Done when:**
- [ ] Every teammate has added their lines

### Problem and solution matrix, and the daily FigJam PNGs

**Labels:** IS 401, Tier 1  |  **Points:** 5  |  **Suggested owner:** Sharon

For each feature the client asked for, the problem behind it, and our solution (his version or a different one). Export each day's FigJam section as a PNG; include the matrix Monday and Thursday.

**Done when:**
- [ ] Submitted each night

### Trello hygiene: backlog, one burndown, one-card time tracking

**Labels:** IS 401, Tier 1  |  **Points:** 3  |  **Suggested owner:** Carlos

Every card for the whole week on the board, one burndown for every card, everyone clocked in on exactly one card, and the total time turned in Thursday.

**Done when:**
- [ ] Time tracked on one card at a time

### Research notes: phones, data costs, history, WWII heritage

**Labels:** IS 401, Research, Tier 2  |  **Points:** 3  |  **Suggested owner:** Sharon, Carlos

A page each with sources: mobile data and phone realities in Honiara and the provinces, neutral history, heritage, and how SR&C identifies need. Feeds the pitch and design choices.

**Done when:**
- [ ] Sources cited; numbers not mixed up (internet use vs phone ownership)

### Ask the TA: official logo? email DNS records? content from SR&C

**Labels:** IS 401, Risk, Tier 2  |  **Points:** 1  |  **Suggested owner:** Conner

Is the logo on the kickoff slide official? Can we add TXT, CNAME, and MX records under the IS 404 domain? How do we get the items in docs/content-needed.md?

**Done when:**
- [ ] Answers written into docs/content-needed.md

### Real-device checks: scan the sign-in QR code and test the field app on an Android phone

**Labels:** IS 403, Quality, Tier 1  |  **Points:** 2  |  **Suggested owner:** Everyone

Everyone scans the sign-in QR code with an authenticator app. Someone with a low-cost Android runs the field app in airplane mode.

**Done when:**
- [ ] Works on a real phone, with notes of anything odd

### Accessibility walk-through: keyboard only and screen reader

**Labels:** IS 403, Quality, Tier 1  |  **Points:** 3  |  **Suggested owner:** Team

Go through every page with only a keyboard, and one pass with a screen reader. Fix what breaks.

**Done when:**
- [ ] Every page usable without a mouse
- [ ] Labels and alt text read sensibly

### Pitch, demo, and rehearsal

**Labels:** IS 401, Presentation, Tier 1  |  **Points:** 8  |  **Suggested owner:** Everyone

20 minutes of pitch and tech demo, then Q&A. Tell the story from the client's problems, show the site working for each kind of visitor and for staff, explain where we changed his requirements, and be honest about what is finished and what is not. Every member can explain any part.

**Done when:**
- [ ] Rehearsed twice
- [ ] Everyone can explain the whole system

## In Progress

### Logo v1 (placeholder) and app icons

**Labels:** IS 401, Brand  |  **Points:** 3  |  **Suggested owner:** Conner  |  **Link:** https://github.com/connermajor/srca-intex/pull/6

Original sun-over-water mark generated from code, in color, black, and white, as full logo and compact icon, with PNG and PDF exports and app icons. The team agreed it is a placeholder; a new logo comes later.

**Done when:**
- [ ] Readable at 16 px and as hard black-and-white (checked)
- [ ] Replace with the final logo later (swap the files listed in brand/BRAND.md)

### Brand guide: colors, type, photo guidance

**Labels:** IS 401, Brand, Docs  |  **Points:** 2  |  **Suggested owner:** Conner  |  **Link:** https://github.com/connermajor/srca-intex/pull/6

Palette with computed contrast ratios (all text pairs pass WCAG AA), headings in Source Serif 4 (self-hosted), body in the phone's own font, and photo guidance (consent, dignity, local people leading).

**Done when:**
- [ ] Open question for the TA: is the logo on the kickoff title slide official?

### Public pages: Home, About, Our Work (3 pillars), Accountability, Privacy

**Labels:** IS 403, IS 401, Feature  |  **Points:** 8  |  **Suggested owner:** Conner  |  **Link:** https://github.com/connermajor/srca-intex/pull/6

Five public pages written from SR&C's own briefing. Headline numbers come from a data module with an as-of date, not typed into pages.

**Done when:**
- [ ] No fact on a page that SR&C did not give us
- [ ] Heaviest page 89 KB
- [ ] Privacy shows a Draft banner until SR&C reviews it

### Accessibility and page-weight checks in CI

**Labels:** IS 403, Quality  |  **Points:** 3  |  **Suggested owner:** Conner  |  **Link:** https://github.com/connermajor/srca-intex/pull/6

npm run test:a11y runs axe (WCAG 2.2 AA) and a size check on 9 pages and the field app at desktop and phone width, in real Chrome, with a self-check that proves it can fail.

**Done when:**
- [ ] Passing on every public page
- [ ] Still to do: keyboard-only and screen-reader walk-through by a person

## Done

### Starter repo, automated checks, protected main

**Labels:** IS 403, Infrastructure  |  **Points:** 3  |  **Suggested owner:** Conner  |  **Link:** https://github.com/connermajor/srca-intex

A public GitHub repo with a working starter app (public page, staff login, admin screens), automated tests on every pull request, a PR template with an AI-use checkbox, a shared CLAUDE.md for everyone's AI assistant, and a branch rule: no direct pushes to main, one approval required.

**Done when:**
- [ ] CI runs on every pull request and passes
- [ ] main cannot be pushed to directly
- [ ] Teammates invited as collaborators

### Field app: save entries and photos on the phone (offline)

**Labels:** IS 401, IS 403, Feature  |  **Points:** 8  |  **Suggested owner:** Conner  |  **Link:** https://github.com/connermajor/srca-intex/pull/1

An installable web app at /field/ for field staff. Entries and photos are saved on the phone first (IndexedDB), so nothing depends on a signal. Fields follow the brief: project or business, pillar, entry type, date, GPS location, metrics, photos, consent, note.

**Done when:**
- [ ] Opens and works in airplane mode after the first visit
- [ ] Photos and stories require consent; a child needs guardian consent
- [ ] Whole app is 43 KB; readable in under 5 seconds on slow 3G (tested)

### Field app: shrink photos on the phone

**Labels:** IS 403, Feature  |  **Points:** 3  |  **Suggested owner:** Conner  |  **Link:** https://github.com/connermajor/srca-intex/pull/1

Photos are resized and compressed before they are saved: about 150 KB instead of 2 to 6 MB. This also removes hidden GPS data from the photo.

**Done when:**
- [ ] Every stored photo is under 200 KB (tested with 3000 by 2000 px photos)

### Field app: safe sync with no lost or duplicated entries

**Labels:** IS 403, IS 402, Feature  |  **Points:** 8  |  **Suggested owner:** Conner  |  **Link:** https://github.com/connermajor/srca-intex/pull/1

Each entry carries an ID made on the phone, so a retry after a dropped connection cannot create a duplicate. Photos upload one at a time and resume. Browser test replays the client's acceptance test.

**Done when:**
- [ ] 10 entries with photos saved in airplane mode all arrive exactly once after reconnecting, even when 3 server answers are lost (tested)
- [ ] Retries are safe at any time

### Field app: server contract written down

**Labels:** IS 403, IS 402, Docs  |  **Points:** 2  |  **Suggested owner:** Conner  |  **Link:** https://github.com/connermajor/srca-intex/pull/1

docs/field-api.md describes the four server routes the phone expects, the idempotency rule, and what is not built yet. The in-memory test server is the working reference.

**Done when:**
- [ ] Whoever builds the server routes can do it from this document alone

### Staff login: three roles (admin, editor, viewer)

**Labels:** IS 403, Feature  |  **Points:** 5  |  **Suggested owner:** Conner  |  **Link:** https://github.com/connermajor/srca-intex/pull/4

Roles are enforced per page on the server and re-checked from the database on every admin request, so a demotion or deletion takes effect on the next click. The last admin cannot be removed.

**Done when:**
- [ ] Viewer and editor are refused the users page and audit log (tested)
- [ ] A role change applies immediately to someone already signed in (tested)

### Staff login: two-step verification with an authenticator app

**Labels:** IS 403, Feature  |  **Points:** 8  |  **Suggested owner:** Conner  |  **Link:** https://github.com/connermajor/srca-intex/pull/4

Password, then a 6-digit code. First sign-in walks through setup with a QR code and gives 10 recovery codes. Secrets are stored encrypted, codes cannot be reused, wrong codes are rate limited, admins can reset a lost phone. The code generator is checked against the official RFC 6238 test values.

**Done when:**
- [ ] A correct password alone never opens the admin area (tested)
- [ ] Recovery code works once (tested)
- [ ] Still to do: scan the QR code with a real phone once

### Audit log of sign-ins and user changes

**Labels:** IS 403, Feature  |  **Points:** 3  |  **Suggested owner:** Conner  |  **Link:** https://github.com/connermajor/srca-intex/pull/4

Records who signed in, failures, two-step events, and user create/change/delete, with an admin-only page. Other features must call the audit helper for anything they change or export.

**Done when:**
- [ ] Entries recorded with who and when; no password data in the log (tested)

### Least-privilege database role, and remove row-level security

**Labels:** IS 404, IS 402, Infrastructure  |  **Points:** 3  |  **Suggested owner:** Conner  |  **Link:** https://github.com/connermajor/srca-intex/pull/2

The app can read and write rows but cannot create or drop tables (DATABASE_INIT=off). Found and fixed a trap: row-level security with no policies locks out any non-owner database role, which would have broken login on AWS.

**Done when:**
- [ ] Test uses a real restricted role and proves both the failure and the fix

### AWS setup guide, click by click

**Labels:** IS 404, Docs  |  **Points:** 8  |  **Suggested owner:** Conner  |  **Link:** https://github.com/connermajor/srca-intex/pull/2

Step-by-step guide to build the environment: network, security groups, roles, photo bucket, RDS database, secrets, Elastic Beanstalk, custom DNS and HTTPS, email authentication, restore test, cost estimate, deliverable checklist, CloudShell and teardown. Not yet run in AWS.

**Done when:**
- [ ] A teammate can follow it without asking questions (to be proven when we run it)

### CloudFormation template for the network (extra credit)

**Labels:** IS 404, Infrastructure  |  **Points:** 5  |  **Suggested owner:** Conner  |  **Link:** https://github.com/connermajor/srca-intex/pull/3

infra/srca-network.yaml builds the VPC (10.20.0.0/16, not overlapping the labs' 10.10.0.0/16), four subnets across two zones, routes, S3 endpoint, three security groups, and the database subnet group. Checked with cfn-lint; tests guard the address-range rule.

**Done when:**
- [ ] Still to do: deploy it once and screenshot the stack reaching CREATE_COMPLETE (the extra credit is for working infrastructure as code)

### Build vs. buy comparison

**Labels:** IS 404, IS 401, Docs  |  **Points:** 3  |  **Suggested owner:** Conner  |  **Link:** https://github.com/connermajor/srca-intex/pull/5

Build, configure, or buy for the CRM, site management, and email, with cost, maintainability, and fit. Recommendation: build the CRM and small editing screens; use Amazon SES for email. Includes what would change our mind.

**Done when:**
- [ ] Prices marked "verify" are checked before anyone quotes them

### Threat model

**Labels:** IS 404, IS 403, Docs  |  **Points:** 3  |  **Suggested owner:** Conner  |  **Link:** https://github.com/connermajor/srca-intex/pull/5

Seventeen threats with what we did and an honest status (built, in a PR, planned), residual risks, and a pre-launch checklist.

**Done when:**
- [ ] Status column kept in step with what we actually build

### Privacy policy draft and the promises it makes

**Labels:** IS 403, Docs  |  **Points:** 3  |  **Suggested owner:** Conner  |  **Link:** https://github.com/connermajor/srca-intex/pull/5

Plain-language policy for the /privacy page, with a table of promises the product must keep (no cookie for visitors, consent rules, no photos to AI, and so on).

**Done when:**
- [ ] SR&C fills in the [bracketed] items and reviews it before launch

### Team plan, docs index, and faculty notes

**Labels:** IS 401, Docs  |  **Points:** 2  |  **Suggested owner:** Conner  |  **Link:** https://github.com/connermajor/srca-intex/pull/5

docs/PLAN.md (dates, roles, status, day-by-day), docs/README.md (index), and what the faculty talk means for the design (admin simplicity, Messenger, Pijin as optional, works well in both places).

**Done when:**
- [ ] One shared plan in the repo, not private copies

### Service project pitch submitted ("Solomon Connections")

**Labels:** Service project  |  **Points:** 3  |  **Suggested owner:** Team

The separate "Anyone, Anywhere" one-page pitch: a locally run tourism company with guides and community experiences, bookings by Messenger.

**Done when:**
- [ ] Submitted before the Monday 2 PM deadline

## Accepted

*(Empty. Sharon moves cards here when she accepts them.)*

