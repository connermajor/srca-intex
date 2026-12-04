# Threat Model

A short, honest threat model for the SR&C website, admin site, and field app. It answers: what are we protecting, who might attack or make a mistake, how, what we did about it, and what is still open.

**Status as of 2026-11-30.** "Built" means the code exists and has a test. Some of it is still in open pull requests (field app, admin login, AWS setup) and is marked as such. "Planned" means not built yet. We list the open items on purpose; a threat model that claims everything is solved is not credible.

## What We Protect (Assets)

| Asset | Why it matters | Sensitivity |
|---|---|---|
| **People in the field data**: names of people who gave consent, photos (including children), stories | Real people in a small country; a leak or misuse can harm them or embarrass the community | **Highest** |
| **Donor, partner, and inquirer contact details** (names, emails, phones, giving range) | Privacy; phishing risk if leaked | High |
| **Staff accounts and the authenticator secrets** | A stolen admin account exposes everything above | High |
| **Public results and the "approved" flag** | If someone can fake or alter results, SR&C's credibility with funders is damaged | High |
| **The AI service key and AI prompts** | Cost abuse; data leakage to a third party | Medium |
| **Availability of the site and field sync** | Staff in the field need to record results; donors need to see the site | Medium |
| **Backups** | A copy of everything, so they need the same protection | High |

## Who Might Cause Trouble (Actors)

1. **Anonymous visitors and bots**: spam the inquiry form, probe for weaknesses, guess passwords.
2. **A malicious inquirer**: sends hostile text hoping to attack staff, the admin site, or the AI.
3. **A curious or careless insider**: a staff member who opens or exports more than they should, or a volunteer with too much access.
4. **Someone who steals an account**: through a reused password, phishing, or a lost phone.
5. **Someone who finds a lost or stolen field phone.**
6. **Someone who finds leaked credentials or a misconfigured cloud setting.**
7. **A vulnerable dependency** (a library with a known flaw).

## Entry Points

Public inquiry form, staff sign-in, the admin pages, the field app's sync API and photo upload, AI calls, outgoing email, and the AWS console.

## Threats, What We Did, and What Is Open

| # | Threat | Actor | What we did | Status | What is still open |
|---|---|---|---|---|---|
| 1 | **Password guessing** against the staff login | 1, 4 | Passwords stored as bcrypt hashes; the same error for a wrong email and a wrong password (and a fake hash check, so timing does not reveal which emails exist); sign-in limited to 10 failures per 15 minutes per email and address | Built | The limiter is kept in memory **per server**. With two servers an attacker gets about twice the attempts. Acceptable for a few staff; a shared limiter would fix it |
| 2 | **Stolen password** is enough to get in | 4 | Every staff sign-in needs a second step: a code from an authenticator app (checked against the standard's official test values). A code cannot be used twice. Wrong codes are limited. Secrets are stored **encrypted** and recovery codes are stored hashed. Admins can reset a lost phone | Built (admin login PR) | Recovery depends on staff saving their codes. If every admin loses everything, the database admin resets one account by hand (documented in the AWS guide) |
| 3 | **Too much access**: an editor opens the user list or exports the CRM | 3 | Three roles (admin, editor, viewer) enforced per table on the server; the role is re-read from the database on **every** admin request, so a demotion takes effect immediately; the last admin cannot be removed | Built (admin login PR) | CSV export is not built yet. When it is, it must be admin-only **and** logged |
| 4 | **No trail** of who changed or exported what | 3, 4 | An audit log of sign-ins, failures, two-step events, and user changes, readable only by admins | Built for sign-in and user changes (admin login PR) | Other features must call the audit helper for anything they change or export. Not yet done for content edits, approvals, or CSV export |
| 5 | **Website attacks**: SQL injection, cross-site scripting (XSS), cross-site request forgery (CSRF) | 1, 2 | Every query uses parameters; column and table names come only from our code; all output is escaped; every form post carries a secret token; the session cookie is `HttpOnly` and `SameSite=Lax`; a strict content security policy; the field app writes text with `textContent`, never `innerHTML` | Built | The sign-in form itself has no CSRF token, on purpose (documented in the code): the worst a forged sign-in can do is sign someone into an account whose password the attacker already knows |
| 6 | **Hostile text in an inquiry** that attacks staff or the AI ("ignore your instructions and ...") | 2 | Inquiry text is always escaped. AI output is only a **draft** that a human must approve; the AI cannot send email, change data, or call tools. Only fields needed for classification are sent. No beneficiary personal information and no photos go to the AI service | Built and tested (2026-12-03): the model's answer is checked against fixed lists, anything else is thrown away, and a person approves every suggestion | We must test with hostile samples as part of the 30-inquiry accuracy test and write down what the AI sees |
| 7 | **Spam and abuse of the public form** | 1 | Rate limiting per address; a honeypot field; repeat submitters matched by email | Planned | Not built yet; it needs the database design first |
| 8 | **Malicious or oversized uploads** (photos) | 1, 2, 4 | Photos are shrunk on the phone to about 150 KB; the server must check the file's first bytes (not the claimed type), cap the size, and store under random names in a **private** S3 bucket (never on the server's disk) | Photo shrinking built (field app PR). Server checks planned | The server routes do not exist yet; the contract is written down (`docs/field-api.md`) |
| 9 | **Photos or stories shown without consent**, or after consent is withdrawn | 3 | Consent recorded per entry on the phone (names, and a guardian's consent for children); the server must re-check it; public pages show only **approved** entries with consent; withdrawing consent removes the item from the public site because pages read from the same database | Phone side built. Server and public pages planned | Copies already downloaded by visitors, or cached by search engines, cannot be recalled. Say this in the privacy policy. Photos of children get the most conservative defaults |
| 10 | **A lost or stolen field phone** with entries not yet sent | 5 | Entries hold only what the work needs (counts, notes, consent names, photos). Photos have location data stripped when shrunk. Sync uses the staff member's own sign-in | Partly built | Data in the phone's browser storage is **not** encrypted by our app; protection depends on the phone's screen lock. Recommend a screen lock policy and keep entries syncing promptly. A remote "sign this phone out" action is not built |
| 11 | **Fake or altered results** on the public site | 3, 4 | Public numbers are **calculated** from approved field entries (never typed); each shows an as-of date; only editors and admins approve; approvals are logged (when built) | Planned | The calculation and approval flow wait on the database design |
| 12 | **Database exposure**: someone reaches the database directly | 6 | The database is in **private subnets** with no public address; its firewall accepts connections only from our app and admin security groups; the app connects as a role that can read and write rows but **cannot create or drop tables**; encrypted connections that verify the server's certificate; passwords and keys live in Secrets Manager, not in the code or the repository | Designed and tested for the role rules; AWS part to be built from the guide | Verify with the "drop table fails" check after deploy. Never commit `.env` |
| 13 | **Leaked cloud credentials** or a misconfigured bucket | 6 | The photo bucket blocks all public access; the server role is allowed only the specific secrets and the `photos/` prefix; no keys in the repository; AWS actions are done by people, not by tools holding keys; a budget alert watches for abuse | Designed (AWS guide) | Turn on MFA for the AWS account; do not share the account login in chat |
| 14 | **Traffic can be read or tampered with** | 6 | HTTPS with a certificate from AWS Certificate Manager and a redirect from HTTP; HTTPS cookies; encrypted database connections; email is signed (SPF, DKIM, DMARC) | Designed (AWS guide) | Traffic between the load balancer and the server stays inside the private network over HTTP. Normal for this setup; say so in the handoff |
| 15 | **A vulnerable library** | 7 | A small dependency list; a lock file; the test suite runs on every pull request | Partly built | Add `npm audit` to the automated checks and review results before launch |
| 16 | **The site goes down, or data is lost** | 6 | One database instance with automated daily backups (7 days) and **one restore tested before launch** (the brief asks for this); two Availability Zones for the web tier; the field app keeps working offline and syncs later, so a short outage does not lose entries | Designed (AWS guide) | A single database instance is a single point of failure. Acceptable for the project; the handoff names Multi-AZ as an upgrade and its cost |
| 17 | **Our own mistakes** (secrets in screenshots, wrong person granted access) | 3 | The team rule: no passwords, keys, or authenticator codes in chat, screenshots, the repository, or any AI tool. Pull requests need a reviewer. `main` is protected | Process | Needs everyone's habit, not code |

| 18 | **The outside exchange-rate service** returns wrong data, is slow, or goes away | 7 | Server-side only (the visitor's browser never contacts it). We send nothing about SR&C or anyone it serves. The reply is treated as untrusted: accepted only if it says success and the rate is a sensible number; 3 second timeout; cached at least an hour (their rule), backs off 20 minutes on a rate-limit reply; if it fails the dashboard says "Unavailable" and everything else works. Tested with a fake network (`tests/units.test.js`) | Built | If the service were compromised it could show a wrong rate on the staff dashboard only. Money amounts shown to donors must say which rate and date they used |
| 19 | **The public inquiry form is abused**: bots fill it with junk; someone enters a victim's email so our confirmation reaches them (we would be a mail relay); a visitor tries to inject mail headers or script | 1, 6 | A signed, time-limited form token; a hidden trap field; a 3-second minimum; a limit of 5 messages an hour per address, kept only in memory; consent required; every value re-checked on the server and cleaned of line breaks and control characters; emails built from fixed templates with escaped text and one-line subjects; a bot is shown the normal thank-you and nothing is saved. An email failure never loses the inquiry and is written to the audit log | Built and tested (`tests/contact.test.js`) | A determined attacker with many addresses could still send some junk or cause a few confirmation emails to a victim; the limit keeps that small. A CAPTCHA would stop more but needs a third party and costs accessibility, so we did not add one |
| 20 | **Inquiry text goes to an outside AI company** (Anthropic, outside our AWS account) | 1, 5 | Emails, links and phone numbers are blanked out before anything leaves our server; the visitor's name and any photos are never sent; the key lives in Secrets Manager and is passed by reference, never as plain text or in the repository; a slow or failed call falls back to keyword rules; the privacy policy names Anthropic | Built (2026-12-03) | The key is a teammate's personal one for now and must be replaced by SR&C's own at handoff. A visitor's own free text can still contain personal details we cannot detect; the privacy policy says so |

## Residual Risks We Accept (and Say So)

- **A determined attacker with a staff member's phone and password** can sign in. Two-step sign-in raises the bar; it does not remove the risk.
- **Photos on the open internet cannot be recalled** once seen. We minimize what is public and make consent explicit.
- **One person's mistake in the admin site** (approving a wrong entry) is possible. The audit log lets us find and fix it, and a reviewer step before publishing reduces it.

## Before Launch, Check

- [ ] `DROP TABLE users;` fails when run as the app's database role
- [ ] The photo bucket shows "Block all public access: On"
- [ ] No secret appears in the repository (search the history too)
- [ ] Two-step sign-in works from a real authenticator app
- [ ] A viewer and an editor are refused the users page and the audit log
- [ ] The backup restore test is done and documented
- [ ] `npm audit` reviewed
