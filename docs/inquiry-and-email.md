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

## How the Public Inquiry Route Must Work (`POST /contact`)

In this order. Each step has a reason; please do not skip or reorder.

1. **Spam check first**: `checkSpam(req.body, secret)`. If `reason` is `honeypot`, `too_fast`, or `bad_token`, answer as if it worked (a normal "thank you" page) and **save nothing**; a bot should not learn what tripped. If `expired`, show the form again with "This page was open a long time. Please send it again."
2. **Validate**: `validateInquiry(req.body)`. If `errors` is not empty, show the form again with the errors and what they typed (never the honeypot).
3. **Rate limit by address in memory only** (reuse `createLoginLimiter` from `src/middleware.js`, for example 5 per hour per address). **Never write the address to the database or the log**; the privacy policy promises we do not store it with the inquiry.
4. **Match repeat submitters by email**: look up a contact by `values.email`. If one exists, attach this inquiry to it; otherwise create the contact. (Needs the schema.)
5. **Save the inquiry** (status `New`, `received_at = now()`), using parameters for every value.

   **Steps 4 and 5 are built:** call `saveInquiry(pool, values)` from `src/lib/crm.js` with the `values` from `validateInquiry`. In one transaction it matches or creates the contact by email (never a duplicate, even for two submissions at once; it only fills in blanks on an existing contact), saves the inquiry with its pillars and support types, records the consent (and newsletter consent and subscriber row if ticked), and refuses to save anything without consent. Tested in `tests/crm.test.js`.
6. **Send two emails, and never let a mail failure lose the inquiry.** The inquiry is already saved, so catch errors, write an audit entry, and still show the visitor "Thank you":
   - the visitor: `autoReply(...)` to `values.email`
   - the assigned staff member (or the default owner): `staffNotification(...)`
7. **Show a thank-you page** that says what happens next (a person replies, we aim for five business days).

The form page itself must include: a hidden honeypot box named `website` (hidden with CSS and `aria-hidden`, `tabindex="-1"`, `autocomplete="off"`), a hidden `form_token` made with `issueFormToken(secret)`, a hidden `source_page` set to the page the visitor came from, and a **required, unchecked-by-default** consent checkbox plus the optional newsletter checkbox. Link the privacy policy next to the consent box.

## CRM Rules That Use These Pieces

- **Overdue flag:** `isOverdue(inquiry.received_at, new Date(), { holidays })` for every inquiry still in status `New` with no staff reply. The CRM list shows the flag and can filter on it. Ask SRCA for its holiday list.
- **CSV export:** admin only. Build with `toCsv(columns, rows)`; **always** use it rather than hand-joining text. Write an audit entry (`audit(pool, req, 'crm_exported', 'N rows')`) every time.
- **Labels, not codes:** the database stores codes (`basic_human_needs`); people read labels. Use `labelOf(list, code)` and the exported lists everywhere (form, filters, emails, export) so they never disagree.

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

## Still To Build (Needs the Schema)

The public form page and its route (which calls `saveInquiry`), and the email to the assigned owner. Saving, matching repeat submitters, the CRM list, statuses, the overdue filter and the export are built (Admin, Supporters).
