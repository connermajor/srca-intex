# Content We Need From SRCA

Things the public site and the handoff need that we cannot invent. Each is something the client (SRCA) must give us or confirm. Until then the pages say what is true and leave the rest out. Ask the TA how to reach SRCA, and tick items off here as they arrive.

| # | What | Where it goes | Why we cannot guess it |
|---|---|---|---|
| 1 | Named contact person(s): name, role, email, phone, and a Messenger link | Contact page, privacy policy, inquiry replies | The brief asks for **named** people |
| 2 | Board and leadership: names, roles, short bios | About page | We have no names for SRCA's own leaders |
| 3 | Legal status (type of organization, registration, where) | About page | Never invent legal facts |
| 4 | Current partners (and permission to name them) | About page, Get Involved | Naming a partner needs their consent |
| 5 | One profile per SRCA-owned business: what it does, people employed, start date, progress toward self-sustaining | Our Businesses page. Today only two **planned** pilots are mentioned (a café and shave ice shop, and farming), both described as plans | There are no running businesses to profile yet |
| 6 | Annual reports, financial statements, governance documents (or "none yet") | Accountability page | SRCA started in 2025; nothing is published yet |
| 7 | Project locations (place names, ideally coordinates) | Impact Map | No location data given |
| 8 | Permission and consent to use any photo or story, and the photos themselves | Home, Our Work, stories | Consent is required; we have none |
| 9 | How long SRCA wants to keep inquiries, field entries, backups, and logs | Privacy policy, section 5 | A policy decision |
| 10 | The privacy contact and the named person who answers data requests | Privacy policy, sections 6 and 10 | Same as 1 |
| 11 | The exact monthly budget limit for running costs | IS 404 cost estimate, handoff | The brief says "within the budget SRCA sets" |
| 12 | Whether the logo on the kickoff title slide is official | Brand | See `brand/BRAND.md` |
| 13 | Whether staff would like Pijin labels in the field app | Field app | Faculty suggested a Pijin option; needs a fluent reviewer |
| 14 | A real-world check of the numbers on the home page (are they current?) | Results | They come from the kickoff briefing, dated November 2026 |
| 15 | **SRCA's own photos, with the consent records** (or a decision to use no photos), and their captions | Home hero, pillar cards, page headers (`src/lib/photos.js`) | Today's photos are free stock placeholders loaded from images.unsplash.com. That sends each visitor's address to a third party, our privacy policy lists no such provider, and two show identifiable people. Replace them, then remove the Unsplash entry from the security policy in `src/createApp.js` and the footer note |
| 16 | **Named contact people** for donors and partners, university projects, and field programs (name and role for each) | Contact page (`CONTACT_PEOPLE` in `src/lib/content.js`) | The rubric asks for named contact people. Today the page shows the three areas with "Name coming soon". Fill in the names and the page updates |
| 17 | **SR&C's Messenger page link** (for example `https://m.me/...`) | Contact page (`MESSENGER_URL` in `src/lib/content.js`) | The faculty said Messenger is the main channel. Until then the page says the link is coming |
| 18 | **Who should be told when an inquiry arrives**, and a real reply-to inbox | Contact form (`INQUIRY_NOTIFY_EMAIL`, `EMAIL_REPLY_TO`) | Today every admin is told |
