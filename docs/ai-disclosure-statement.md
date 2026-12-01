# AI Disclosure Statement (Draft)

*Due with everything else on Thursday 12/3, 11:59 PM. The brief says: "Include an AI disclosure statement explaining what you used AI for and what you did yourselves." This draft is built from our running log (`AI-DISCLOSURE.md`) and from the project history, so every claim here can be checked. **Red `[FILL ...]` items are for each teammate to complete about their own work. Do not submit while any remain, and delete any sentence that is not true for you.***

**Team:** Sharon, Carlos, Heber, Conner. **Project:** the SRCA website, admin site, and field app.

## 1. Summary

We used AI tools, mainly Claude (Anthropic) through Claude Code, as a pair-programming and writing assistant on most parts of this project. AI wrote a large share of the first drafts of code, tests, documentation, and slides. The team decided what to build and why, chose the stack, set the rules the AI had to follow (for example, no secrets or personal data given to it and no AWS credentials touched by it), read and tested what it produced, ran every AWS step ourselves, and rejected or corrected AI output when it was wrong. We own everything we submit, and each of us can explain any part of it. [FILL: confirm this paragraph is true for the whole team; edit if not.]

## 2. Tools Used

| Tool | Who used it | For what |
|---|---|---|
| Claude (Anthropic), through Claude Code on a laptop | Conner | Planning, code, tests, documentation, the logo files, the pitch skeleton, checks (details below) |
| [FILL: tool] | [FILL: person] | [FILL: what for] |
| [FILL: tool] | [FILL: person] | [FILL: what for] |

The repository's `AI-DISCLOSURE.md` is the running log: one line per meaningful use, with what the AI did and what we did ourselves.

## 3. What AI Did

These are the areas where AI produced a first draft that a person then reviewed. Each links to what exists in the repository.

**Planning and project management**
- Read the project brief and the client's presentation and drafted the project plan, the day-by-day schedule, the scope tiers, and suggested work splits (`docs/PLAN.md`).
- Drafted the text of the Trello backlog and a draft wording for the problem/solution matrix (suggestions only; Sharon owns the real matrix).

**Software (the website, admin site, and field app)**
- Adapted the starter application from our earlier IS 403 project and removed that project's content.
- Wrote the first version of: the offline field app (saving on the phone, photo shrinking, safe resending), staff login with three roles, two-step verification with recovery codes, the audit log, the staff dashboard numbers and the exchange-rate lookup (our external API call), the inquiry-form rules and spam checks, the five-business-day calculation, the safe CSV export, and the mail sender and email templates.
- Wrote the public pages' structure and styling.

**Tests and quality checks**
- Wrote the automated tests (61 end-to-end and unit tests, a real-browser airplane-mode test, and automated accessibility and page-size checks) and ran dependency, secret, and speed audits.

**Documentation and design**
- Wrote the AWS setup guide, the build-vs-buy comparison, the threat model, the privacy policy draft, the admin guide, the runbook, the faculty-notes summary, the IS 404 handoff template, and this statement's draft.
- Generated the placeholder logo and the brand guide, the architecture diagram, and the pitch deck skeleton and judge Q&A sheet.

**Infrastructure as code**
- Wrote the CloudFormation template for the network. (A person must deploy it; AI never ran anything in AWS.)

[FILL: each teammate adds the AI-assisted work they did, for example "Heber used ___ to draft ___".]

## 4. What We Did Ourselves

- **Decisions.** We chose the technology stack and the hosting region, decided to build the CRM instead of buying one, decided which wishlist items to change or not build this week (for example, the University Project Board and AI donor updates), and set the rules the AI worked under.
- **Understanding the client.** We attended the kickoff and the faculty talk, took the meeting notes, and read the client's materials. The service-project pitch ("Solomon Connections") was written by the team. [FILL: confirm who wrote it and whether AI helped.]
- **Review.** Every change reached the main branch through a pull request that was read and approved by a team member, with automated checks passing.
- **AWS.** Only people touched the AWS console and credentials. We ran every AWS step ourselves. [FILL: who did which step, and what you changed from the guide.]
- **Data.** Heber designed the data model (the normalization workbook, the ERD, and the SQL script). [FILL: Heber, describe your own work and any AI help.]
- **Product ownership and process.** Sharon led the problem/solution matrix and the daily FigJam submissions; Carlos ran Trello, the burndown, and time tracking. [FILL: confirm and add detail.]
- **Testing on real devices.** [FILL: who tested the sign-in QR code with an authenticator app, and who tried the field app on an Android phone, and what you found.]
- **Pitch and rehearsal.** [FILL: who rehearsed what, and what you changed from the skeleton.]

## 5. How We Checked the AI's Work

- **Automated tests run on every change** (61 tests, plus real-browser checks for the offline field app and for accessibility on every page). A change cannot be merged with failing checks.
- **Known-answer checks.** The one-time-code generator for two-step sign-in is checked against the official test values published with the standard (RFC 6238), not against itself.
- **Fresh-clone test.** We downloaded the repository from GitHub into an empty folder and followed our own setup guide, twice.
- **Reading the code.** We read the pull requests. The PR checklist asks reviewers to confirm they understand all of the code, including anything an AI wrote.
- **Independent tools.** Dependency audit (0 known vulnerabilities), a scan of the code and its full history for secrets (none found), Lighthouse speed and accessibility scores, and axe accessibility checks.
- **Measured claims only.** Page sizes, speeds, and the offline behavior are measured by tests, not estimated. Anything we could not measure is marked as unverified in our documents.

## 6. Where the AI Was Wrong, and What Caught It

We keep this list because the brief asks us to "make sure it handles edge cases and bad input sensibly" and to own the result.

| What went wrong | How we found it |
|---|---|
| The logo generator produced broken coordinates for some letters, so "Rise & Care" was cut off in the logo | Looking at the rendered logo; we added a check that fails if a broken value appears |
| A database setting copied from an earlier project (row-level security with no policies) would have locked the application out of its own tables once it ran with a least-privilege database account | A test that uses a real restricted database role |
| The example settings file (`.env.example`) was never uploaded to GitHub because of a leftover ignore rule, so the first step of our setup guide would have failed for everyone | The fresh-clone test |
| A table on the audit-log page could not be scrolled with a keyboard on a phone-sized screen | The automated accessibility check in CI |
| A merge dropped a line from a test file, which broke it | Running the tests after the merge |
| A drafted test was stricter than reality (it flagged harmless text) | Reading why the test failed instead of silencing it |
| A sample address in a form field (`/ok/../../etc`) was accepted by our own rules | A test of hostile inputs |
| [FILL: anything else you caught, in your own work] | [FILL] |

## 7. Safeguards About Data and Credentials

- **No secrets to AI.** We did not give AI tools passwords, access keys, or authenticator codes. The AI had no access to our AWS account or credentials. Secrets in the product live in AWS Secrets Manager, never in the repository.
- **No personal data about the people SRCA serves.** The AI was given SRCA's public briefing and the project brief only. No names, photos, or private records of beneficiaries were used. Our sample data is invented.
- **Our own teammates' details** (such as emails) are not in the repository or in prompts. [FILL: confirm.]

## 8. AI Inside the Product

The brief asks for AI features that save staff time, and requires the following. [FILL: complete when the AI features are built; if they are not built, say so plainly.]

| Requirement from the brief | Our answer |
|---|---|
| Which AI service is used | [FILL: service and model] |
| What data it receives | [FILL: for example, only the text of an inquiry; never names of people served; never photos] |
| Monthly cost | [FILL: $__] |
| What the feature does when the service is unavailable | [FILL: for example, inquiries are saved and staff handle them by hand] |
| A human approves everything before it reaches anyone outside SRCA | [FILL: how it is enforced in the screens] |
| Accuracy on at least 30 real or realistic inquiries | [FILL: __ of __ correct, and what the mistakes were] |

## 9. Each Person's Statement

Each teammate writes a short paragraph in their own words. Honest and specific beats long.

**Sharon:** [FILL: which tools you used and for what; what you did yourself; one thing the AI got wrong or that you changed.]

**Carlos:** [FILL]

**Heber:** [FILL]

**Conner:** [FILL: draft to edit: "I used Claude Code as an assistant for planning, code, tests, and documentation. I set the direction, chose the stack and the hosting setup, reviewed and approved the pull requests, ran the AWS steps myself, and kept all credentials away from the AI. I can explain any part of the system. The AI was wrong several times (see section 6) and our tests and checks caught it."]

## 10. Our Commitment

We understand that AI tools are encouraged in this project and that we are responsible for everything we submit. We read it, we tested it, and we can explain how it works and how it handles bad input.

*Signed: Sharon, Carlos, Heber, Conner*  [FILL: date]
