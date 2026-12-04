# AI Disclosure Statement (Draft)

*Due with everything else on Thursday 12/3, 11:59 PM. The brief says: "Include an AI disclosure statement explaining what you used AI for and what you did yourselves." This draft is built from our running log (`AI-DISCLOSURE.md`) and from the project history, so every claim here can be checked. Two kinds of marker are left in this draft. `[CONFIRM: name ...]` means the sentence was drafted from the record (our log, the commit history, the code) and that person must read it, fix anything wrong and delete the marker. `[FILL: name ...]` means only that person can say it. Do not submit while any marker remains, and delete any sentence that is not true for you.***

**Team:** Sharon, Heber, Conner. A fourth teammate, Carlos, was assigned to the team but was never able to take part in the project. **Project:** the SR&C website, admin site, and field app.

## 1. Summary

We used AI tools, mainly Claude (Anthropic) through Claude Code, as a pair-programming and writing assistant on most parts of this project. Sharon also used Gemini (Google) and ChatGPT (OpenAI) [CONFIRM: Sharon]. AI wrote a large share of the first drafts of code, tests, documentation, and slides. The team decided what to build and why, chose the stack, set the rules the AI had to follow (for example, no secrets or personal data given to it and no AWS credentials touched by it), read and tested what it produced, ran every AWS step ourselves, and rejected or corrected AI output when it was wrong. We own everything we submit, and each of us can explain any part of it. [FILL: confirm this paragraph is true for the whole team; edit if not.]

## 2. Tools Used

| Tool | Who used it | For what |
|---|---|---|
| Claude (Anthropic), through Claude Code on a laptop | Conner | Planning, code, tests, documentation, the logo files, the pitch skeleton, checks (details below) |
| Claude Haiku 5.5 (Anthropic), called through the Anthropic API | Part of the product, not a tool a teammate uses | Suggesting an inquiry's type, pillar, owner and priority, and drafting a reply for staff to edit. Live since 2026-12-03 on Heber's personal Anthropic key; SR&C gets its own key at handoff (see section 8) |
| Claude (Anthropic), through Claude Code | Heber | Design system and pages (home, About, Get Involved, the map, the staff dashboard and metrics), the data-model migration and notes, the lite CRM, the AI suggestion panel, and the custom-domain and HTTPS setup (from his own log entries) [CONFIRM: Heber] |
| Gemini (Google) and ChatGPT (OpenAI) [CONFIRM: Sharon, is this right?] | Sharon | The brand palette, the homepage and navigation redesign, and applying the chosen logo (from her commits on 2026-12-01 and 12-02) [FILL: Sharon, confirm what the AI did for you] |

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
- Wrote the server side of the field app (saving entries and photos exactly once), the review queue where a second person approves entries, the projects screen, the results calculated from approved entries, and (for a time) a "Page Text" feature where staff edited page words with drafts, publishing and version history. That feature was built and tested, then removed by team decision on 2026-12-03 (see section 4, Decisions).
- Wrote the AI inquiry helper (suggests a type, pillar, owner and priority and drafts a reply; falls back to plain keyword rules when the AI is off or down) and its 30 labeled test inquiries.

**Tests and quality checks**
- Wrote the automated tests (more than 230 end-to-end and unit tests, a real-browser airplane-mode test, and automated accessibility and page-size checks) and ran dependency, secret, and speed audits.

**Documentation and design**
- Wrote the AWS setup guide, the build-vs-buy comparison, the threat model, the privacy policy draft, the admin guide, the runbook, the faculty-notes summary, the IS 404 handoff template, and this statement's draft.
- Generated the placeholder logo and the brand guide, the architecture diagram, and the pitch deck skeleton and judge Q&A sheet.

**Infrastructure as code**
- Wrote the CloudFormation template for the network. (A person must deploy it; AI never ran anything in AWS.)
- Wrote the PowerShell scripts a person runs to set up roles, the bucket and secrets, the database, the web servers, the spending alarm and email (Amazon SES), a script that collects the evidence for the IS 404 handoff, and a script that builds the code zip for IS 403 after scanning it for secrets. A person ran every one of them.

**Heber** (from his own 27 log entries) [CONFIRM: Heber]
- Restyled the public and admin site: the design system, the colors, the home page, and the wording of "How We Work" and Job Creation.
- Built the 2NF and 3NF tabs of the design sheet from his own 1NF, then the 3NF migration, sample data, the data-model notes and the ERD generator.
- Built the Our Work map (with a full-screen mode and project cards), the lite CRM (stages, owners, tags, timeline, consent history, audited CSV export), the staff layout, the staff dashboard and Insights page (impact, supporters and trend charts), and the AI suggestion panel in the CRM.
- Added "Meet the Family", the field photos and the reorganized sections to the About page, and turned Contact into the Get Involved page with a form that changes with the kind of supporter.
- Set up the custom domain in the AWS and Squarespace consoles: the certificate, the DNS records, the HTTPS listener and the redirect.

**Sharon** (from her commits; the log has no entries from her) [FILL: Sharon]
- Moved the site to the official brand palette, redesigned the homepage and navigation, and applied the chosen logo. [FILL: Sharon, say what Gemini and ChatGPT each did for this, and what you did yourself.]

## 4. What We Did Ourselves

- **Decisions.** We chose the technology stack and the hosting region, decided to build the CRM instead of buying one, decided which wishlist items to change or not build this week (for example, the University Project Board and AI donor updates), removed the Page Text editor on 2026-12-03 because we did not want anyone but the person who manages the site to change public text (this leaves the brief's "drafts and version history" item for site management unmet, and we say so), folded the Contact page into Get Involved (two doors to one team split the inbox) and Our Businesses into Our Work (the businesses are part of the work), moved the AI helper from Amazon Bedrock to the Anthropic API because AWS refused our account any quota, and set the rules the AI worked under.
- **Understanding the client.** We attended the kickoff and the faculty talk, took the meeting notes, and read the client's materials. The service-project pitch ("Solomon Connections") was written by Sharon: she took her own notes by hand, gave them to ChatGPT to organize, and the team then helped cut the result down.
- **Review.** Every change reached the main branch through a pull request that was read and approved by a team member, with automated checks passing.
- **AWS.** Only people touched the AWS console and credentials. We ran every AWS step ourselves. [CONFIRM: Heber] Conner ran the scripts for the network, roles, bucket and secrets, database, web servers, spending alarm and email setup, the database setup in a private CloudShell, the backup restore test (2026-12-03), the final deploys and the evidence run for the handoff. Heber set up the custom domain, certificate, DNS records and HTTPS listener in the consoles. Where we changed the guide: the private CloudShell has no internet, so files go in through S3; the restore form must be Single-AZ; and AWS would not let our account use any AI model (section 8).
- **Data.** Heber designed the data model: he made the 1NF and the normalization steps himself, used Claude Code to build the 2NF and 3NF tabs, the migration, sample data and the ERD generator from them, and reviews the SQL and the documented differences before merging. [CONFIRM: Heber]
- **Product ownership and process.** Sharon led the problem/solution matrix and the daily FigJam submissions. Heber is the Scrum Master, and Sharon is the Product Owner; both also build. [CONFIRM: Heber, that you ran the Trello burndown and the time tracking.]
- **Testing on real devices.** Conner tested the authenticator-app sign-in on the live site with his own phone on 2026-12-02 (set up, sign out, sign in with a code). The field app was tested in real Chrome with phone and slow-3G settings and in the automated airplane-mode test. On 2026-12-03 Conner ran the full field-app audit on his own iPhone (installing it to the Home Screen, signing in, recording projects and entries, and syncing), and everything worked. His one piece of feedback, that Send Now should visibly show it is working, led to a spinning icon and a "Sending" label, which Claude Code built and an automated test now checks. Two things went wrong on the way and he caught them himself: an older installed copy of the app had to be deleted and reinstalled to pick up the redesign, and the project and business pickers showed only "Choose one" until he signed in inside the app. On 2026-12-03 a stand-in for SR&C staff, Conner's wife, who has no technical background, ran the staff sign-off test using only the admin guide. She approved a field entry and exported the CRM on her own, without hesitating or needing help, in about 10 minutes. The third task, publishing a change to a page's text, was not part of the test because we removed that feature (see section 4, Decisions). SR&C's own staff should repeat the test at handoff. Conner and Heber each also ran the offline field flow on their own phones (record in airplane mode, then sync), and it worked. The brief's acceptance test, 10 entries with photos recorded offline and then synced with none lost or duplicated, runs automatically in a real browser on every change (`npm run test:field`).
- **Accessibility.** An automated WCAG 2.2 AA check (axe-core) runs on every public and admin page, at desktop and phone width, on every pull request. Conner also completed the manual WCAG 2.2 AA checks on 2026-12-03 (keyboard, focus, zoom and reflow, target size, forms, sign-in, screen reader). The checklist and the limits are in `docs/accessibility.md`.
- **Pitch and rehearsal.** The deck's content and the judge Q&A were drafted by Conner with Claude Code from SR&C's briefing and our own test results; Sharon designs the deck. All three of us have started rehearsing. Sharon has mostly used ChatGPT for ideas on how to split the presentation time; she uses ChatGPT for all of her AI work, except for ideas for generated images and video, which came from Gemini. [CONFIRM: Sharon]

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
| [FILL: Heber and Sharon, anything the AI got wrong in your own work that you caught] | [FILL: how you caught it] |

## 7. Safeguards About Data and Credentials

- **No secrets to AI.** We did not give AI tools passwords, access keys, or authenticator codes. The AI had no access to our AWS account or credentials. Secrets in the product live in AWS Secrets Manager, never in the repository.
- **No personal data about the people SR&C serves.** The AI was given SR&C's public briefing and the project brief only. No names, photos, or private records of beneficiaries were used. Our sample data is invented.
- **Our own teammates' details** (such as emails) are not in the repository. The AI assistant did see Conner's work email address and AWS account numbers and resource names in the conversation while we set up email and the handoff evidence. It also saw Conner's BYU and Gmail addresses, which Conner chose to put on the public Get Involved page as a placeholder contact until SR&C names its own staff. It never saw a password, access key, authenticator code, recovery code, or the Anthropic API key (Heber stored that in Secrets Manager himself; only its name appears in our configuration). [CONFIRM: Heber]

## 8. AI Inside the Product

The brief asks for AI features that save staff time, and requires the following. Built: inquiry triage and a drafted reply. Not built, by choice: donor updates and newsletters. **Running on a real model since 2026-12-03:** Claude Haiku 5.5, called through the Anthropic API. We first built it for Amazon Bedrock, but AWS refused Claude Haiku 5.5 on our new account (a 403 error) and then capped the daily tokens on Haiku 4.5 ("Too many tokens per day"), and AWS told us a new request would not change the outcome. So Heber switched the helper to the Anthropic API using his own personal API key, stored in AWS Secrets Manager and passed to the site as a reference, never as plain text. **This means the visitor's message, with emails, links and phone numbers blanked out first, now leaves our AWS account and goes to Anthropic.** The helper still falls back to plain keyword rules if the model is slow, down or gives an unusable answer. Before go-live, SR&C should create its own Anthropic key, the privacy policy should name Anthropic, and Heber's key should be deleted. The details are in `docs/ai/ai-services.md`.

| Requirement from the brief | Our answer |
|---|---|
| Which AI service is used | Claude Haiku 5.5 through the Anthropic API (outside our AWS account), using Heber's personal key held in Secrets Manager. The code can also use Amazon Bedrock, which is kept as a switch-back if AWS ever grants quota. If neither is configured, or either fails, our own keyword rules answer |
| What data it receives | Only the visitor's message, with email addresses, links and phone numbers blanked out first, plus up to three short answers from the form. Never the person's name, email or phone, never photos, nothing about the people SR&C serves. A name the visitor types inside their own message is not removed (`docs/ai/ai-services.md`) |
| Monthly cost | About 1,000 input and 200 output tokens per inquiry, so a few cents at a few dozen inquiries a month, charged to Heber's personal Anthropic account for now. [CONFIRM: Heber, whether you set a spending limit on the key] |
| What the feature does when the service is unavailable | Staff still get a suggestion, from plain keyword rules, and the screen names which engine made it. The public form never calls the AI, so visitors are never affected. We tested this by simulating failures |
| A human approves everything before it reaches anyone outside SR&C | The CRM screen shows the suggestion and staff Accept it or change it, and every accept or override is logged. The drafted reply sits in an editable box marked "Never sent from here"; nothing in the code sends it. Staff copy it into their own email. The model's answer is also checked against fixed lists, so a message that says "ignore your instructions" cannot make it return anything else |
| Accuracy on at least 30 real or realistic inquiries | The keyword fallback gets the inquiry type right on 30 of 30 of our own test messages, but one person wrote both the messages and the keywords, so that is not evidence about real visitors. The model (Claude Haiku 5.5 on the Anthropic API, run 2026-12-03, all 30 answered by the model): inquiry type 27 of 30, pillar 28 of 30, priority 18 of 30, all three correct for 16 of 30. Priority is its weak spot (12 of its 14 misses, as often too high as too low), which is one reason a person approves every suggestion. The keyword rules' full result on our 30 messages: inquiry type 30 of 30, pillar 24 of 30, priority 29 of 30, all three correct for 23 of 30. The misses were the pillar on messages that mention two pillars or none, and one priority we scored differently. We did not get messages written by teammates in time, so we do not claim these numbers for real visitors. |

## 9. Each Person's Statement

Each teammate writes a short paragraph in their own words. Honest and specific beats long.

**Sharon:** I used Gemini and ChatGPT [CONFIRM: Sharon] for [CONFIRM: the official brand palette, the homepage and navigation redesign, and applying the chosen logo]. What I did myself: [FILL: Sharon]. One thing the AI got wrong, or that I changed: [FILL: Sharon].

**Heber:** I used Claude Code to build and restyle the site's pages, the map, the CRM, the dashboard and the AI suggestion panel, and to build the 2NF and 3NF tabs and the migration from my own 1NF. I chose the direction (colors, photos and wording), checked every sentence about SR&C against what they told us, kept the accessibility contrast, and ran the accessibility, page-weight and test checks before merging. I designed the normalization steps myself and review the SQL before it merges. [CONFIRM: Heber, put this in your own words.] One thing the AI got wrong, or that I changed: [FILL: Heber].

**Conner:** I used Claude Code as an assistant for planning, code, tests, documentation, the AWS setup scripts and the pitch. I set the direction, chose the stack and the hosting setup, reviewed and approved the pull requests, ran every AWS step myself, and kept all credentials away from the AI. The AI wrote most first drafts of the field app's server side, the review queue, the AI inquiry helper, the email setup and the handoff documents; I read and tested what it produced and I can explain any part of the system. The AI was wrong several times (see section 6), and several of those were caught by our own tests, by checking the live system, or by asking who had written what. [FILL: Conner, read this paragraph and change anything that is not true for you or not in your own words, then delete this marker.]

## 10. Our Commitment

We understand that AI tools are encouraged in this project and that we are responsible for everything we submit. We read it, we tested it, and we can explain how it works and how it handles bad input.

*Signed: Sharon, Heber, Conner*  [FILL: date, once all three have read it]
