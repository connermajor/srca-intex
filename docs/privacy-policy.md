# Privacy Policy (Draft)

> **Draft for SR&C to review.** This is plain-language text written by the student team for the website's `/privacy` page. We are not lawyers. Before SR&C relies on it, its board (and, if it wishes, a lawyer familiar with the Solomon Islands and with US nonprofit rules) should read it and fix anything that does not match how SR&C really works. Items in [square brackets] must be filled in. The "Promises This Policy Makes" table below is for the team and is **not** part of the public text.

---

## The Public Text

The text visitors read lives in [`content/privacy-policy.txt`](../content/privacy-policy.txt) and is shown at `/privacy`. Edit it there (`## ` makes a heading, `- ` a bullet), not here, so there is only one copy. It is a draft until SR&C reviews it and fills in every [bracketed] item.

---

## Promises This Policy Makes (For the Team, Not Public)

The policy is only honest if the product keeps these promises. Check each before launch:

| # | Promise | Where it is enforced | Status |
|---|---|---|---|
| 1 | The form asks only the listed fields; consent to be contacted is required; newsletter is a separate optional box | Inquiry form and its validation | To build |
| 2 | The address used for spam limiting is **not stored** with the inquiry | Inquiry route: the shared limit stores only a keyed hash of it, for one hour (`src/lib/rate-limit.js`) | Built |
| 3 | Public visitors get **no cookie**; staff get one | Session setup already creates a cookie only at sign-in; check the public pages in the browser after each change | Built, re-check |
| 4 | Only **approved** entries with consent appear publicly; withdrawing consent removes them immediately | Public queries filter on approval and consent | To build |
| 5 | A child's story or photo needs guardian consent; a child's name is never published | Field app (phone side built), server re-check, public pages | Partly built |
| 6 | No names of people served in public results | Results are calculated aggregates | To build |
| 7 | No beneficiary personal information and no photos go to the AI service; a person approves every AI output | AI feature design and tests | To build |
| 8 | Only admins can export the inquiry list; exports are logged | Export route and audit log | To build |
| 9 | Retention periods are carried out | A runbook task or scheduled cleanup; at minimum a documented yearly review | To decide |
| 10 | "Where it is kept" matches the real region | AWS guide uses `us-west-2` (Oregon) | True today |
| 11 | The newsletter has an unsubscribe link, and unsubscribing works | Email templates | To build |
| 12 | Backups expire as stated | RDS backup retention set to 7 days | Designed |
| 13 | **A second person reviews every field entry, and only reviewed entries are counted** (the home page and the Accountability page both say so) | The field review queue (`src/routes/review.js`) and the query behind the map (`src/lib/map-data.js`) | **Review queue and map: built and tested (approval is what puts an entry on the map). The home and Accountability pages now show two clearly labeled kinds of number: SR&C's own program totals (dated, attributed, cannot be recalculated because the field app does not record those things) and a block of figures CALCULATED from approved entries only (`src/lib/results.js`, tested in `tests/results.test.js`)** |
| 14 | Photos shown on the site are SR&C's own with consent, or clearly labeled placeholders | Photos list in `src/lib/photos.js`; footer note | **Today: stock placeholders from Unsplash. Replace before the site is presented as SR&C's** |
| 15 | **A visitor who only reads or fills in the contact form is not given a cookie** | `src/routes/contact.js` (no session is created; the form's own signed token replaces the session token); `tests/contact.test.js` checks there is no `Set-Cookie` | Built and tested |
| 16 | **The inquiry form does not store the visitor's internet address** (only a short-lived limit of 5 messages an hour per address, which every server shares in the `rate_limits` table as a keyed hash that cannot be turned back into the address, deleted after the hour; see `src/lib/rate-limit.js`) | `src/routes/contact.js` writes its audit entries (including caught spam) with no address; `tests/contact.test.js` and `tests/rate-limit.test.js` check that no address is stored; no inquiry column holds one; `tests/contact.test.js` checks the audit entry and the schema | Built and tested |
