# Content We Need From SR&C

Things the public site and the handoff need that we cannot invent. Each is something the client (SR&C) must give us or confirm. Until then the pages say what is true and leave the rest out. Ask the TA how to reach SR&C, and tick items off here as they arrive.

| # | What | Where it goes | Why we cannot guess it |
|---|---|---|---|
| 1 | Named contact person(s): name, role, email, phone, and a Messenger link | Get Involved page, privacy policy, inquiry replies | The brief asks for **named** people |
| 2 | Board and leadership: names, roles, short bios | About page | We have no names for SR&C's own leaders |
| 3 | Legal status (type of organization, registration, where) | About page | Never invent legal facts |
| 4 | Current partners (and permission to name them) | About page, Get Involved | Naming a partner needs their consent |
| 5 | One profile per SR&C-owned business: what it does, people employed, start date, progress toward self-sustaining | Our Businesses page (`/our-businesses`). Planned café/shave ice and farming pilots are labeled as plans; operating profiles use approved field reports | There are no operating business reports in the current data. Description and cost data are needed; sustainability progress cannot be calculated without costs |
| 6 | Annual reports, financial statements, governance documents (or "none yet") | About page, Governance & Reports section (`/about#governance-h`) | SR&C started in 2025; no separate annual reports or financial statements were included in the materials provided |
| 7 | Project locations (place names, ideally coordinates) | Impact Map | No location data given |
| 8 | Permission and consent to use any photo or story, and the photos themselves | Home, Our Work, stories | On Dec. 3, 2026, the user confirmed consent is in place for the supplied `Education - 1.JPG` and `Water Tank - 3.JPG`. Supporting consent records have not been added to this repo; other photos and real stories still need confirmation. |
| 9 | How long SR&C wants to keep inquiries, field entries, backups, and logs | Privacy policy, section 5 | A policy decision |
| 10 | The privacy contact and the named person who answers data requests | Privacy policy, sections 6 and 10 | Same as 1 |
| 11 | The exact monthly budget limit for running costs | IS 404 cost estimate, handoff | The brief says "within the budget SR&C sets" |
| 12 | Whether the logo on the kickoff title slide is official | Brand | See `brand/BRAND.md` |
| 13 | Whether staff would like Pijin labels in the field app | Field app | Faculty suggested a Pijin option; needs a fluent reviewer |
| 14 | A real-world check of the numbers on the home page (are they current?) | Results | They come from the kickoff briefing, dated November 2026 |
| 15 | **SR&C's own photos, with the consent records** (or a decision to use no photos), and their captions | Home hero, pillar cards, page headers (`src/lib/photos.js`) | User confirmed consent for `Education - 1.JPG` and `Water Tank - 3.JPG` on Dec. 3, 2026; supporting records are not in this repo. Other pages still use Unsplash placeholders, so retain the related security policy allowance and footer note until those are replaced. |
| 16 | **Named contact people** for donors and partners, university projects, and field programs (name and role for each) | Get Involved page (`CONTACT_PEOPLE` in `src/lib/content.js`) | The rubric asks for named contact people. Today the page shows the three areas with "Name coming soon". Fill in the names and the page updates |
| 17 | **SR&C's Messenger page link** (for example `https://m.me/...`) | Get Involved page (`MESSENGER_URL` in `src/lib/content.js`) | The faculty said Messenger is the main channel. Until then the page says the link is coming |
| 18 | **Who should be told when an inquiry arrives**, and a real reply-to inbox | Get Involved form (`INQUIRY_NOTIFY_EMAIL`, `EMAIL_REPLY_TO`) | Today every admin is told |
| 19 | **How giving works today**: can a donor give monthly, by what method (bank transfer, a fiscal sponsor, a US tax-deductible route?), and is there a minimum | Get Involved page, "Give" card (`WAYS_TO_HELP` in `src/lib/content.js`) | The page says only that there is no online donation page and a person follows up. We do not invent a giving method or tax status |
| 20 | **Volunteers and groups**: does SR&C host visiting volunteers or student groups in the Solomon Islands, or only remote help? Group size limits, costs, seasons, safety and child-protection rules | Get Involved page, "Volunteer or Bring a Group" card | The form asks for group size and timeframe but the page promises no trips, dates or prices |
| 21 | **Social media and share links** (Facebook page, Messenger, website address SR&C wants people to share) | Get Involved page, "Spread the Word" card | Today the card links to our own Our Work and Accountability pages only |
| 22 | **Confirm the public contact details** in the Company Profile (PO Box, phone numbers, shared email) may be shown on the site | Get Involved page, footer | They are in a draft materials review only (`docs/materials-inventory.md`, not yet merged); not published until SR&C says yes |
| 23 | **Confirm the Get Involved photos may be used** (crew at a finished station, tank and washroom, coastal village, three building shots, the office team) and that the captions are right | Get Involved page (`GET_INVOLVED_PHOTOS` in `src/lib/content.js`) | Taken from SR&C's "materials to share with students" folder, cropped, with location data removed. Photos centred on children were left out (no guardian consent). Same open question as row 8 |
