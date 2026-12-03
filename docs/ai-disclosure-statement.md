# AI Disclosure Statement (Draft)

*Due with everything else on Thursday 12/3, 11:59 PM. The brief says: "Include an AI disclosure statement explaining what you used AI for and what you did yourselves." This draft is built from our running log (`AI-DISCLOSURE.md`) and from the project history, so every claim here can be checked. **Red `[FILL ...]` items are for each teammate to complete about their own work. Do not submit while any remain, and delete any sentence that is not true for you.***

**Team:** Sharon, Heber, Conner. A fourth teammate, Carlos, was on the team at the start and is no longer working on the project [FILL: Conner, add the date if you want it stated]. **Project:** the SR&C website, admin site, and field app.

## 1. Summary

We used AI tools, mainly Claude (Anthropic) through Claude Code, as a pair-programming and writing assistant on most parts of this project. AI wrote a large share of the first drafts of code, tests, documentation, and slides. The team decided what to build and why, chose the stack, set the rules the AI had to follow (for example, no secrets or personal data given to it and no AWS credentials touched by it), read and tested what it produced, ran every AWS step ourselves, and rejected or corrected AI output when it was wrong. We own everything we submit, and each of us can explain any part of it. [FILL: confirm this paragraph is true for the whole team; edit if not.]

## 2. Tools Used

| Tool | Who used it | For what |
|---|---|---|
| Claude (Anthropic), through Claude Code on a laptop | Conner | Planning, code, tests, documentation, the logo files, the pitch skeleton, checks (details below) |
| Amazon Bedrock (a Claude model), called from our own AWS account | Part of the product, not a tool a teammate uses | Suggesting an inquiry's type, pillar, owner and priority, and drafting a reply for staff to edit. Not running today: AWS refused model access for our account, so keyword rules are used (see section 8) |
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
- Wrote the server side of the field app (saving entries and photos exactly once), the review queue where a second person approves entries, the projects screen, the results calculated from approved entries, and the "Page Text" feature where staff edit page words with drafts, publishing and version history.
- Wrote the AI inquiry helper (suggests a type, pillar, owner and priority and drafts a reply; falls back to plain keyword rules when the AI is off or down) and its 30 labeled test inquiries.

**Tests and quality checks**
- Wrote the automated tests (more than 230 end-to-end and unit tests, a real-browser airplane-mode test, and automated accessibility and page-size checks) and ran dependency, secret, and speed audits.

**Documentation and design**
- Wrote the AWS setup guide, the build-vs-buy comparison, the threat model, the privacy policy draft, the admin guide, the runbook, the faculty-notes summary, the IS 404 handoff template, and this statement's draft.
- Generated the placeholder logo and the brand guide, the architecture diagram, and the pitch deck skeleton and judge Q&A sheet.

**Infrastructure as code**
- Wrote the CloudFormation template for the network. (A person must deploy it; AI never ran anything in AWS.)
- Wrote the PowerShell scripts a person runs to set up roles, the bucket and secrets, the database, the web servers, the spending alarm and email (Amazon SES), a script that collects the evidence for the IS 404 handoff, and a script that builds the code zip for IS 403 after scanning it for secrets. A person ran every one of them.

[FILL: each teammate adds the AI-assisted work they did, for example "Heber used ___ to draft ___".]

## 4. What We Did Ourselves

- **Decisions.** We chose the technology stack and the hosting region, decided to build the CRM instead of buying one, decided which wishlist items to change or not build this week (for example, the University Project Board and AI donor updates), and set the rules the AI worked under.
- **Understanding the client.** We attended the kickoff and the faculty talk, took the meeting notes, and read the client's materials. The service-project pitch ("Solomon Connections") was written by the team. [FILL: confirm who wrote it and whether AI helped.]
- **Review.** Every change reached the main branch through a pull request that was read and approved by a team member, with automated checks passing.
- **AWS.** Only people touched the AWS console and credentials. We ran every AWS step ourselves. [FILL: who did which step, and what you changed from the guide.]
- **Data.** Heber designed the data model (the normalization workbook, the ERD, and the SQL script). [FILL: Heber, describe your own work and any AI help.]
- **Product ownership and process.** Sharon led the problem/solution matrix and the daily FigJam submissions. Heber is the Scrum Master, and Sharon is the Product Owner; both also build. Carlos held the Scrum Master role at the start and stopped working on the project. [FILL: Heber, confirm who has run the Trello burndown and time tracking since.]
- **Testing on real devices.** [FILL: who tested the sign-in QR code with an authenticator app, and who tried the field app on an Android phone, and what you found.]
- **Pitch and rehearsal.** [FILL: who rehearsed what, and what you changed from the skeleton.]

## 5. How We Checked the AI's Work

- **Automated tests run on every change** (more than 230 tests, plus real-browser checks for the offline field app and for accessibility on every page). A change cannot be merged with failing checks.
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
| A database query for the editable page text used one value as two different types, so the first save would have failed | Our own tests against a real database, before it shipped |
| Our IS 404 handoff said we ran one server, had rolling deploys and CloudWatch logs, had a tested restore, and had no AI service; none of that matched what was deployed | Going through the document line by line against the deployment scripts. We fixed the text and the script, and left the restore as a blank until it is really done |
| The deploy script set email to "log only" on every deploy, so an ordinary redeploy would have switched real email back off | Reasoning about the redeploy path, then a test written to fail if it happened |
| Our email guide told us to add a DMARC record, but the domain already had one, and two would have broken it | Looking up the domain's live DNS instead of trusting the guide |
| The first 30/30 score for the keyword fallback looked like good accuracy, but one person wrote both the test messages and the keywords | Asking who wrote what. We do not call it accuracy and we are adding messages written by other teammates |
| A sentence in our AI documentation said the contact form warns visitors not to include private details, but it did not | Checking the page template before publishing the claim; the sentence became a to-do |
| The code-zip tool refused to build because it treated Amazon's public certificate file as a secret, and its own test file looked like a private key | Running it on the real repository, not only on test data |
| [FILL: anything else you caught, in your own work] | [FILL] |

## 7. Safeguards About Data and Credentials

- **No secrets to AI.** We did not give AI tools passwords, access keys, or authenticator codes. The AI had no access to our AWS account or credentials. Secrets in the product live in AWS Secrets Manager, never in the repository.
- **No personal data about the people SR&C serves.** The AI was given SR&C's public briefing and the project brief only. No names, photos, or private records of beneficiaries were used. Our sample data is invented.
- **Our own teammates' details** (such as emails) are not in the repository or in prompts. [FILL: confirm.]

## 8. AI Inside the Product

The brief asks for AI features that save staff time, and requires the following. Built: inquiry triage and a drafted reply. Not built, by choice: donor updates and newsletters. **Not running on a real model today:** AWS would not let our account use one. On 2026-12-03 we tried Claude Haiku 5.5 on Amazon Bedrock; both the console Playground and the command line returned a 403 error ("not available for this account... contact AWS Sales"), and the other low-cost models we tried were refused as well. We could not change that from our side, so the helper runs on plain keyword rules, which is also the behavior the brief asks us to document for when the AI service is unavailable. We chose not to bolt on a different AI service before the deadline: it would send visitors' messages outside our AWS account and needs a paid key and a privacy decision that belong to SR&C. How SR&C switches a model on later is in `docs/ai/ai-services.md`.

| Requirement from the brief | Our answer |
|---|---|
| Which AI service is used | Amazon Bedrock inside our own AWS account, called with the web servers' AWS role (no API key to leak). **Designed for** a Claude model on Bedrock, **not enabled** (AWS refused access). Today: our own keyword rules |
| What data it receives | Only the visitor's message, with email addresses, links and phone numbers blanked out first, plus up to three short answers from the form. Never the person's name, email or phone, never photos, nothing about the people SR&C serves. A name the visitor types inside their own message is not removed (`docs/ai/ai-services.md`) |
| Monthly cost | About 1,000 input and 200 output tokens per inquiry, so a few cents at a few dozen inquiries a month. **$0 today**, because no model is enabled. |
| What the feature does when the service is unavailable | Staff still get a suggestion, from plain keyword rules, and the screen names which engine made it. The public form never calls the AI, so visitors are never affected. We tested this by simulating failures |
| A human approves everything before it reaches anyone outside SR&C | The CRM screen shows the suggestion and staff Accept it or change it, and every accept or override is logged. The drafted reply sits in an editable box marked "Never sent from here"; nothing in the code sends it. Staff copy it into their own email. The model's answer is also checked against fixed lists, so a message that says "ignore your instructions" cannot make it return anything else |
| Accuracy on at least 30 real or realistic inquiries | The keyword fallback gets the inquiry type right on 30 of 30 of our own test messages, but one person wrote both the messages and the keywords, so that is not evidence about real visitors. The model: **not run**, because AWS refused access. The keyword rules' full result on our 30 messages: inquiry type 30 of 30, pillar 24 of 30, priority 29 of 30, all three correct for 23 of 30. The misses were the pillar on messages that mention two pillars or none, and one priority we scored differently. We did not get messages written by teammates in time, so we do not claim these numbers for real visitors. |

## 9. Each Person's Statement

Each teammate writes a short paragraph in their own words. Honest and specific beats long.

**Sharon:** [FILL: which tools you used and for what; what you did yourself; one thing the AI got wrong or that you changed.]

**Heber:** [FILL]

**Conner:** I used Claude Code as an assistant for planning, code, tests, documentation, the AWS setup scripts and the pitch. I set the direction, chose the stack and the hosting setup, reviewed and approved the pull requests, ran every AWS step myself, and kept all credentials away from the AI. The AI wrote most first drafts of the field app's server side, the review queue, the AI inquiry helper, the editable page text, the email setup and the handoff documents; I read and tested what it produced and I can explain any part of the system. The AI was wrong several times (see section 6), and several of those were caught by our own tests, by checking the live system, or by asking who had written what. [FILL: Conner, read this paragraph and change anything that is not true for you or not in your own words, then delete this marker.]

## 10. Our Commitment

We understand that AI tools are encouraged in this project and that we are responsible for everything we submit. We read it, we tested it, and we can explain how it works and how it handles bad input.

*Signed: Sharon, Heber, Conner*  [FILL: date]
