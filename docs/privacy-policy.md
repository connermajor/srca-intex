# Privacy Policy (Draft)

> **Draft for SRCA to review.** This is plain-language text written by the student team for the website's `/privacy` page. We are not lawyers. Before SRCA relies on it, its board (and, if it wishes, a lawyer familiar with the Solomon Islands and with US nonprofit rules) should read it and fix anything that does not match how SRCA really works. Items in [square brackets] must be filled in. The section "Promises This Policy Makes" at the end is for the team and is **not** part of the public text.

---

## Privacy Policy for Solomon Rise & Care Association

*Last updated: [date]*

Solomon Rise & Care Association ("SRCA", "we") helps families in the Solomon Islands with education, clean water and shelter, and jobs. This page explains what information we collect through this website and our field app, why, who can see it, how long we keep it, and what choices you have. We collect only what we need.

**Who to ask:** [Named contact person, role], at [email address] [and phone or Messenger link].

### 1. What We Collect

**When you contact us through the inquiry form.** The form asks for:
- what you are contacting us about (donor, funder, university, business, volunteer or mentor, other)
- your name and email address (required), and your phone number (optional)
- your organization and role, if you are not writing as an individual
- your country or state
- the pillars you are interested in and how you would like to help
- your giving range (donors and funders only) and your university and program (universities only)
- your message
- whether you want our newsletter (optional)
- your agreement that we may contact you about your inquiry
- the page of our website you were on when you sent it (recorded automatically)

**Information about the people we serve, recorded by our field staff.** Field staff record visits, the number of people served, business figures (such as number of employees and monthly revenue), a short note, and the GPS location of the visit. They add photos and stories **only with the consent of the people shown or quoted**, and for a child, only with a parent or guardian's consent. We record who gave consent and when. We do not put the names of people we serve in public results.

**Staff accounts.** For our own staff we keep a name, email, role, and sign-in security information (a password stored in scrambled form, and an authenticator-app secret stored encrypted). We keep a log of staff sign-ins and changes to protect the people whose information we hold.

**Technical information.** We use your internet address briefly to limit spam and password guessing. We do not store it with your inquiry. [Staff sign-in and change logs do include the address staff connected from.]

**What we do not collect.** We do not use advertising trackers. Visitors to the public pages do not receive a cookie. Staff receive one sign-in cookie. [If analytics are added later, update this section first.]

### 2. Why We Use It

- To reply to your inquiry, and to track it until it is finished (we keep a simple list of inquiries, who is looking after each, and its status).
- To keep partners and donors informed, if you chose the newsletter.
- To show results, stories, and photos on this website, **only** from entries our staff have reviewed and approved, and only with consent.
- To write updates for donors. We may use an AI writing assistant to draft text from approved field entries; a person reads and approves everything before it is sent or published.
- To keep this website and the people in our care safe.

### 3. Who Can See It

- **Our staff**, according to their role. Viewers can look, editors can change content, and admins manage accounts. Only admins can export the inquiry list.
- **Companies that help us run the service**, only so they can do that work: Amazon Web Services (hosting, storage, and email delivery) [and the AI service, named here once chosen: [name], which receives only inquiry text needed to suggest a category or draft a reply, with names and contact details removed where we can].
- **No one else.** We do not sell or rent your information. We do not send photos of people, or any information about people we serve, to an AI service.
- We may share information if the law requires it, or to protect someone from serious harm.

### 4. Where It Is Kept

Our website and database run on Amazon Web Services in the **United States (Oregon)**. This means information about people in the Solomon Islands and elsewhere is stored and handled in the United States. Our field app keeps entries on the phone until it can send them, so staff can work without a signal.

### 5. How Long We Keep It

[SRCA to confirm these periods.]
- Inquiries: [3 years] after the last contact, then deleted or made anonymous.
- Newsletter list: until you unsubscribe.
- Field entries and approved results: [for as long as SRCA reports on that program]. Names of people who gave consent are kept for as long as the story or photo is used.
- Photos and stories: until consent is withdrawn, or the program ends.
- Backups: kept for [7] days, then replaced.
- Sign-in and change logs: [2 years].

### 6. Your Choices and Rights

You can ask us to:
- **tell you** what we hold about you,
- **correct** it,
- **delete** it,
- **stop** emailing you (every newsletter has an unsubscribe link), or
- **withdraw consent** for a story or photo. If you are shown or quoted in one, you (or your parent or guardian) can ask us at any time, in person, through a SRCA staff member, or at the contact above. We take it off the website straight away.

Contact [named person] at [email]. We aim to reply within [30 days]. We will treat your request the same way wherever you live.

**Please be aware:** once a photo or story has been public, we cannot recall copies others have already saved. That is why we only publish with consent and keep it to what is needed.

### 7. Children

Our website is not aimed at children, and the inquiry form is for adults. Field staff may record a story or photo that includes a child **only** with a parent or guardian's consent. A child's name is never published.

### 8. Security

We protect information with: encrypted connections (HTTPS); staff sign-in with a password **and** a code from an authenticator app; roles so people see only what they need; a record of who signed in and who changed what; a private database that is not reachable from the internet and accounts that can only do what they need; and daily backups. No system is perfectly secure. If something goes wrong that could affect you, we will tell you [and the affected people] as soon as we can.

### 9. Changes

If we change this policy we will update the date at the top and, for important changes, tell people who have contacted us.

### 10. Contact

[Named contact], Solomon Rise & Care Association, [address], [email], [phone or Messenger link].

---

## Promises This Policy Makes (For the Team, Not Public)

The policy is only honest if the product keeps these promises. Check each before launch:

| # | Promise | Where it is enforced | Status |
|---|---|---|---|
| 1 | The form asks only the listed fields; consent to be contacted is required; newsletter is a separate optional box | Inquiry form and its validation | To build |
| 2 | The address used for spam limiting is **not stored** with the inquiry | Inquiry route (keep it in memory only) | To build |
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
