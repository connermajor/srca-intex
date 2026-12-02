# Admin Guide: Running the SRCA Website

For SRCA staff. You do not need to know how to program. Every step names the exact button you will see.

**What this guide covers today:** signing in, setting up two-step sign-in, adding and removing staff, roles, lost phones, and the audit log, and the Supporters CRM (including exporting it). Publishing updates and approving field entries are written when those screens are built (see "Coming Soon" at the end).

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

1. After signing in, click **Maintain Users** (in the dark bar at the top, or on **Admin Home**).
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
2. If someone leaves SRCA, do this the same day.

You cannot delete your own account or the last admin.

## 7. Someone Lost Their Phone

First try their **recovery codes** (section 2). If they have no codes:

1. An admin opens **Maintain Users**, clicks **Edit** next to that person.
2. At the bottom, under **Lost Phone?**, click **Reset Two-Step Verification** and confirm.
3. The next time that person signs in with their password, they set up two-step sign-in again on their new phone (section 1, step 3) and get new recovery codes.

Before resetting, make sure the request really comes from that person (ask them something only they would know, or call them). The reset is recorded in the audit log.

If **every** admin is locked out, a technical person must reset an account directly; see the runbook.

## 8. The Audit Log

*(Admins only.)* Click **Audit Log** in the dark bar. It lists who signed in, who failed to, and who added, changed, or removed people, with the time and the place they connected from. It cannot be edited. Check it from time to time. Things worth a closer look:

- Many **login failed** entries for one email: someone may be guessing that password.
- A sign-in at a strange hour or from somewhere unexpected: ask the person.

## 9. Keeping the Site Safe

- **Never share a login.** Everyone has their own, so the audit log is accurate.
- **Never send a password, recovery code, or 6-digit code** in a message, email, or screenshot, to anyone, including "the website team".
- Use a screen lock on your phone; it holds your authenticator.
- Use a different password here than anywhere else.
- If something looks wrong, tell an admin right away.

## 10. Supporters (the CRM)

**Supporters** (in the staff menu on the left, or the Menu button on a phone) lists every donor, partner and volunteer: who owns the relationship, its stage (New, Contacted, In Conversation, Partner or Donor, Closed), the last contact and the next follow-up. Everyone signed in can look. Editors and admins can add and change supporters. Only admins can delete or export.

- **Find someone:** type part of a name, email or organization in the search box, or choose a Type, Stage, Owner, Pillar or Tag, then press **Apply**. Tick **Follow-up due** or **Inquiry overdue** to see who needs attention.
- **Add someone:** press **Add Supporter**, fill in the form, and answer **Consent to Contact** (did they agree, and how do you know). Each email can belong to only one supporter; if it is already there, the page links you to them.
- **Log a call, email, meeting or Messenger chat:** open the supporter, fill in **Log an Interaction**, and add a **Follow Up By** date if you promised to get back to them. Due follow-ups appear on Admin Home until you press **Mark Done**.
- **Someone says stop:** open them and use **Record a Consent Change** (choose "Withdrew or refused"). Their page then says "Do not contact this person." Consent is never edited away; the history keeps every change.
- **Website inquiries** appear on the supporter's timeline. Set the status and who it is assigned to, then **Save**. An inquiry still "New" after five business days is flagged as overdue.
- **Export to a spreadsheet (admins only):** open **Supporters**, choose any filters, then press **Export CSV**. The file downloads as `srca-supporters-<date>.csv` with only the supporters shown. Every export is written to the audit log. Keep the file private and delete it when you are done.
- **Delete someone (admins only):** open them and press **Delete**. This erases their inquiries, timeline and consent records, so use it only for a "please delete my information" request.
- **Organizations** (on Admin Home) holds the funders, NGOs, universities and businesses that supporters belong to.

## Coming Soon (Written When the Screens Exist)

Before the project is handed over, a staff member with no developer's help must do these three things. Their steps will be added here, each with exact buttons:

1. **Publish an update** to a public page (draft, review, publish)
2. **Approve a field entry** so it appears in the public results
3. **Export the CRM** to a spreadsheet (admins only): see section 10 above

## Words You May See

| Word | Meaning |
|---|---|
| **Two-step verification** | Sign-in needs your password and a code from your phone |
| **Authenticator app** | The free phone app that makes the 6-digit codes |
| **Recovery code** | A one-time code that works instead of the phone code |
| **Audit log** | The record of who did what and when |
| **Role** | What a person is allowed to do: viewer, editor, or admin |
