# Admin Guide: Running the SR&C Website

For SR&C staff. You do not need to know how to program. Every step names the exact button you will see.

**What this guide covers today:** signing in, setting up two-step sign-in, adding and removing staff, roles, lost phones, and the audit log, and the CRM (including exporting it). Publishing updates and approving field entries are written when those screens are built (see "Coming Soon" at the end).

## 1. Signing In for the First Time

Someone with an admin account creates your account (section 4) and tells you your email and a first password. Then:

1. Open the website. At the very bottom right, click **Admin Sign In**. (Or go to the address of the site followed by `/login`.)
2. Type your **Email** and **Password**, and click **Sign In**.
3. The site now asks you to **Set Up Two-Step Verification**. This means signing in needs your password **and** a code from your phone, so a stolen password alone is not enough. It takes about two minutes:
   1. On your phone, install an **authenticator app**: Google Authenticator, Microsoft Authenticator, or Authy. They are free.
   2. In the app, choose **Add account** and **Scan QR code**, then point the camera at the picture on your computer screen. (If you cannot scan it, choose "Enter a setup key" in the app and type the key shown on the page under the picture. Spaces do not matter.)
   3. The app now shows a 6-digit code that changes every 30 seconds. Type the current code into the **Verification Code** box and click **Turn On Two-Step Verification**.
4. **Save Your Recovery Codes.** The next page shows 10 codes. If you ever lose your phone, each one lets you sign in once. **This is the only time they are shown.** Copy them into a password manager, or print the page and keep it somewhere safe (not on your phone). Then click **I Saved Them, Continue**.

You are now in the admin area.

## 2. Signing In Every Day

1. Click **Admin Sign In** (bottom right of any page), enter your **Email** and **Password**, and click **Sign In**.
2. Open your authenticator app and type the 6-digit code into **Verification Code**. Click **Verify**.
3. When you are finished, click **Log Out** at the top right. Always log out on a shared or public computer.

If you type a wrong password or code several times, the site makes you wait 15 minutes. That protects your account; just wait and try again.

**Using a recovery code:** if you cannot use your phone, type one of your recovery codes (like `ABCDE-FGHIJ`) into **Verification Code** instead. Each code works once. You can type it in lower case and with or without the dash.

## 3. What Each Role Can Do

Every person has one role. An admin chooses it.

| Role | Can do |
|---|---|
| **Viewer** | Look at information. Cannot change anything |
| **Editor** | Everything a viewer can, and add, change, and delete content (as those screens are added) |
| **Admin** | Everything an editor can, plus manage staff accounts (**Maintain Users**), reset someone's two-step sign-in, and see the **Audit Log** |

Give people the smallest role that lets them do their job. There must always be at least one admin; the site will not let you remove the last one.

## 4. Adding a Person

*(Admins only.)*

1. After signing in, click **Users & Audit** in the staff menu (or **Maintain Users** on the Dashboard).
2. Click **Add User**.
3. Fill in **First Name**, **Last Name**, **Email (the Login Name)**, **Role**, and **Password**. The password must be at least 8 characters. Pick a one-time password and tell the person privately (not in a group chat); they should change it as soon as the site offers.
4. Click **Add User**. The person appears in the list.

They follow section 1 the first time they sign in.

## 5. Changing a Role, a Name, or a Password

*(Admins only.)*

1. **Maintain Users**, then click **Edit** next to the person.
2. Change what you need. **Leave Password empty to keep the current password.** Type a new one to replace it.
3. Click **Save Changes**.

A change of role takes effect immediately, even if the person is signed in right now.

## 6. Removing a Person

*(Admins only.)*

1. **Maintain Users**, then click **Delete** next to the person and confirm.
2. If someone leaves SR&C, do this the same day.

You cannot delete your own account or the last admin.

## 7. Someone Lost Their Phone

First try their **recovery codes** (section 2). If they have no codes:

1. An admin opens **Maintain Users**, clicks **Edit** next to that person.
2. At the bottom, under **Lost Phone?**, click **Reset Two-Step Verification** and confirm.
3. The next time that person signs in with their password, they set up two-step sign-in again on their new phone (section 1, step 3) and get new recovery codes.

Before resetting, make sure the request really comes from that person (ask them something only they would know, or call them). The reset is recorded in the audit log.

If **every** admin is locked out, a technical person must reset an account directly; see the runbook.

## 8. The Audit Log

*(Admins only.)* Click **Users & Audit** in the staff menu, then the **Audit Log** tab. The account-security numbers are at the top. It lists who signed in, who failed to, and who added, changed, or removed people, with the time and the place they connected from. It cannot be edited. Check it from time to time. Things worth a closer look:

- Many **login failed** entries for one email: someone may be guessing that password.
- A sign-in at a strange hour or from somewhere unexpected: ask the person.

## 9. Keeping the Site Safe

- **Never share a login.** Everyone has their own, so the audit log is accurate.
- **Never send a password, recovery code, or 6-digit code** in a message, email, or screenshot, to anyone, including "the website team".
- Use a screen lock on your phone; it holds your authenticator.
- Use a different password here than anywhere else.
- If something looks wrong, tell an admin right away.

## 10. The CRM

**CRM** (in the staff menu on the left, or the Menu button on a phone) lists every donor, partner and volunteer: who owns the relationship, its stage (New, Contacted, In Conversation, Partner or Donor, Closed), the last contact and the next follow-up. Everyone signed in can look. Editors and admins can add and change contacts. Only admins can delete or export.

- **Find someone:** type part of a name, email or organization in the search box, or choose a Type, Stage, Owner, Pillar or Tag, then press **Apply**. Tick **Follow-up due** or **Inquiry overdue** to see who needs attention.
- **Add someone:** press **Add Contact**, fill in the form, and answer **Consent to Contact** (did they agree, and how do you know). Each email can belong to only one contact; if it is already there, the page links you to them.
- **Log a call, email, meeting or Messenger chat:** open the contact, fill in **Log an Interaction**, and add a **Follow Up By** date if you promised to get back to them. Due follow-ups appear on the Dashboard until you press **Mark Done**.
- **Someone says stop:** open them and use **Record a Consent Change** (choose "Withdrew or refused"). Their page then says "Do not contact this person." Consent is never edited away; the history keeps every change.
- **Website inquiries** appear on the contact's timeline. Set the status and who it is assigned to, then **Save**. An inquiry still "New" after five business days is flagged as overdue. Inquiries from the **Get Involved** page list the person's answers for their type (for example the organization and role for a partner, or the group size for a volunteer group) under their message. A new contact's Type is set from what they chose (Give = Donor, Partner = Partner, Volunteer = Volunteer, a question = Other); change it if it is wrong. If they named an organization, add it under **Organizations** yourself once you have spoken with them.
- **Export to a spreadsheet (admins only):** open **CRM**, choose any filters, then press **Export CSV**. The file downloads as `srca-crm-<date>.csv` with only the contacts shown. Every export is written to the audit log. Keep the file private and delete it when you are done.
- **Delete someone (admins only):** open them and press **Delete**. This erases their inquiries, timeline and consent records, so use it only for a "please delete my information" request.
- **Organizations** (a tab under **Projects** in the staff menu) holds the funders, NGOs, universities and businesses that contacts belong to.

## 11. Reviewing Field Entries

Staff in the field record their work in the field app, even with no signal. When their phone reaches the internet, the entries arrive here, **waiting for a person to look at them.** Only entries you **approve** count toward the numbers on the public site and the map. This is on purpose: nothing a phone sends reaches the public until a person has checked it.

**To review:**

1. In the staff menu, choose **Projects**, then the **Field Review** tab. The number in brackets, for example **Field Review (3)**, is how many are waiting.
2. The queue lists the waiting entries, **oldest first**. Choose an entry to open it.
3. Check what was recorded: the date, the project, the numbers, the note, and **who gave consent**. Editors and admins also see the photos. They show people, so viewers do not.
4. Press **Approve**, or write a short reason and press **Reject**. After you decide, the next waiting entry opens, so you can keep going.

**Reject anything that is wrong or unclear, or that has photos without proper consent.** An entry with photos but no recorded consent shows a red warning. A child's photo needs a guardian's consent too. The reason you type is saved in the audit log.

**Made a mistake?** Open the entry and press **Send Back To Pending**. An approved entry that you send back **disappears from the public numbers and the map immediately.**

**Two people at once.** If two people open the same entry and both press a button, only the first one counts. The second sees "already decided" and nothing is overwritten.

**Who can do what:** viewers can read the queue; editors and admins can decide and see photos. Every decision is written to the **Audit Log** with who made it.

## 12. Projects (What the Field App Records Against)

The field app can only record a visit **against a project or business**, so the list in the staff menu under **Projects** is what field staff see in the app's drop-down. **Until at least one project exists, the field app has nothing to choose.**

**To add one:**

1. Choose **Projects** in the staff menu, then **Add Project**.
2. Fill in the **Project Name** (for example "Tetere School Fees" or "Honiara Cafe"), the **Pillar**, and the **Status**.
   - SR&C's own businesses, such as the cafe or the farm, are **Job Creation** projects. The app lists them as businesses.
   - **Planned, Active and Paused** projects appear in the field app. **Completed** ones do not.
3. Under **The Place**, type the **town or village** and its **province**. If that place already exists it is reused; otherwise it is created. Leave all four place boxes blank if there is no place yet.
4. To put the place on the **public map**, also type its **latitude and longitude** (in Google Maps, right-click the spot to copy its numbers; the Solomon Islands are at about -6 to -12 and 155 to 170). A place appears on the map once it has a position **and** has an active or completed project, or an approved field entry.
5. Press **Add Project**. The change is written to the audit log.

**Field staff can add one too.** In the field app, under the project list, **Not in the list? Add a project or business** lets them add a name, a pillar and optionally a town and province, even with no signal. These arrive as **Planned**, with **no map position**, so they do **not** appear on the public map. Open **Projects** now and then, check the name, set the status to **Active** if it is real, and add the latitude and longitude. If two phones add the same name, only one project is made. The audit log shows who added it.

**To change one,** press **Edit** beside it. **To remove one,** an admin presses **Delete**, but only if it has no field entries; otherwise set its status to **Completed** so it leaves the app's list and its history stays.

**Who can do what:** viewers can look; editors and admins can add and change; only admins can delete.

## 13. The Dashboard and the Insights Page

- **Dashboard** (the first page after you sign in): **Needs You Today** lists everything someone is waiting on, starting with field entries waiting for review. It works like a checklist: each open item has a button to go and do it, and once its count reaches zero it gets a check and moves into **Done** (click to see those). Below it: a short **Snapshot** of the results (more on Insights), the follow-ups due this week (press **Mark Done** when one is finished), your last sign-in, the exchange rate, and a shortcut to each part of the staff area.
- **Insights** (in the menu, or **See All Insights** on the Dashboard; it used to be called Metrics, and old links still work). The links at the top jump to each part:
  - **Today:** the number that matters most, **Field Entries Waiting for Review**. The goal is to decide every entry within 3 days of it arriving, because the public results only count approved entries. The card says whether you are on goal, how long the oldest entry has waited, and how many were waiting at this time last week. Press **Review the Oldest First** to start.
  - **Impact:** what the approved work adds up to so far: people served, approved entries, provinces reached and active projects, by pillar and by province.
  - **Supporters:** where contacts are in the relationship (click a stage to see those contacts in the CRM), what new inquiries ask about, how fast we reply, and what was given.
  - **Trends:** the same numbers week by week. Choose 8 weeks, 12 weeks or 6 months under **Period** (this also sets the Supporters period).
  - **Field Work:** where the waiting entries are, whether the field app is sending entries, and people waiting on a reply.
- **Viewers** see the same numbers, but no buttons that change anything.
- **Account security** (two-step sign-in coverage, sign-ins and failed sign-ins) is at the top of the **Audit Log** page, for admins.

**The menu:** **Projects**, **Field Review** and **Organizations** share one menu item, **Projects**, with tabs across the top of the page to move between them. The number in brackets is how many field entries are waiting for review. **Users** and the **Audit Log** share one menu item too, **Users & Audit** (admins only).

## 14. Page Text (Change the Words on a Page)

Use this to change what the three pillar pages say (Education, Clean Water and Shelter, Job Creation). You write your changes as a **draft** first. Visitors see nothing new until you press **Publish**, and every version is kept so you can go back.

1. Sign in and click **Page Text** in the menu. You see the three pages. The column **What Visitors See** says which version is live (or "The built-in text" if nobody has changed it yet), and **Draft** says whether you have changes waiting.
2. Click **Edit** next to the page. The form shows the text as it is now.
3. Change what you want:
   - **Short Summary** is the one sentence on the home page card.
   - **Opening Sentence** sits under the page title.
   - **Page Text** is the main text. Start a line with `## ` (two hash marks and a space) for a heading, start a line with `- ` (a dash and a space) for a bullet, and leave a blank line between paragraphs.
   - **What Did You Change?** is optional. A few words here help whoever reads the history later.
4. Press **Save Draft** to keep your work privately. You can come back to it later. Only one draft per page exists, so if a teammate saved one, you will see theirs when you open the page.
5. Read **How the Text Will Look** at the bottom of the page. When you are happy, press **Publish**. The live page changes right away.

**Do not type numbers about how many people were helped.** The numbers on the pages are calculated from approved field entries so they always carry a date; typing them here would put an old number on the website.

**Go back to an older version:** click **History** next to the page, find the version, and press **Restore as Draft**. That copies it into the draft; it does not change the live page. Read it, then press **Publish** if you still want it.

**Throw away your changes:** on the edit page press **Discard Draft**. The live page does not change.

Every save, publish and restore appears in the Audit Log. Viewers can read the text and the history but cannot change anything.

## Coming Soon (Written When the Screens Exist)

Before the project is handed over, a staff member with no developer's help must do these three things. Their steps will be added here, each with exact buttons:

1. ~~Publish an update to a public page (draft, review, publish)~~ **Done: see section 14 above**
2. ~~Approve a field entry so it appears in the public results~~ **Done: see section 11 above**
3. **Export the CRM** to a spreadsheet (admins only): see section 10 above

## Words You May See

| Word | Meaning |
|---|---|
| **Two-step verification** | Sign-in needs your password and a code from your phone |
| **Authenticator app** | The free phone app that makes the 6-digit codes |
| **Recovery code** | A one-time code that works instead of the phone code |
| **Audit log** | The record of who did what and when |
| **Role** | What a person is allowed to do: viewer, editor, or admin |
