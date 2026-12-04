# Inquiry Form and Email: The Building Blocks

The pieces for the public inquiry form, the CRM, and the emails are written and tested **without any database table**, so they can be plugged in the moment the schema exists. This page says what each piece does and exactly how the route and CRM must use it.

| Piece | File | What it does |
|---|---|---|
| Form rules and spam checks | `src/lib/inquiry.js` | The lists of choices (types, pillars, support, giving ranges, places), `validateInquiry()`, and the spam checks |
| Business-day math | `src/lib/business-days.js` | "Flag inquiries with no response after 5 business days" |
| Safe CSV export | `src/lib/csv.js` | Admin-only export that cannot run a formula when opened in Excel |
| Mail sender | `src/lib/mailer.js` | Sends through Amazon SES (or prints in development, or remembers in tests) with header-injection protection |
| Email wording and look | `src/lib/email-templates.js` | The auto-reply to the visitor and the note to staff |
| Tests | `tests/building-blocks.test.js` | 16 tests, no database or network needed |

## How the Public Inquiry Route Must Work (`POST /get-involved`, formerly `POST /contact`)

In this order. Each step has a reason; please do not skip or reorder.

1. **Rate limit by address first** (5 per hour; `createRateLimit` in `src/lib/rate-limit.js`, wired in `src/createApp.js`). It is shared by every server through the `rate_limits` table, which stores only an HMAC of the address, never the address. A limited visitor gets the form back with what they typed (429). **Never write the address itself to the database or the log**; the privacy policy promises we do not store it with the inquiry. (Updated 2026-12-03: this used to be step 3 and in memory, which did not work across two servers; see `docs/threat-model.md`, Rate Limits and Spam Protection.)
2. **Spam check**: `checkSpam(req.body, secret)`. If `reason` is `honeypot`, `too_fast`, `bad_token`, `too_many_links` or `too_long`, answer as if it worked (a normal "thank you" page), **save nothing**, send no email, and write one `inquiry_spam_blocked` audit line with the reason and no address; a bot should not learn what tripped. If `expired`, show the form again with "This page was open a long time. Please send it again."
3. **Validate**: `validateInquiry(req.body)`. If `errors` is not empty, show the form again with the errors and what they typed (never the honeypot).
4. **Match repeat submitters by email**: look up a contact by `values.email`. If one exists, attach this inquiry to it; otherwise create the contact. (Needs the schema.)
5. **Save the inquiry** (status `New`, `received_at = now()`), using parameters for every value.

   **Steps 4 and 5 are built:** call `saveInquiry(pool, values)` from `src/lib/crm.js` with the `values` from `validateInquiry`. In one transaction it matches or creates the contact by email (never a duplicate, even for two submissions at once; it only fills in blanks on an existing contact), saves the inquiry with its pillars and support types, records the consent (and newsletter consent and subscriber row if ticked), and refuses to save anything without consent. Tested in `tests/crm.test.js`.
6. **Send two emails, and never let a mail failure lose the inquiry.** The inquiry is already saved, so catch errors, write an audit entry, and still show the visitor "Thank you":
   - the visitor: `autoReply(...)` to `values.email`
   - the assigned staff member (or the default owner): `staffNotification(...)`
7. **Show a thank-you page** that says what happens next (a person replies, we aim for five business days).

The form page itself must include: a hidden honeypot box named `website` (hidden with CSS and `aria-hidden`, `tabindex="-1"`, `autocomplete="off"`), a hidden `form_token` made with `issueFormToken(secret)`, a hidden `source_page` set to the page the visitor came from, and a **required, unchecked-by-default** consent checkbox plus the optional newsletter checkbox. Link the privacy policy next to the consent box.

## CRM Rules That Use These Pieces

- **Overdue flag:** `isOverdue(inquiry.received_at, new Date(), { holidays })` for every inquiry still in status `New` with no staff reply. The CRM list shows the flag and can filter on it. Ask SR&C for its holiday list.
- **CSV export:** admin only. Build with `toCsv(columns, rows)`; **always** use it rather than hand-joining text. Write an audit entry (`audit(pool, req, 'crm_exported', 'N rows')`) every time.
- **Labels, not codes:** the database stores codes (`basic_human_needs`); people read labels. Use `labelOf(list, code)` and the exported lists everywhere (form, filters, emails, export) so they never disagree.

## Who Gets Told (the brief: "notify the assigned staff member")

- **A new inquiry from someone who already has an owner** (a contact with a staff member assigned) goes to **that owner and to the team address** (`INQUIRY_NOTIFY_EMAIL`, if one is set), so a notice cannot be lost in the inbox of someone who is not watching. No address is emailed twice.
- **A new inquiry from a stranger** (no owner yet) goes to the address in `INQUIRY_NOTIFY_EMAIL`, or to every admin if that is not set.
- **When a staff member assigns a contact to someone else** (when adding it, or by changing the owner), the **new owner gets an "Assigned to you" email** with a link to the record. Nobody is emailed about their own assignment, about a save that leaves the owner unchanged, or when the owner is cleared.
- **If the automatic reply to the visitor could not be sent** (for example in the SES sandbox), the staff notice says so at the top, so staff reply by hand.
- A failed email never blocks the save; it is written to the audit log as `assignment_email_failed` (or `inquiry_email_failed` for inquiries).
- Until email sending is switched on (`EMAIL_TRANSPORT=ses`, see `docs/is404/email-setup-guide.md`), all of these are written to the server log instead of sent.

## Email Settings

| Setting | Development | On AWS |
|---|---|---|
| `EMAIL_TRANSPORT` | `console` (default): prints the email, sends nothing | `ses` |
| `EMAIL_FROM` | optional | **required**: an address on the domain verified in SES, for example `Solomon Rise & Care <no-reply@your-domain>` |
| `EMAIL_REPLY_TO` | optional | optional, a monitored inbox so visitors' replies reach a person |
| `AWS_REGION` | not needed | `us-west-2` |

On AWS the server's own IAM role needs permission to send (`ses:SendEmail` on the verified identity); no keys are stored anywhere. SES starts in a "sandbox" that only delivers to verified addresses until production access is approved, which can take about a day (see the AWS guide, section 12).

## What We Promise (From the Privacy Policy) and Where It Is Kept

| Promise | Kept by |
|---|---|
| Only the listed fields are collected | `validateInquiry` builds `values` from named fields only; nothing else is stored |
| Consent to be contacted is required | `consent_to_contact` error if unticked; tested |
| The visitor's address is not stored with the inquiry | Step 3 above (memory only); **must be checked when the route is written** |
| A person replies to every inquiry | The email says so; nothing automatic replies on a person's behalf |
| Newsletter is a separate, optional choice | `newsletter_opt_in` is its own checkbox, defaults off |

## Built (2026-12-02)

The Contact page and form (`src/routes/contact.js`, `views/contact.ejs`, `views/contact-thanks.ejs`) follow the seven steps above, in that order. 13 tests (`tests/contact.test.js`) cover bots, mistakes, consent, repeat senders (even two at once), email failure, the rate limit, hostile text, and the privacy promises. The form is also checked for accessibility in its normal and error states at desktop and phone widths.

| Setting | Meaning | Today on AWS |
|---|---|---|
| `EMAIL_TRANSPORT` | `console` prints emails to the server log; `ses` sends them | **`console`**: nothing is really sent yet. Switch to `ses` once the domain and SES are set up |
| `EMAIL_FROM`, `EMAIL_REPLY_TO` | who the email comes from, and where replies go | not set |
| `INQUIRY_NOTIFY_EMAIL` | who is told of a new inquiry (comma-separated). If unset, **every admin** is told | not set (admins are told) |
| `SITE_URL` | the site's own address, used for the logo and the "Open in the Admin Site" link in emails. Never taken from the visitor's request | not set (emails have no link yet) |

**Why this form has no session token (CSRF):** a session token needs a cookie, and the privacy policy promises no cookie for someone just filling in the form. The form's own signed token, its hidden trap field, the per-address limit and consent do the protecting; the only thing a forged submission can do is create one more inquiry. The staff forms keep the session token.

**Named contacts and Messenger:** `CONTACT_PEOPLE` and `MESSENGER_URL` in `src/lib/content.js`. Since 2026-12-02 the page does not show them: the "Who to Contact" side panel was removed so the form runs full width. The data is kept so the panel can come back.

## Get Involved Page and the Dynamic Form (2026-12-02)

The Contact page became **Get Involved** at `/get-involved`: five "ways to help" cards (Give, Partner as an Organization, Volunteer or Bring a Group, Spread the Word, Ask a Question; the words are `WAYS_TO_HELP` in `src/lib/content.js`) above the same inquiry form. Each card's button links to `/get-involved?type=give#inquiry-form` (or `partner`, `volunteer`, `question`); the server pre-selects that answer, so the link works without JavaScript.

**Old address:** `GET /contact` answers **301** to `/get-involved` (the query string is kept), `/contact/thanks` to `/get-involved/thanks`, and `POST /contact` answers **308**, which makes the browser re-send the same form to the new address (a 301 would turn it into a GET and lose what was typed). The file names (`src/routes/contact.js`, `views/contact.ejs`) did not change.

**The form comes in two steps (since 2026-12-02).** Step 1, "Tell Us How You Would Like to Help", shows six buttons and nothing to type. Each button is a plain link to `/get-involved?path=...`, and the server then draws step 2 with **only that button's questions**, so nobody can fill the form in out of order, and it works the same without JavaScript. "Change" goes back to step 1. **With JavaScript the card changes in place, with no new page:** `public/js/get-involved.js` fetches just the card from `GET /get-involved/form?path=...` (the partial `views/partials/gi-form.ejs`) and swaps it in. The address bar follows, so Back and refresh work, and a card already opened keeps what was typed. If that fetch fails, the link loads as a normal page. The buttons are `GET_INVOLVED_PATHS` in `src/lib/inquiry.js`, and **each one is saved as one of the four types below, so the stored data is the same as before**. `applyPath()` does this on the server before anything else reads the form:

| Button (`path`) | Saved as (`involvement`) | What the button adds |
|---|---|---|
| `donor` Donor | `give` | |
| `organization` Foundation or Business | `partner` | kind of organization limited to foundation, family trust, business, government, other |
| `charity` Church, Charity or Non-Profit | `partner` | kind of organization limited to church, non-profit, other |
| `university` University or Student Group | `volunteer` | who is helping = a student group (sent hidden) |
| `volunteer` Volunteer | `volunteer` | who is helping limited to just me or a group |
| `question` Ask a Question | `question` | |

The old `?type=give|volunteer|question` links still open the matching button's form; `?type=partner` opens step 1 (two buttons fit).

**Then, as before, the type decides the questions.** Only that type's questions are required, and the other sections are **ignored on the server**, whatever arrives (`validateInquiry` in `src/lib/inquiry.js`).

| Type (`involvement`) | CRM contact type | Stored inquiry type | Its questions (* = required) |
|---|---|---|---|
| `give` | donor | `donor` | how they would like to give* (one-time, monthly, not sure), giving range*, pillars |
| `partner` | partner | from the kind of organization: foundation or family trust = `funder`, `university`, `business`, otherwise `other` | organization name*, website, role*, kind of organization*, kind of partnership* (one or more), pillars |
| `volunteer` | volunteer | `volunteer_mentor` | who is helping* (just me, a group, a student group), group size* (groups), school or university and program* (student groups), how they could help* (one or more), skills, when, pillars |
| `question` | other | `other` | none extra |
| everyone | | | name*, email*, phone, country or state*, message (* for a question, optional otherwise), newsletter, **consent*** |

**Where each answer is stored.** No new table or column was needed (no migration):

| Answer | Stored in |
|---|---|
| type | `contacts.contact_type` (a new contact; a repeat sender only if their type is still `other`, so a type staff chose is never overwritten) and `inquiries.inquiry_type` |
| giving range | `inquiries.inquiry_giving_range` |
| pillars | `inquiry_pillars` |
| kind of partnership, how a volunteer could help | `inquiry_support_types` (a donor is stored as offering `funding`) |
| partner's role and organization | `contacts.contact_job_title` ("Role, Organization", only filled if blank) |
| student group's school and program | `contacts.contact_job_title` (only filled if blank) |
| giving frequency, organization name, website, kind of organization, who is helping, group size, school, skills, when | `inquiries.inquiry_message`, after the visitor's own words, under the fixed heading "Answers from the Get Involved form:", one "- Label: text" line each (`composeMessage`) |

Why text and not new columns: these answers are for the person replying, not for filtering, and adding columns to the schema owner's tables the day before the deadline was not worth the risk. The CRM contact page splits the block back out (`splitAnswers`) and shows it as a labelled list under the message, and both emails include it. The website is never turned into a link in the CRM. **We do not create a `partner_orgs` row from the public form**: anyone can type any organization's name, so staff add or link the organization themselves after they talk to the person.

**Without JavaScript** every section is shown, each in a `<fieldset>` whose legend says who it is for ("Partners Only"). With JavaScript, `public/js/get-involved.js` hides the sections that do not apply **and disables their inputs** so they are not sent, announces each change in a polite live region, ticks the type in place when a card button is pressed, and moves focus to the error summary when the form comes back with mistakes. Errors are linked from the summary to the field (or the first choice of a group) and tied to it with `aria-describedby` and `aria-invalid`.

Tests: `tests/contact.test.js` (19, real PostgreSQL: per-type rules, ignored sections, the contact type, the redirects, the no-JavaScript page, the CRM view) and `tests/building-blocks.test.js` (the rules without a database). `npm run test:a11y` checks `/get-involved` with a type chosen and in two error states, at desktop and phone width.
