# Friday Demo Run Sheet

**Written for: whoever is at the keyboard on Friday (Conner, with Heber for the staff part).** About 6.5 minutes of live demo inside the 20-minute presentation: Demo 1 (2 min), Demo 2 (2.5 min), Demo 3 (2 min). The talking points are on pitch slides 4 to 6; this sheet is the exact clicks.

## The three rules for the day
1. **Do not present from the Domo laptop.** Domo's network filter blocks `www.solomonrise-care.org` (it calls a brand-new domain "potentially malicious") on that machine, even though the site is fine for everyone else. Use Heber's or Sharon's laptop, or a BYU machine, and check the site loads on it before you walk in.
2. **The field app runs on a real phone on cellular data**, not on the laptop and not on Domo Wi-Fi.
3. **Say what is real and what is not.** The numbers on the **Our Work** page and its project cards are calculated from approved entries, with an as-of date; the home page shows SR&C's own reported program totals, dated and labeled as SR&C's. The Local Businesses section on Our Work shows SR&C's planned pilots and says they are plans, not running businesses. The AI helper runs on Claude through the Anthropic API, and keyword rules answer if it is ever down. Judges respect that; they punish a surprise.

## Part 1: Put real data on the live site (Thursday night, about 10 minutes)
The live site starts empty. Sign in at `https://www.solomonrise-care.org/login` (admin email: the one in Secrets Manager `srca/app/settings`; password: the same secret, `ADMIN_PASSWORD`; the code comes from your authenticator app). Open **Admin → Projects → Add Project** and enter these two. Everything comes from SR&C's own briefing; nothing is invented except the map pin, which is the middle of Honiara because the briefing gives no exact sites.

| Box | Project 1 | Project 2 |
|---|---|---|
| Project Name | `Honiara School Fees` | `Honiara Clean Water Stations` |
| Pillar | Education | Clean Water & Shelter |
| Status | Active | Active |
| Start Date | leave blank | leave blank |
| Budget | leave blank | leave blank |
| Public Description | `Paying school fees from nursery through Form 7 so children can stay in school.` | `Water tanks, toilets, showers and sinks built at members' homes.` |
| Town or Village | `Honiara` | `Honiara` |
| Province | `Guadalcanal` | `Guadalcanal` |
| Latitude | `-9.4333` | `-9.4333` |
| Longitude | `159.9500` | `159.9500` |

Do **not** add the café or the farm as Active businesses: they are plans, not running businesses. The Our Businesses page shows them as the pilot plan, which is the honest picture.

**Then check Admin → Field Review.** If there are old test entries marked Approved, set them back to Pending (or Rejected) so the project you demo shows no reviewed entries yet and its card visibly changes when you approve.

**Then check the phone:** open `https://www.solomonrise-care.org/field/` on your iPhone in Safari, **Share → Add to Home Screen**, open the new icon, and tap **Sign In** *inside the app* (the Home Screen app has its own sign-in, separate from Safari). Pick a project: you should see the two above.

## Part 2: Thirty minutes before you walk in
- [ ] The laptop is **not** a Domo machine; `https://www.solomonrise-care.org` loads on it, on the venue network.
- [ ] You are signed in to the admin site in one browser window (so there is no password typing on stage), with the authenticator app open on your phone.
- [ ] Phone: on cellular, at least 50% battery, field app icon on the Home Screen, signed in, airplane mode **off**.
- [ ] Two **prepared** entries are NOT yet recorded; you will record them live. Have photos ready in the phone's camera roll (skip photos if short on time).
- [ ] A tab with the email proof: `docs/is404/evidence/email-headers.png` (the receiving mail server's SPF, DKIM and DMARC all passing, cropped to just the message details) and `docs/is404/evidence/https-check.png`.
- [ ] Optional insurance: a 60-second screen recording of Demo 2 on the phone, saved on the laptop.
- [ ] The **Our Work** page open in a second tab, on the project you will use: note its "reviewed field entries" count (or that it has no card yet). Write it down.

## Demo 1: A donor's view (2 minutes, laptop)
| Do | Say |
|---|---|
| Open the **Our Work** page. Point at a project card's numbers and the line "Every number is counted from approved field entries, as of ...". | "These numbers are not typed into the page. They are calculated from entries our field team recorded and a second person approved." |
| Click **Our Work**. | "A map of the Solomon Islands. A place appears here only after an approved entry." |
| Click **Our Businesses**. | "SR&C is planning a café and a farm. We show the plan and no invented numbers; a profile appears when a real business is opened and its figures are recorded." |
| Click **Get Involved → Give**. Fill the prepared example (a made-up name, a real inbox you own, "Individual donor", a short message, tick the consent box) and send. | "Three paths, each ending at one form with the type already filled in. Spam traps and consent are built in." |
| Resize the window to phone width, or show it on the phone. | "Same site, mobile first." |
**Email is live** (SPF, DKIM and DMARC pass on the real domain). Use **your verified address** as the demo visitor: while the SES account is in the **sandbox**, the automatic reply is only delivered to addresses verified in Amazon SES (the form still saves and the audit log records `inquiry_email_failed` for any other address). The staff notice goes to the address set at deploy time, or to an existing contact's owner. Say so plainly: "Real visitors get the reply once AWS approves our production-access request." The first message from a brand-new domain may land in Junk; say that too.

## Demo 2: A field worker with no signal (2.5 minutes, phone, then laptop)
1. On the phone, show the home screen icon and open the app. Turn **airplane mode on**. Say: "No signal, like outside Honiara."
2. Tap **New Entry**. Step through, one screen each: **Pick a Project or Business** (choose *Honiara Clean Water Stations*) → **Choose a Pillar** (if asked) → **Entry Type** (*Visit* or *People Served*) → **Numbers** (People Served: `12`) → **Photos** (*Take or Add a Photo*, or *Skip: No Photos*) → **Did They Say Yes?** (tick that everyone agreed) → **Check and Save** → **Save Entry**. It says **Saved on This Phone**.
3. Do a second entry for *Honiara School Fees* (People Served `30`). Say: "The client's test is ten entries; ours passes that in an automated test in a real browser. Live, you will see two."
4. Turn **airplane mode off**. Open **Sync Entries** and tap **Send Now**. Say: "Every entry has an ID made on the phone, so a retry is recognised and nothing is doubled."
5. On the laptop, open **Admin → Field Review**. The entries are there, **Pending**. Count them out loud.
Honest line: "Editing the same record on two phones, with a screen to choose between versions, is the next step."

## Demo 3: Staff review, approve, and reply (2 minutes, laptop; Heber can narrate)
| Do | Say |
|---|---|
| In **Field Review**, open an entry. Check the photo and consent, press **Approve**. | "A second person approves. Only approved entries count." |
| Switch to the Our Work tab and **refresh**. The project's count of reviewed field entries goes up, with today's date. | "There it is: it went from the number we wrote down to a new one, calculated, not typed." |
| Open **Our Work**: the place and project card now show. | "And the map." |
| **Admin → CRM**: open the inquiry you sent in Demo 1. Show the suggestion panel ("Made by keyword rules"), press to accept, then **Copy Draft**. | "A suggested type, pillar, owner and priority, and a draft reply a person edits. Nothing is sent from here, by design. If an AI model were switched on, the same panel would say so. AWS limits our account's use of models, so it runs on rules today." |
| **Admin → Audit Log**. | "Every sign-in and change is recorded." |

## If something goes wrong
| Problem | Do this |
|---|---|
| The site will not load on the laptop | Switch to your phone's browser on cellular. Say it is the venue network. Show `https-check.png`. |
| Phone entries will not sync | Check cellular, then **Send Now** again. Fall back to the recorded video, and say what it shows. |
| Sign-in code rejected | Wait for the next code (they change every 30 seconds). Recovery codes are in the admin guide. |
| Number does not move after approving | Hard refresh (Cmd+Shift+R). If still stuck, open the Field Review list and show the entry as Approved, then the audit log. |
| Judges ask a hard question | `docs/pitch/QA-PREP.md` has the prepared answers. |

## After the demo
Reject or delete the demo entries if you do not want them counted on the public site, or leave them and say that they are demo entries (their note field should say so).
