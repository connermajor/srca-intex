# Documentation Index

| Document | What it is |
|---|---|
| [LOCAL-DEV.md](LOCAL-DEV.md) | **Start here:** how to run the site on your own computer in about 10 minutes |
| [PLAN-THURSDAY.md](PLAN-THURSDAY.md) | **Who does what until the deadline:** the split for Heber, Sharon and Conner, the rules, what we are not building, and the Thursday schedule |
| [DEPLOY.md](DEPLOY.md) | **How to put a change on the live site:** one-time setup, the five-minute update, database changes, and how to go back. Written for teammates |
| [TEAM-STATUS.md](TEAM-STATUS.md) | **Who is working on what:** a checklist per person plus an "up for grabs" list. Claim before you start so we do not build the same thing |
| [PLAN.md](PLAN.md) | The team plan: dates, roles, status, next tasks, day-by-day |
| [build-vs-buy.md](build-vs-buy.md) | Build, configure, or buy for the CRM, site management, and email, with a recommendation |
| [threat-model.md](threat-model.md) | What we protect, who might attack, what we did, and what is still open |
| [privacy-policy.md](privacy-policy.md) | Draft privacy policy for the public site, with the promises the code must keep |
| [pitch/PITCH-OUTLINE.md](pitch/PITCH-OUTLINE.md) | The 20-minute Friday pitch: slide-by-slide outline, timing, speaker notes, demo scripts. The deck is `pitch/srca-intex-pitch-skeleton.pptx` |
| [pitch/QA-PREP.md](pitch/QA-PREP.md) | The questions judges are likely to ask, with honest answers and what to re-check Thursday night |
| [is404/handoff.md](is404/handoff.md) | **The IS 404 PDF**, pre-written from our design with red blanks to fill from the real environment. Build with `node docs/is404/build-handoff-pdf.mjs` (`--final` to submit). Includes the labeled architecture diagram |
| [is404/email-setup-guide.md](is404/email-setup-guide.md) | **Email from our own domain:** Amazon SES with DKIM, SPF (custom MAIL FROM) and DMARC, click-by-click including the Squarespace DNS records, the sandbox warning, a header test, and what to do if AWS is slow |
| [STAFF-SIGNOFF-TEST.md](STAFF-SIGNOFF-TEST.md) | **The brief's sign-off test, for a non-developer stand-in:** setup, the three tasks (publish an update, approve an entry, export the CRM), what to write down, and how to report it honestly |
| [DEMO-RUN-SHEET.md](DEMO-RUN-SHEET.md) | **Friday's live demo, click by click:** the data to enter on the live site, a pre-flight checklist, the three demos with what to say, and what to do if something breaks |
| [SUBMISSION.md](SUBMISSION.md) | **Thursday's hand-in:** the six things to submit, where each file is and how it is made, and a last-minute checklist |
| [ai/ai-services.md](ai/ai-services.md) | **The AI inquiry helper:** service (the Anthropic API, with Amazon Bedrock as an alternative), exactly what data is sent, cost, behavior when down, the 30-inquiry accuracy test, how to turn it on, and the one function the CRM screen calls |
| [ai-disclosure-statement.md](ai-disclosure-statement.md) | Draft of the AI disclosure statement due Thursday, built from the log. Each teammate completes their own parts |
| [admin-guide.md](admin-guide.md) | **For SR&C staff:** signing in, two-step verification, adding people, roles, lost phones, the audit log |
| [runbook.md](runbook.md) | **For the technical maintainer:** health checks, deploying, database changes, secrets, restores, email problems |
| [inquiry-and-email.md](inquiry-and-email.md) | The inquiry form and email pieces, and exactly how the route and CRM must use them |
| [trello-backlog.md](trello-backlog.md) | The work log so far and a board-shaped list of cards (our team's real board is in Trello; use this for descriptions and checks, do not import it) |
| [content-needed.md](content-needed.md) | What we still need from SR&C (names, partners, reports, locations, consent) |
| [../brand/BRAND.md](../brand/BRAND.md) | The brand guide: logo files and use, colors with contrast ratios, type, photo guidance |
| [field-api.md](field-api.md) | The contract between the field app on the phone and the server |
| [is401/problem-solution-matrix-draft.md](is401/problem-solution-matrix-draft.md) | Draft wording for the IS 401 problem/solution matrix (suggestions for Sharon) |
| [is401/faculty-notes-2026-11-30.md](is401/faculty-notes-2026-11-30.md) | Notes from the faculty talk and what they mean for our design |
| [is404/cost-and-region.md](is404/cost-and-region.md) | **Monthly cost estimate and hosting region choice:** exact prices (read from AWS on 2026-12-02), what we measured, why us-west-2 and not Sydney, what would change that |
| [is404/aws-setup-guide.md](is404/aws-setup-guide.md) | Click-by-click AWS setup: network, database, secrets, Beanstalk, HTTPS, email, backups, cost |

The `is402` and `is404` folders are where the course deliverables will be collected.

Also at the top of the repository: `README.md` (how to run it), `CLAUDE.md` (rules for everyone's AI assistant), `AI-DISCLOSURE.md` (the running log behind Thursday's statement).
