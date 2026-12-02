# Problem and Solution Matrix: Draft Wording for Sharon

**Sharon owns the real matrix (the FigJam board).** This is a starting draft she can copy from, argue with, or ignore. It follows the project brief's wishlist line by line. The first two columns (what he asked for, and the problem underneath) are due Monday; the rest is finished Thursday. The last two columns here are suggestions for Thursday, so they can be checked against what we really built.

How the matrix is meant to read: the client "has already jumped to solutions." For each one, name **the problem he is really trying to solve**, then decide whether his solution is the best one.

**Status key (as of Monday night):** Built = working and tested. Partly = some pieces exist. Not yet = planned.

## The Public Site

| What he asked for | The problem underneath (and who has it) | Our solution (draft) | Status |
|---|---|---|---|
| A home page with mission, pillars, headline results, photos | A visitor decides in seconds whether SR&C is real and worth trusting. (Donors, partners, funders) | Plain home page: mission, three pillars, results with an "as of" date, honest about who SR&C serves | Built (photos wait on consent) |
| An About page with history, board, legal status, partners | Funders and partners check whether SR&C is accountable and legitimate before giving | About page with what we know; board, legal status, partners need content from SR&C | Partly |
| An "Our Work" page per pillar | People want to see the work, not just the slogans | One page each for education, clean water and shelter, and job creation, in SR&C's own words | Built |
| An Impact Map with photos | Donors want proof the support reached real places and people | A simple map from approved field entries only; no unapproved or non-consented photo ever shows | Not yet |
| An "Our Businesses" page with a profile per business | SR&C's model (a job first, then a business) is new and needs to be explained and tracked | A profile per SR&C-owned business; today only two pilots are planned | Not yet |
| An Accountability page: where money goes, annual reports, governance | Institutional funders "will check governance and reporting closely" | How it is funded, how results are counted, who can change what, and where reports will be posted | Built (documents need SR&C) |
| "Get Involved" paths for donors, universities, businesses | Different people want different things; one generic form loses them | Three short paths ending at the inquiry form with the type already chosen | Not yet |
| A University Project Board with applications and scoring | SR&C has real problems students could solve, and needs a fair way to choose teams and release funds | Applications, reviewer rubric, milestone funding; the team decided not to build this week | Not yet |
| A Contact page with named people and the inquiry form | People trust a named person more than a generic address | Named contacts plus the form; a Messenger link because that is how people there communicate | Partly |

## The Admin Site

| What he asked for | The problem underneath | Our solution (draft) | Status |
|---|---|---|---|
| Secure staff login with MFA and three roles | Staff accounts hold donor and community information; a stolen password must not be enough | Password plus authenticator code, recovery codes, admin, editor, viewer, audit log | Built |
| A lite CRM for partners, donors, and inquiries | A tiny staff has no single place to track who asked what, who owns it, and what happened | CRM in the same admin site: statuses, owner, notes, extra contacts | Not yet (schema) |
| Filter by type, status, pillar, owner; export to CSV (admins only) | Staff need to find the right people fast, and the board wants reports without exposing data to everyone | Filters and an admin-only export that is logged and safe to open in Excel | Partly (export code built) |
| Auto-reply and staff notification emails | Visitors wonder if anyone read their message; staff miss new inquiries | A confirmation to the visitor and an alert to the assigned staff member, from SR&C's own domain | Partly (emails built, not sent for real) |
| Spam protection, rate limiting, match repeat submitters | Public forms attract spam and duplicate records waste staff time | Hidden trap field, minimum fill time, signed timestamp, limits per address (not stored), one contact per email | Partly |
| Flag inquiries with no reply after 5 business days | Inquiries die quietly when staff are busy | Overdue flag counted in business days | Partly (the math is built) |
| Staff edit pages, results, profiles, and stories without a developer; drafts, publish, version history | SR&C cannot afford a developer for every change, and mistakes must be reversible | Simple editing screens with draft, publish by an editor or admin, and history | Not yet |
| Consent recorded for every story and photo; withdrawable; guardian consent for children | Real people, including children, appear on a public site; consent is both ethics and risk | Consent captured on the phone, re-checked on the server, withdrawal removes the item | Partly (phone side built) |

## The Field App

| What he asked for | The problem underneath | Our solution (draft) | Status |
|---|---|---|---|
| A mobile app to record visits, people served, business metrics, photos with GPS | Results are lost or late because staff have to remember them until they reach a computer | An installable web app that records on the spot, including GPS and consent | Built (server side waits) |
| It must work offline and sync later | Many places have no signal and data is expensive | Everything saves on the phone first; syncing is automatic and safe to repeat | Built (tested) |
| Photos upload in the background and resume | One failed upload must not lose a photo or waste data | Photos shrunk to about 150 KB, uploaded one by one, resumed | Built |
| If two people edit one record, show both versions and let staff choose | Silent overwriting loses someone's work | Version numbers and a "conflict" state; the choose-a-version screen is the next step | Not yet |
| Review before publishing; only approved entries feed public results | A wrong number on a public site damages credibility | Pending, approved, rejected; public numbers calculated only from approved entries | Not yet (schema) |
| Results calculated from data, not typed into a page | Hand-typed numbers go stale or get inflated | One calculation, each figure with an "as of" date and source | Partly (the shape is built; the live query is not) |
| Pass the acceptance test: 10 entries with photos in airplane mode | The client's definition of "it works where we work" | An automated test in real Chrome that includes lost server answers | Built (against a stand-in server) |

## Designing for the Solomon Islands

| What he asked for | The problem underneath | Our solution (draft) | Status |
|---|---|---|---|
| Android-first, pages under 1 MB, readable in 5 seconds on slow 3G | Data is costly and connections slow, so heavy pages exclude people | Tiny pages with one font file, measured on every change | Built |
| No video or large downloads in-country | Same as above | None used | Built |
| Research real conditions in Honiara | Designing from assumptions fails the people it is for | Research notes (phones, data costs, Messenger use) feed the design | Partly |

## AI Features

| What he asked for | The problem underneath | Our solution (draft) | Status |
|---|---|---|---|
| Inquiry triage (type, pillar, likely value, spam, suggested owner) | A small staff cannot read and sort every message promptly | AI suggests; staff can override; overrides are logged to measure accuracy | Not yet |
| Draft replies for staff to edit and send | Writing a good first reply takes time | AI drafts; a person edits and sends; nothing automatic | Not yet |
| Donor updates from approved field data | Donors want regular, truthful news but staff have no time to write it | Draft with every figure linked to its source entry; the team decided not to build this week | Not yet |
| Human approval, no personal data or non-consented photos to the AI, documented, tested on 30 inquiries | Trust and safety of the people SR&C serves | Rules written into the design and the privacy policy; accuracy test to run | Partly |

## Brand, Build vs. Buy, Security, and Handoff

| What he asked for | The problem underneath | Our solution (draft) | Status |
|---|---|---|---|
| A new logo and brand that works small, in one color, and on local printers | SR&C has no identity, and cheap printers and tiny icons punish complicated logos | A simple mark tested at 16 pixels and in hard black and white (placeholder for now) | Built (placeholder) |
| Compare build, configure, or buy for the CRM, site management, and email | A tiny team must not take on a system it cannot afford or maintain | A written comparison with a recommendation and when to change it | Built |
| List every paid service and keep running costs within SR&C's budget; SR&C owns every account | Surprise bills and lock-in would end a small charity's project | Cost estimate, budget alert, accounts owned by SR&C, teardown steps | Partly |
| HTTPS, role-based access, MFA, an audit log, and a short threat model | Donor and community data must be protected | Built-in protections plus an honest 18-item threat model | Built |
| Daily backups and one tested restore | Losing the data would lose years of records | Automated backups and a documented restore test | Not yet (needs the environment) |
| A published privacy policy and consent on every form | People should know and control what happens to their information | Plain-language policy; consent box on the inquiry form | Partly |
| WCAG 2.2 AA accessibility | The site must work for people with disabilities and on poor devices | Automated checks on every page; a keyboard and screen-reader pass to do | Partly |
| Email from SR&C's domain with SPF, DKIM, and DMARC | Mail from an unverified sender lands in spam | Verified domain in Amazon SES with the three records | Not yet |
| An admin guide, README, and runbook; staff can publish, approve, and export alone | SR&C must be able to run this without us | Guides written for what exists; the three sign-off tasks to rehearse | Partly |

## For Thursday

For each row, add the last columns the template asks for. Suggested things to write down: **what we built** (link to the page, test, or document), **why our version serves SR&C better** where we changed his idea, and **what is not finished** (be honest; the judges asked for that).
