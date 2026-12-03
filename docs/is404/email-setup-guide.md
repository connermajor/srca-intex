# Email From Our Own Domain: Setup Guide

**Written for: whoever on the team runs the AWS and DNS steps.** Allow about 30 minutes of your own time, plus waiting.

**What the brief asks:** auto-replies and staff notifications "sent from SRCA's domain with SPF, DKIM, and DMARC set up so they don't land in spam." This guide does that for `solomonrise-care.org` with Amazon SES. The website code is already written; it only needs the settings below. Until then, emails are printed to the server log and nobody is emailed.

## The one thing that can bite you: AWS "sandbox" mode

A new SES account is in a **sandbox**: it can only send to addresses you have verified one by one, so the automatic reply to a real visitor will be refused. Leaving the sandbox means asking AWS, and AWS answers in **about a day** (sometimes longer, and it can say no). **Do step 2 first and let it run while you do the rest.** If AWS has not answered by the demo, the fallback is in the last section.

A refused email never breaks the website: the inquiry is still saved, and the failure is written to the audit log as `inquiry_email_failed`.

## Step 1. Create the domain in SES (2 minutes)

On the computer where you run the other `infra/` scripts, in the project folder:

```powershell
pwsh ./infra/aws-50-ses.ps1 -CheckOnly                       # looks only; shows where things stand
pwsh ./infra/aws-50-ses.ps1 -DmarcReportEmail you@example.com   # creates it
```

Use a mailbox a person reads for `-DmarcReportEmail`: mail systems send small daily summaries there. The script checks the account name and Region, asks you to confirm, and then:
- creates an SES identity for the domain with **DKIM** (AWS signs every message),
- sets a **custom MAIL FROM** domain, `mail.solomonrise-care.org`, so SPF lines up with the From address,
- prints the **DNS records** you must add and saves them to `infra/email-dns-records.txt`.

It is safe to run again at any time.

## Step 2. Ask AWS to leave the sandbox (1 minute)

```powershell
pwsh ./infra/aws-50-ses.ps1 -RequestProduction
```

It sends AWS a truthful request: transactional email only, to people who wrote to us through our own contact form plus staff notifications, a few dozen a month, no marketing. Watch the email inbox of the AWS account for the answer. (Console route if you prefer: **Amazon SES**, then **Account dashboard**, then **Request production access**.)

## Step 3. Add the DNS records at Squarespace (10 minutes)

The domain lives at Squarespace. You need to be signed in as someone who manages it.

1. Go to **account.squarespace.com** and open **Domains**.
2. Click **solomonrise-care.org**.
3. Click **DNS**, then **DNS Settings**.
4. Scroll to **Custom Records** and click **Add Record**.
5. Add each record from `infra/email-dns-records.txt`, one at a time:

   | You pick | **Host** box | **Data** (value) box |
   |---|---|---|
   | CNAME (three of them) | the HOST column, for example `abc123..._domainkey` | the VALUE column, ending `.dkim.amazonses.com` |
   | MX (one) | `mail` | `feedback-smtp.us-west-2.amazonses.com`, with **Priority** `10` |
   | TXT (SPF) | `mail` | `v=spf1 include:amazonses.com ~all` |
   | TXT (DMARC) | `_dmarc` | the whole `v=DMARC1; ...` line. **A `_dmarc` record already exists** (see the box below): edit it, do not add a second |

6. Click **Save** after each one.

**Already there, do not duplicate:** Squarespace put two records on this domain when it was set up with no email: a root **SPF** (`v=spf1 -all`, meaning "this domain sends no mail") and a **DMARC** at `_dmarc` (`v=DMARC1; p=reject; sp=reject; adkim=s; aspf=s`). Leave the root SPF alone: our SPF lives on `mail.solomonrise-care.org`, a different name, so they do not clash. For DMARC, **edit the existing `_dmarc` record** and replace its value with the line from `infra/email-dns-records.txt` (the one that starts `v=DMARC1; p=none`). Two DMARC records on one name make mail systems ignore DMARC entirely. `node scripts/check-email-dns.js` says WRONG with an "edit that record" note while the old value is still there, and warns if there are two.

Two traps: **type the HOST column, not the full name** (Squarespace adds `.solomonrise-care.org` itself; typing it twice is the most common mistake). And **do not paste quotation marks** around TXT values. The screen labels may differ a little from what I describe; I have not seen your Squarespace screen, so go by the column names (Host, Type, Data).

## Step 4. Check it worked

DNS takes a few minutes to a few hours to spread. Check without AWS:

```bash
node scripts/check-email-dns.js
```

Each record shows `OK`, `MISSING` (not visible yet, or typed wrong) or `WRONG` (visible with a different value). It also warns if there are **two SPF records** on one name, which makes mail systems ignore both. When every line says OK:

```powershell
pwsh ./infra/aws-50-ses.ps1
```

You want **DKIM: SUCCESS**, **MAIL FROM: SUCCESS** and **Can send: yes**. AWS can take up to a few hours after DNS is correct.

## Step 5. Send a test and keep the proof

1. While still in the sandbox, verify your own address once: **Amazon SES**, **Identities**, **Create identity**, **Email address**, type it, click **Create identity**, then click the link AWS emails you. (After production access this is not needed.)
2. Send the test:
   ```powershell
   pwsh ./infra/aws-50-ses.ps1 -TestTo you@example.com
   ```
3. In Gmail open the message, click the three dots, then **Show original**. You should see **SPF: PASS**, **DKIM: PASS** and **DMARC: PASS** at the top. **Take a screenshot** and save it as `docs/is404/evidence/email-headers.png`. That screenshot is the evidence that the brief's email requirement is met. Check the spam folder too and say what you found.

## Step 6. Turn it on in the website

```powershell
npm run bundle
pwsh ./infra/aws-40-beanstalk.ps1 -EmailFrom "SR&C <no-reply@solomonrise-care.org>" -EmailReplyTo "a-mailbox-people-read@example.org" -NotifyEmail "you@example.org,teammate@example.org"
```

- `-EmailFrom` turns real sending on and is the address people see. It must be on the verified domain.
- `-EmailReplyTo` is where a reply goes when a visitor answers the automatic email. Choose a mailbox a person reads.
- `-NotifyEmail` is who is told about each new inquiry. Left out, every admin is told.

A later deploy **without** these flags leaves email on; it never switches it back off. Then submit the Get Involved form on the live site: the visitor should get the automatic reply and staff the notification.

## Step 7. Make DMARC strict (after the test passes)

DMARC starts in watch-only mode (`p=none`), which is safe while you test. Once the headers show DMARC PASS, change it so spoofed mail is held back:

```powershell
pwsh ./infra/aws-50-ses.ps1 -DmarcPolicy quarantine -DmarcReportEmail you@example.com
```

Then **edit the existing `_dmarc` TXT record at Squarespace** to the new value (do not add a second one).

## If AWS has not granted production access by the demo

Say so honestly. Verify the demo recipients as SES **Email address** identities (Step 5, item 1) and send to those: the automatic reply and the staff notification then work for them. Show the headers screenshot as proof the domain is set up correctly, and say that real visitors will receive the reply once AWS approves the request. Do not claim more than that.

## When something looks wrong

| What you see | Likely cause | Fix |
|---|---|---|
| Records say `MISSING` for hours | The HOST was typed with the domain on the end | Delete the record, add it again with only the HOST column |
| `DKIM: PENDING` but all records `OK` | AWS has not rechecked yet | Wait up to a few hours, run `aws-50-ses.ps1` again |
| `MAIL FROM: FAILED` | The MX record is missing, or its priority is not 10 | Fix the `mail` MX record |
| Warning: two SPF records | Another service added its own | Merge into one record: `v=spf1 include:amazonses.com include:other ~all` |
| Test email lands in spam | DMARC or DKIM not passing yet | Read the headers; fix what says FAIL |
| `inquiry_email_failed` in the audit log | Still in the sandbox, or the From address is not on the verified domain | Step 2, or fix `-EmailFrom` |

## Cost and ownership

Email costs about **$0.10 per 1,000 messages**, effectively nothing at our size. **SR&C must own the AWS account and the domain at handoff** (the brief says so); the handoff document lists this.
