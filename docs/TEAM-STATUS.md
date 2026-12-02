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
| Inquiry form + Contact page, saved to the database | Core of the CRM; uses `src/lib/inquiry.js` | Heber's tables | **Done**: Conner (built, in review) |
| CRM list in admin: statuses, notes, 5-business-day overdue flag, CSV export | IS 402 and IS 403 demo | Inquiry form | **Done**: Heber (#30) |
| Review queue: staff approve field entries before they count | Public results must come only from approved entries | Field sync routes | Conner (built, in review) |
| Public results calculated from approved entries, with an "as of" date | Graded requirement; never typed in | Review queue | Heber built the map (#27); Conner fills the gaps |
| Content from SRCA: names, partners, reports, consent wording | Real content in place of placeholders (`docs/content-needed.md`) | SRCA or the TA | |
| Replace the Unsplash stock photos | Third-party hotlinks, two show people | Real photos with consent | |
| New logo | Current one is a placeholder | Sharon (said she will add it) | |
| Real-phone tests: QR code for two-step sign-in, field app on a low-cost Android | Not yet done on any real phone | A phone | |
| Email from the SRCA domain (SPF, DKIM, DMARC) | Graded requirement | A domain (waiting on the TA) | |
| Custom domain + HTTPS with redirect | IS 404 requirement | A domain (waiting on the TA) | |
| Backup restore test (one, with a screenshot) | IS 404 / brief requirement | Database exists | |
| Pijin language toggle (optional stretch) | Faculty mentioned it | A fluent reviewer | |

---

## Conner

**Working on now:** the field app's Trello cards (all built; field review queue #32, cost and region #33 merged). Contact page + inquiry form: built, in review (`feat/inquiry-form`). Next: move the home page headline numbers from the typed kickoff baseline to figures calculated from approved entries.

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
- [x] **AWS environment live:** network, database with 21 tables, two web servers in two zones behind a load balancer, secrets from Secrets Manager

**Still to do**
- [x] Field sync routes: entries and photos saved exactly once, checked on the server, photos to S3 (#29)
- [x] AWS spending alarm (#31)
- [ ] Commit the AWS evidence screenshots (`docs/is404/evidence/`)
- [ ] DNS, HTTPS and email (blocked on the TA's answer about the domain)
- [ ] Fill in the red `[FILL]` blanks in the IS 404 handoff from the real environment
- [ ] Delete the temporary AWS access key after Thursday

---

## Heber

**Working on now:** _(add a line, for example: "Design pass on the Get Involved page, branch `feat/...`")_

**Done and merged** _(filled in from the merged PRs; Heber, please correct)_
- [x] Design system, blue and yellow palette, photo hero, credibility wording (#16)
- [x] Schema v1: 3NF data model (migration 002), sample data, IS 402 notes, ERD (#19)

**Still to do**
- [ ] _(add yours)_

---

## Sharon

**Working on now:** _(add a line)_

**Done and merged**
- [ ] _(add yours: for example the IS 401 matrix, the daily PNGs, the new logo)_

**Still to do**
- [ ] New logo files (full and icon; color, black, white), then replace the placeholder
- [ ] _(add yours)_

---

## Carlos

**Working on now:** _(add a line)_

**Done and merged**
- [ ] _(add yours)_

**Still to do**
- [ ] _(add yours)_

---

## Thursday Checklist (Everyone)

- [ ] Live URL works over HTTPS on our domain
- [ ] IS 402: Excel normalization workbook, ERD, SQL build script
- [ ] IS 403: zipped code
- [ ] IS 404: handoff PDF built with `node docs/is404/build-handoff-pdf.mjs --final`
- [ ] AI disclosure statement: each person completes their own parts
- [ ] IS 401: Thursday PNG, matrix part 2, total time worked
- [ ] Peer evaluations (Fri 11:59 PM)
