# Judge Q&A Prep

After the 20-minute pitch there are 5 minutes of questions. Anyone may answer. These are the questions we expect, with short answers grounded in what we really built. **Answers marked [CHECK] depend on work that may change before Friday: re-read them Thursday night and fix any that are no longer true.** If you do not know, say what you would check and where it is written down.

Never claim something works that we have not tested. "We did not build that yet, here is why, here is the next step" is a strong answer.

## About the Choices We Made

**Why did you change what the client asked for?**
The brief told us to work out the problem behind each request and decide whether his solution is best. Each change is on the "Where We Changed the Wishlist" slide with the reason. The two biggest: results come from approved field entries instead of typed text (so funders can trust them), and AI only drafts and sorts while a person approves (so a small staff saves time without risking a wrong reply to a donor).

**Why did you remove the page editor?**
We built it, with drafts, publishing and version history, and tested it. Then we decided we did not want anyone but the person who manages the site changing public words, because a wrong sentence is public the moment it is published and the people best placed to catch that are the site manager. The cost is real: staff cannot fix a word without a developer, and the brief lists drafts and version history, so we say that item is not met. The database table and the history design are still there if SR&C wants it back, and restoring it as admin-only is about half an hour.

**Why is there no separate Contact page, and who is the contact?**
Two doors to the same team split the inbox and confuse visitors, so Contact became one Get Involved page with one form and a Who to Contact block. SR&C has not named its staff, and we will not invent people, so the student team is listed until SR&C gives us names. It is one list in `src/lib/content.js`.

**Why the Anthropic API instead of AWS?**
We built it for Amazon Bedrock. AWS refused our new account any quota for the model, and told us a new request would not change the outcome. The honest cost: visitors' redacted text now leaves our AWS account. The text has emails, links and phone numbers removed first, never the name or photos, the privacy policy names Anthropic, and SR&C brings its own key at handoff.

**Why build the CRM instead of buying one?**
Our requirements are small and tightly connected to our own data: the same logins, roles, audit log, field entries, consent, and AI sorting. A bought CRM would mean a second login, a second system to learn, and an integration to keep working. Cost to SR&C is $0 beyond hosting. The build-vs-buy paper says when it is time to switch: online donations, tax receipts, large email campaigns, or a bigger team. We made switching easy with an admin-only CSV export and a documented database.

**Why is the server in Oregon, not near the Solomon Islands?**
AWS has no Solomon Islands region; the closest are in Australia. Most of the people who need a fast website (donors, partners, the board) are in the US. Staff in the Solomon Islands use the field app, which is installed on the phone and works with no signal, so server distance matters far less for them. A content delivery network or a Sydney region are written down as next steps. Two Availability Zones protect against a data center failure.

**Why did you not build the University Project Board / Pijin / AI donor updates?** [CHECK]
Honest scoping: we chose to finish the parts the brief marks as core and test them, rather than ship many half-working screens. Each is a documented next step. (Pijin needs a fluent reviewer; a wrong translation on a charity's site can read as disrespectful.)

## About Trust and Safety

**How do you protect the people in the photos, especially children?**
Consent is recorded for every photo and story, with the names of who gave it; a child needs a parent's or guardian's consent. Photos are shrunk on the phone (which also removes hidden GPS data) and stored in a private bucket, never directly public. Only approved entries with consent appear on the site, and withdrawing consent takes the item off. We say plainly in the privacy policy that copies already seen cannot be recalled, which is why we publish only what is needed.

**What if a staff member's phone is lost or stolen?**
For the two-step sign-in: they use a recovery code, or an admin resets it; the reset is in the audit log. For the field app: entries not yet sent live on the phone, protected by the phone's screen lock (our app does not add its own encryption on the device; that is listed as an open risk in the threat model). Sync uses their own sign-in.

**How is staff access controlled?**
Three roles (viewer, editor, admin), enforced on the server and re-checked from the database on every request, so a demotion applies at once. Sign-in needs a password and a code from an authenticator app. Everything important is in an audit log only admins can read. The database is private and the app's database account cannot create or drop tables.

**What is your biggest security weakness?** [CHECK]
We list ours in the threat model rather than hide them: the sign-in attempt limit is per server, so two servers allow about twice the attempts; field entries sit unencrypted on the phone until sent; there is one database instance, so no instant failover. Each has a stated mitigation and next step.

**Is a real AI model running?** [CHECK]
Yes, since 2026-12-03: Claude Haiku 5.5 through the Anthropic API. We built it for Amazon Bedrock first, but AWS refused our new account access to Haiku 5.5 and capped the daily tokens on Haiku 4.5, and told us a new request would not change the outcome. So Heber switched it to the Anthropic API on his own key, held in Secrets Manager. The honest trade-off: the visitor's message (emails, links and phone numbers blanked out first, never the name or photos) now leaves our AWS account. If the model is slow or down, plain keyword rules answer, and a person approves every suggestion either way. At handoff SR&C creates its own key, the privacy policy names Anthropic, and Heber's key is deleted.

**What data goes to the AI, and what if it is wrong?** [CHECK]
Only the visitor's message, with email addresses, links and phone numbers blanked out first, plus up to three short form answers; never the person's name, email or phone, never anything about the people SR&C serves, and never photos. (A name the visitor types inside their own message is not removed: say so if asked.) A person approves everything before it goes out, and staff can override the suggestion (overrides are logged so accuracy can be measured). The model's answer is checked against fixed lists, so a message that says "ignore your instructions" cannot make it return anything else. Accuracy: we wrote 30 labeled inquiries; the keyword rules get the type right on 30 of 30, the pillar on 24, and the priority on 29, but we wrote both the messages and the keywords, so we do not call that accuracy for real visitors. A real model was not run: see the next question. The CRM says which engine made each suggestion; staff can always do it by hand.

## About How It Works

**How do you know the 10-entries-in-airplane-mode test really passes?**
It is an automated test in real Chrome: it saves 10 entries with large photos while offline, reconnects while the test server deliberately loses 3 answers after saving, and checks that exactly 10 entries and 10 photos arrive. It works because every entry gets an ID on the phone, so a retry is recognized instead of creating a duplicate. [CHECK: we also did it live on a real phone: yes or no.]

**What happens if two people edit the same record before syncing?** [CHECK]
The brief wants staff to see both versions and choose. The phone and server contract reserve this (version numbers and a "conflict" state), but the choose-between-versions screen is not built yet. We said so in our "what is not finished" slide.

**What if the signal drops halfway through a photo upload?**
Each photo uploads separately and the upload is safe to repeat. The next attempt (when the app is open, on reconnect, every 30 seconds, or when staff tap Send Now) just does it again. Nothing is deleted from the phone until the server confirms it.

**How do you know results on the home page are real?** [CHECK]
The numbers on each project card on the Our Work page are calculated live from field entries that a second person approved, and the page shows an "as of" date. SR&C's own November 2026 program totals, given to us at kickoff, are shown on the home page as a dated baseline and labeled as SR&C's own, because the field app does not record those things.

**How do you know it is accessible?**
Automated checks (axe, WCAG 2.2 AA) run on every public page and the staff pages at desktop and phone widths, on every code change, and they caught a real problem we fixed. We also know automated tools find only part of the issues, so [FILL: describe the keyboard-only and screen-reader pass we did].

**How big are the pages, and how do you know?**
Public pages are 12 to 89 KB, the field app is 43 KB, against a 1 MB limit; the field app is readable in under a second on Chrome's Slow 3G profile. These are measured by tests, not estimated. [CHECK: real low-cost Android test.]

## About Running It

**What does it cost to run?**
About $54 to $89 a month if left running all month: the load balancer, small servers, and public addresses are the biggest part, then a small database. The real spend this week is a fraction because it runs only a few days. [CHECK: replace with the number from the deployed environment.] We chose a small single-instance database instead of Aurora to avoid pausing delays and to save money, and no NAT gateway (about $32 a month) because the servers use public addresses.

**Who owns the accounts and the domain?**
SR&C does. The handoff has the steps to move every account across. During the project email can send from a domain owned by a team member; the runbook explains how SR&C verifies its own domain instead. [CHECK]

**What if the student team disappears? Can SR&C maintain this?**
That is why we wrote an admin guide for staff, a runbook for the technical person, a README, and a threat model, and why we kept the stack plain (Node.js and PostgreSQL, no exotic tools) with automated tests so a future developer can change it safely. [FILL: a staff member did the three sign-off tasks without our help on ____.]

**How do you recover from a disaster?**
Daily automated backups are kept for 7 days, and we tested one restore on 2026-12-03: we restored the database to a new copy, compared five tables with the original (identical row counts), and deleted the copy. The runbook has the steps, and the field app keeps working offline during an outage and sends later.

## About the Team and AI

**Did you use AI?**
Yes, openly. Each of us logged what AI did and what we did ourselves, and that log became our AI disclosure statement. We own everything we submit: we read it, tested it, and can explain any part of it. Example: AI helped write the code for two-step sign-in, and we checked that part against the official test values for that standard. [Everyone: be ready to explain one thing you built or reviewed.]

**What would you do with another month?**
Finish editing the same record on two phones, a real-phone field trial with SR&C staff, a Pijin option with a fluent reviewer, the Impact Map and university board if still wanted, a shared login limiter, and a content delivery network for faster pages in the Pacific.

**What did the faculty and client feedback change?**
Admin simplicity (we wrote a step-by-step admin guide and test it with someone who did not build the site), the Messenger link beside the contact form (it is how people there talk), and treating "works well in both the US and the Solomon Islands" as a design rule.
