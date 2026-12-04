# Pitch Outline (20 Minutes)

Generated from `docs/pitch/build_pitch.py` (edit the slides there, then re-run it). The deck is `srca-intex-pitch-skeleton.pptx` next to this file.

**Red `[FILL ...]` items are placeholders for numbers or demo steps that exist only once a feature is built. Nothing marked `[FILL]` may be presented as fact.**

**Format (from the brief):** 20 minutes of pitch and tech demo, 5 of questions, then the judges deliberate and give feedback. The pitch has two jobs: win SR&C over, and make them trust that they can take it over. Every member must be able to explain any part of the system.

| # | Slide | Minutes | Suggested presenter |
|---|---|---|---|
| 1 | A Website That Works Where the Work Happens | 0.75 | Sharon |
| 2 | The Problems Under the Wishlist | 1.5 | Sharon |
| 3 | Where We Changed the Wishlist, and Why | 2 | Sharon + Heber |
| 3b | Late Changes, and Why | 0.75 | Sharon + Heber |
| 4 | Demo 1: A Donor's View | 2 | Conner |
| 5 | Demo 2: A Field Worker With No Signal | 2.5 | Conner |
| 6 | Demo 3: Staff Review, Approve, and Reply | 2 | Conner + Heber |
| 7 | Built for Cheap Phones and Slow Data | 1 | Conner |
| 8 | Trust and Safety | 1 | Heber |
| 9 | AI That Saves Time, With a Person in Charge | 1 | Conner |
| 10 | How It Is Built | 1.5 | Conner |
| 11 | What It Costs to Run | 0.75 | Conner |
| 12 | What Is Finished, and What Is Not | 1.25 | Conner |
| 13 | How SR&C Takes Over | 1 | Heber |
| 14 | How We Worked | 0.75 | Sharon |
| 15 | Thank You | 0.25 | Everyone |
| | **Total** | **20** | |

## 1. A Website That Works Where the Work Happens  (0.75 min, Sharon)

- Sharon  |  Heber  |  Conner

**Say:** Open with the client, not the technology. "SR&C helps families in the Solomon Islands stay in school, have clean water and safe homes, and find a first job. Its staff work in places with little or no signal. We built a site that works there, and that a small team can run." Introduce the four of us in one breath, say we will show it working for every kind of visitor and for staff, and say where we changed the wishlist and why.

## 2. The Problems Under the Wishlist  (1.5 min, Sharon)

- Donors and partners cannot tell whether SR&C is real, or whether it works (no web presence at all)
- Results live in people's heads and notebooks, and field staff often have no signal to enter them
- A small staff cannot answer every inquiry quickly
- Real people, including children, appear in stories and photos: consent and safety are not optional
- SR&C must be able to run this itself after we leave

**Say:** This is the heart of the case. The client gave us solutions (a map, a CRM, an app). Each one answers a problem. Say the problem first. Point out that the five groups who use it have very different conditions: US donors on desktop and phone with good internet; institutional funders who check governance closely; partners; the board and staff in the US; and field staff in the Solomon Islands on low-cost Android phones with slow, costly, or no data. About one in three people there use the internet (ITU 2024, from SR&C's own briefing). Use Sharon's problem/solution matrix as the backup.

## 3. Where We Changed the Wishlist, and Why  (2.75 min, Sharon + Heber)

| What he asked for | The problem underneath | What we did |
|---|---|---|
| Results typed on pages | Numbers go stale; funders do not trust them | Calculated from field entries a second person approved, each with an "as of" date |
| A separate CRM tool | Inquiries get lost; two systems to learn | A lite CRM in the same admin site: one login, one audit log. Our build-vs-buy paper says when to buy instead |
| AI that answers inquiries | Tiny staff, many inquiries | AI only drafts and sorts; a person approves everything; no personal details or photos reach it |
| A map of projects | Donors want proof it reached real places | Built: a map drawn only from approved field entries. It starts empty and fills as real places are approved |
| A University Project Board | Match student teams to real needs | Not built this week, on purpose. University groups already have a path on Get Involved into the CRM; the board comes next |
| Pijin version of the site | Reach local readers | English for the main audience (NGOs, donors); Pijin is a documented next step that needs a fluent reviewer |

**Say:** Spend the most time here: the brief says explaining our reasoning is part of the grade. Pick the two or three changes you can defend best and tell each as a story: "He asked for X. The problem is Y. So we did Z, and here is what that cost us." Be honest about anything he asked for that we did not build and why. The table is the backup; do not read it aloud. Heber covers the data design choices (approved entries, one database, consent records).

## 3b. Late Changes, and Why  (0.75 min, Sharon + Heber)

The brief says to explain the reasoning for each change. These came late (12/3), so say each as: it was asked for, here is the problem, here is what we did, here is what it cost.

| What the brief or client had | Why we changed it | What we did, and what it cost |
|---|---|---|
| Page editing with drafts and version history | Public words are what visitors trust most, and a wrong edit is public at once | Built and tested, then removed by team decision on 12/3. The site manager changes public text, so fewer people can. Cost: staff cannot fix a word without a developer, and the brief lists drafts and history |
| A separate Contact page with named people | Two doors to one team confuse visitors and split the inbox | One Get Involved page with one form and a Who to Contact block. SR&C has not named staff yet, so the student team is listed until it does |
| A separate Our Businesses page | The businesses are part of the work, not a separate story | Folded into the Our Work page, next to the map and photos |
| AI donor updates, and a screen to choose between two versions of one record | Real value, but both need more time to do well and to test | Not built; documented next steps. Entries are still never lost or doubled |
| AI through Amazon Bedrock (our own plan) | AWS refused our new account any quota for the model | Moved to the Anthropic API. Cost: redacted visitor text now leaves our AWS account; the privacy policy says so, and SR&C brings its own key |

**Say:** Be plain that two of these (page editing and the donor drafts) leave brief items unmet, and that we chose that. Judges respect a reason more than a claim that everything was built.

## 4. Demo 1: A Donor's View  (2 min, Conner)

- Home: mission and headline results, with the date they are current as of
- Our Work: one page per pillar; Accountability: how the money and the numbers are handled
- [FILL: Get Involved path, then the inquiry form submitted live; show the confirmation email arrive]
- Phone view and the Privacy Policy: nothing hidden

**Say:** DEMO SCRIPT (rehearse twice, have a recorded backup in case the network fails). 1) Open the site on the projector. Show the headline results and point at the "as of" line: "These are not typed into the page." 2) Click Our Work, then Accountability. 3) [FILL] Choose Get Involved, pick the donor path, send an inquiry using a prepared example. Show the confirmation. 4) Switch to a phone-sized window: it is the same site. Total 90 seconds. Do not narrate every click; narrate what the donor gets.

## 5. Demo 2: A Field Worker With No Signal  (2.5 min, Conner)

- Open the field app on a phone; turn on airplane mode
- Record entries with photos: saved on the phone, photos shrunk to about 150 KB
- Turn the signal back on: entries send by themselves, none lost, none doubled
- [FILL: show the 10 entries arrive in the admin review queue, count them out loud]

**Say:** This is the client's own acceptance test: record 10 entries with photos in airplane mode, reconnect, and see all of them in the admin site with nothing lost or duplicated. Do it live if you can with 3 entries and show the automated test proving 10 (it also drops 3 server answers on purpose to prove retries cannot duplicate). Say what makes it work in one sentence: every entry gets an ID on the phone, so a retry is recognised, and photos upload one at a time and resume. Mention honestly: editing the same record on two phones is the next step.

## 6. Demo 3: Staff Review, Approve, and Reply  (2 min, Conner + Heber)

- Sign in with a password and a code from the phone (two-step)
- [FILL: review queue: approve an entry; the public number changes and shows today's date]
- [FILL: the CRM: an inquiry arrives, the keyword rules suggest a type, pillar, owner and priority and a template draft reply (the screen names the engine), a person edits the draft and copies it into their own email; nothing is sent from the CRM]
- The audit log shows who did what

**Say:** Show the staff experience is simple (faculty asked for simplicity). Sign in. Approve one field entry and refresh the public Our Work page: the project's numbers move. Open the CRM, show an inquiry, the suggested category and drafted reply, edit one sentence, then copy it into your own email and set the status to Responded (the CRM never sends it for you: say so, it is a safety feature). Open the audit log and show your own actions in it. Heber can say how a staff member with no developer help does this (admin guide). [FILL] items depend on features still being built; cut any that are not finished and say so.

## 7. Built for Cheap Phones and Slow Data  (1 min, Conner)

- Field app: 43 KB. Public pages: 12 to 89 KB (limit is 1 MB)
- Readable on a slow 3G connection in well under 5 seconds (measured)
- Works offline; syncs when a signal returns
- Photos shrunk on the phone; one heading font, body uses the phone's own
- A Messenger link next to the contact form, because that is how people there talk

**Say:** Every number here is measured by an automated test in real Chrome, not guessed: the field app loads about 30 KB cold on Chrome's Slow 3G profile and is readable in under a second; the public pages are checked against the 1 MB limit on every code change. Mention the Messenger link came from the faculty talk (and from our own service-project pitch). Do not claim real-phone testing unless it was done: [FILL: say whether we tested on a real low-cost Android].

## 8. Trust and Safety  (1 min, Heber)

- Consent is recorded for every photo and story; a child needs a guardian's consent
- Staff sign in with two steps; three roles; every sign-in and change is logged
- Database is private; the app can read and write rows but cannot change tables
- Photos stay in a private store; withdrawn consent removes an item from the site
- A threat model lists 18 threats and what we did about each, including what is still open

**Say:** Heber leads. The message: we treated the people in the photos as the most important users. Name one design choice with a story: "We found that our database setup would have locked the app out of its own tables once we gave it a least-privilege role, so we fixed it and wrote a test." Be honest about residual risk: photos already seen online cannot be recalled; phone storage depends on the phone's screen lock.

## 9. AI That Saves Time, With a Person in Charge  (1 min, Conner)

- Sorts new inquiries by type and pillar; drafts a first reply
- A human reads and approves every output before it reaches anyone
- No names of people served and no photos are sent to the AI service
- Runs on Claude Haiku 5.5 through the Anthropic API (AWS refused us Bedrock quota). Messages are redacted first and leave our AWS account; the key is in Secrets Manager. If the model is down, plain keyword rules answer, at near $0. A person approves every suggestion
- Accuracy on our 30 test inquiries, Claude Haiku 5.5: type 27 of 30, pillar 28 of 30, priority 18 of 30 (keyword rules: 30, 24 and 29). Priority is its weak spot, so a person checks it. We wrote those messages ourselves, so it is not proof for real visitors
- This is the "AI unavailable" behavior the brief asks us to document, running for real: the CRM names the engine on screen, and the public form never calls the AI, so visitors are never affected

**Say:** The brief requires: human approval, no beneficiary personal information or non-consented photos to the AI, documentation of the service, data it receives, monthly cost, behavior when it is unavailable, and an accuracy test on at least 30 inquiries. Say each in plain words. If the AI features are not finished, say so and show the design instead; do not imply it works.

## 10. How It Is Built  (1.5 min, Conner)

**Say:** Walk the traffic path left to right: a visitor's browser asks DNS for our custom address; the load balancer ends the secure connection and redirects plain http to https; it sends the request to a healthy web server in one of two Availability Zones; the web server talks to a private database that nothing else can reach. Photos go to a private storage bucket, email goes out through SES from the client's domain, passwords and keys sit in Secrets Manager. Region: Oregon, the closest AWS region to most of the audience; AWS has no Solomon Islands region, so for staff there we made the app work offline instead, which matters more than server distance. [FILL: show the real diagram from the IS 404 handoff PDF once the environment exists].

## 11. What It Costs to Run  (0.75 min, Conner)

| Item | Approximate per month |
|---|---|
| Load balancer, two servers, public addresses | $48 to $54 |
| Database (small, single instance, 7-day backups) | $14 |
| Photos, secrets, logs, domain, email | $3 to $9 |
| AI service (not enabled) | $0 today |
| Total, running all month | About $64 to $80 (likeliest $67), from the AWS price list read on 2026-12-02. The project week costs about $10 to $15 |

**Say:** Give the range and say what drives it. Say SR&C owns every account and the domain, and that we chose the cheaper database option (and why: no pause delay in a demo). Say plainly that for this week it is running only a few days, so the real spend is a fraction of this. Name the three biggest levers and what each would cost to change. Prices are approximate and must be re-checked in the AWS Pricing Calculator before presenting.

## 12. What Is Finished, and What Is Not  (1.25 min, Conner)

- Finished and tested (as of 2026-12-03): the offline field app (10 entries with photos in airplane mode, none lost or doubled, in real Chrome), the review queue, results calculated from approved entries, the map, staff sign-in with two-step verification and roles, the audit log, the CRM and inquiry form, a tested backup restore, and the AI suggestions with a keyword fallback
- Works but not fully tested on real devices: the field app on a real low-cost phone (tested in Chrome with phone and slow-3G settings, and on the live site); the AI model with real messages (tested with a stand-in)
- Not built, by choice: University Project Board, AI donor updates, the screen for choosing between two versions of one record edited on two phones, the Pijin toggle
- Known issues: email is written to a log until Amazon SES is set up; the AI model is not enabled on our AWS account yet. [FILL: re-check this slide after the last deploy on Thursday]

**Say:** The brief asks us to be honest about what is finished, what is not, and known issues. Fill this in on Thursday night from the board, not from memory. Judges trust a team that says "this is not done, here is why, here is the next step" more than one that claims everything.

## 13. How SR&C Takes Over  (1 min, Heber)

- Admin guide for staff; runbook and README for the technical person
- Every account and the domain belong to SR&C; steps to move them over are written down
- [FILL: a staff member with no developer help published an update, approved an entry, and exported the CRM. Result: ____]
- First 30 days: who checks the budget alert, backups, and the audit log

**Say:** The brief's sign-off test is that an SR&C staff member does three things alone. Say whether we rehearsed it and what we changed because of it. Name the one person at SR&C who should own each account. Mention the cost alert and the tested restore.

## 14. How We Worked  (0.75 min, Sharon)

- Three people finishing the week, daily sprints: Sharon as Product Owner, Heber as Scrum Master, everyone building. A fourth teammate, Carlos, was never able to take part in the project; say so plainly
- [FILL: burndown chart image and total hours from Trello]
- Every change through a reviewed pull request with automated tests
- AI used openly: a log of what it did and what we did ourselves

**Say:** Short and concrete. Show the burndown, name one thing the sprint review changed. Mention the pull requests and the tests as how a team of four kept one product consistent. Point to the AI disclosure statement and say we own what we submit.

## 15. Thank You  (0.25 min, Everyone)

- Every one of us can explain any part of the system

**Say:** Close on the client's need, not on us: one sentence about the person this serves. Then take questions. Use docs/pitch/QA-PREP.md. Anyone may answer; if you do not know, say what you would check and where it is documented.
