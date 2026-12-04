# Runbook: Common Tasks for Whoever Maintains the Site

For the technical person (a developer, or a patient volunteer who can follow commands). Staff tasks that need no technical skill are in `docs/admin-guide.md`. AWS console labels change from time to time; follow the intent if a button is named differently. The full AWS build is in `docs/is404/aws-setup-guide.md`.

**Golden rules:** never paste a password, key, or code into chat, email, screenshots, or the repository. Make changes through a pull request. Test before you deploy. When unsure, look in the **Audit Log** and the **CloudWatch logs** first.

## At a Glance: Where Things Live

| Thing | Where |
|---|---|
| Code, docs, tests | GitHub repository `connermajor/srca-intex` (SR&C should move it to an account SR&C owns at handoff) |
| The running site | Elastic Beanstalk environment `srca-intex-prod`, application `srca-intex`, Region us-west-2 |
| Database | RDS PostgreSQL `srca-db` (private; reachable only from a shell inside the VPC) |
| Passwords and keys | AWS Secrets Manager: `srca/database/app-role`, `srca/app/settings` |
| Photos | The private S3 bucket named in the environment settings (`PHOTO_BUCKET`) |
| Email sending | Amazon SES, from a verified domain |
| Logs | Beanstalk, then **Logs**, or CloudWatch Logs (kept 7 days) |
| Costs | Billing and Cost Management, the `srca-project-cap` budget alert |

## Check That the Site Is Healthy

Open these in a browser or with `curl` (replace the address):

- `https://YOUR-SITE/health/live` should answer `{"status":"live"}`: the program is running.
- `https://YOUR-SITE/health/ready` should answer `{"status":"ready"}`: it can also reach the database. A `503` here means the database is the problem.

In the Elastic Beanstalk console the environment health should be **Ok**.

## Deploy a New Version

1. On your computer, in the repository: `git checkout main`, `git pull`.
2. `npm ci`, then `npm test` (set `TEST_DATABASE_URL` to a throwaway database; see `docs/LOCAL-DEV.md`). Do not deploy if anything fails.
3. `npm run bundle`. This makes `dist/srca-intex-<version>.zip`. Do not zip by hand.
4. Deploy with the script, which uploads the zip, makes a new version, updates the environment `srca-intex-prod` and waits for **Green**: `pwsh ./infra/aws-40-beanstalk.ps1 -AnthropicApi`. **Keep `-AnthropicApi` on every deploy.** It is what passes the AI helper's key to the servers; without it the key is not passed and the helper falls back to keyword rules (the site keeps working). Read the account number and environment name it prints before you confirm. (The console route also works: Elastic Beanstalk, `srca-intex-prod`, **Upload and deploy**, which keeps the settings the environment already has.)
5. Wait for health **Ok**, then check `/health/live` and `/health/ready`, and click through the home page and the admin sign-in.
6. If it goes wrong: Elastic Beanstalk, **Application versions**, choose the previous version, and deploy it again.

If the release changes the database (a new file in `db/migrations/`), do the next section **before** step 4.

## Change the Database (Schema or Migrations)

The app runs as a database role that **cannot create or change tables** on purpose. An admin applies changes:

1. Open **CloudShell** and create a **VPC environment** in `srca-vpc`, a private subnet, security group `srca-db-admin-sg` (see the AWS guide, section 9).
2. Upload the changed files (`database/schema.sql` and everything in `db/migrations/`) through S3: copy them to `s3://<photo-bucket>/setup/` from your computer with `aws s3 cp`, then copy them down in the shell with `aws s3 cp` (VPC shells have no Upload file menu). Remove the `setup/` folder afterward.
**Shortcut:** `npm run db:bundle` builds one file, `dist/srca-db-setup.sql`, with the base tables, every migration, and the website account's permissions; `infra/cloudshell-db-setup.sh` applies it from a VPC CloudShell (you paste in the address and two passwords from the console, because that shell cannot call AWS) and re-proves the account is restricted. It is safe to run again after adding a migration.
3. Connect as the admin user and apply them in order. Every file is written to be safe to run twice:
   `psql "host=DB_ENDPOINT port=5432 dbname=srca user=srcaadmin sslmode=require" -W -f FILE.sql`
4. If a new table was added, grant the app role access (the `GRANT` lines in the AWS guide, section 9).
5. Restart the app (Elastic Beanstalk, **Actions**, **Restart app server(s)**) and check `/health/ready`.

To add a **new migration**: create `db/migrations/NNN_short_name.sql` (the next number), use `IF NOT EXISTS` everywhere, test it twice against a local database, and open a pull request. Never edit an old migration after it has been applied anywhere.

## A Person Is Locked Out

- **Forgot their phone and recovery codes:** an admin uses **Maintain Users**, **Edit**, **Reset Two-Step Verification** (admin guide, section 7).
- **Every admin is locked out:** from a VPC CloudShell, as the database admin, reset one account by hand, then that person signs in with their password and sets up a new authenticator:

```sql
UPDATE users
   SET mfa_enabled = FALSE, mfa_secret_enc = NULL, mfa_last_step = 0, mfa_recovery_hashes = '[]'
 WHERE user_email = 'admin@example.org';
```

- **"Too many sign-in attempts":** the limit lasts 15 minutes. It is kept in each server's memory, so restarting the app also clears it. Do this only if you are sure it is a mistake and not an attack.
- **Forgot the password:** an admin sets a new one (**Edit**, type a new **Password**, **Save Changes**).

## Add or Remove an Admin Without the Website

Normally use the site. If you must use SQL (for example no one can sign in): create the person with the site's `ADMIN_EMAIL` and `ADMIN_PASSWORD` settings on an empty users table (only the very first account), or set `user_role = 'admin'` on an existing row. Record what you did and why; it will not appear in the audit log if done by SQL.

## Secrets and Keys

| Secret | Where | If you must change it |
|---|---|---|
| Database password for the app role | `srca/database/app-role` | Change it in Secrets Manager **and** run `ALTER ROLE srca_app_role PASSWORD '...'` in a VPC CloudShell (type it at the prompt, never paste into a file). Then restart the app. Do both within minutes of each other |
| `SESSION_SECRET` | `srca/app/settings` | Changing it signs **everyone** out. Fine, just warn people. Restart the app |
| `MFA_ENCRYPTION_KEY` | `srca/app/settings` | **Do not change it casually.** Every authenticator secret is encrypted with it. After a change nobody can sign in with a code until an admin resets their two-step verification. Only change it after a suspected leak, and plan to reset everyone |
| `ANTHROPIC_API_KEY` | `srca/app/settings` | The AI helper's key (see the next section). Replace it in Secrets Manager, then restart the app servers |
| First admin settings | `srca/app/settings` | `ADMIN_EMAIL` and `ADMIN_PASSWORD` only matter on an empty database. Remove them after the first admin exists |
| AWS account login | AWS | Turn on MFA for every AWS user. Never share the root login |

If a secret may have been exposed (it was pasted somewhere, or a laptop was lost): change it, restart, and check the audit log for sign-ins you do not recognize.

## Restore From a Backup

Backups run daily and are kept 7 days. Restoring creates a **new** database; it never overwrites the old one. This is also how the pre-launch restore test was done (2026-12-03).

1. **RDS**, **Databases**, select `srca-db`, **Actions**, **Restore to point in time**. Choose **Latest restorable time** (or a time you pick). Name it, for example, `srca-db-restore-test`. Choose **Single-AZ** with the Availability Zone set to **No preference** (a Multi-AZ choice here causes the error "Requesting a specific availability zone is not valid for Multi-AZ instances"). Keep the class `db.t4g.micro`, VPC `srca-vpc`, subnet group `srca-db-subnet-group`, **Public access: No**, and security group `srca-db-rds-sg`. Wait for **Available** (10 to 20 minutes).
2. Copy the new database's **Endpoint** (its page, **Connectivity & security**).
3. To check the data, open the private CloudShell (`srca-db-admin-shell`: VPC `srca-vpc`, a private subnet, security group `srca-db-admin-sg`) and compare row counts in both databases with `psql` as `srca_app_role` (password from Secrets Manager, `srca/database/app-role`). A copy that holds the same counts as the original is a good restore.
4. To use the restored copy for real: change `DATABASE_HOST` to its endpoint, restart the application, check `/health/ready`, and delete the database you stop using. To only test: **delete the copy** (untick "Create final snapshot" and "Retain automated backups") so it stops costing money.

## The AI Inquiry Helper

What it is: when someone sends the Get Involved form, the site asks an AI model to suggest a type, pillar, owner, priority and a draft reply. Staff see it on the inquiry and always decide (`docs/ai/ai-services.md` has the full details, including what is sent and the accuracy test).

- **Which service:** Claude Haiku 5.5 through the Anthropic API, because AWS did not give our account quota for the same model on Amazon Bedrock. The text sent has emails, links and phone numbers blanked out, and never the name or any photo. This text leaves our AWS account.
- **The key** is the `ANTHROPIC_API_KEY` field of the secret `srca/app/settings`. Today it is a team member's **personal** key. **At handoff SR&C creates its own Anthropic account and key, puts it in that field, and the old key is deleted.** Then restart the app servers. The privacy policy names Anthropic; keep it true.
- **If it is down or slow** (8 seconds), the keyword rules answer instead, the screen says "keyword rules", and the public form is never affected.
- **Turn it off:** remove the `ANTHROPIC_API_KEY` entry from the environment's secrets (Elastic Beanstalk, **Configuration**, **Software**), or empty the field and restart. Nothing else changes.
- **Cost:** a few cents a month at our volume, charged by Anthropic, not AWS.

## Demo Data on the Live Site

For a demo, fictional projects and entries can be loaded and later removed with scripts. The steps, the warning that they should not stay on a real launch, and the removal script are in `docs/DEPLOY.md`, "Demo Data on the Live Site". Remove the demo data before SR&C starts using the site for real.

## Email Is Not Arriving

1. Amazon SES, **Account dashboard**: is the account still in the **sandbox**? In the sandbox, SES only delivers to verified addresses. **Today it is:** AWS denied our production-access request (case 179627620000704, 2026-12-03), so the automatic reply to a visitor reaches only addresses verified in SES, while staff notices to the team address still work. SR&C should re-apply from its own account at handoff.
2. SES, **Identities**: is the sending domain **Verified** with DKIM green?
3. Check spam folders. In the recipient's mail program, "Show original" should say `SPF: PASS`, `DKIM: PASS`, `DMARC: PASS`.
4. Check the app logs for errors from the sender. `EMAIL_TRANSPORT` must be `ses` and `EMAIL_FROM` must be an address on the verified domain.
5. The server's AWS role must be allowed to send (`ses:SendEmail`).

## Smaller Problems

| Symptom | Likely cause and fix |
|---|---|
| The dashboard says the exchange rate is **Unavailable** | The outside rate service did not answer. Harmless; it retries by itself. It is cached at least an hour and only blocked for 20 minutes after a rate-limit reply |
| `/health/ready` is 503, `/health/live` is fine | The app cannot reach the database: is it running, is the security group rule from `srca-app-sg` intact, did the password secret change without the database password changing? |
| The site is slow the first time after a quiet period | Only with Aurora Serverless set to pause at zero. The recommended RDS instance does not pause |
| Photos are not uploading | The server role needs permission on the `photos/` part of the bucket, and the environment needs `PHOTO_BUCKET` and `AWS_REGION` |
| A teammate's local copy will not start | See the table at the end of `docs/LOCAL-DEV.md` |
| Accessibility check fails in CI | Run `npm run test:a11y` locally; the message names the rule and the element |

## Costs and Shutting Down

The environment costs real money every hour it runs (about $64 to $80 a month; see `docs/is404/cost-and-region.md`). Watch the budget email. To stop the costs: terminate the Beanstalk environment, delete the databases (take a final snapshot if you want one), empty and delete the photo bucket, delete the secrets and the unused load balancer. The network itself costs nothing, but when you are completely done you can remove it with `.\infra\deploy-network.ps1 -Delete` (after the database and servers are gone). SR&C owns the accounts: agree with the team before deleting anything the client will keep.

## Before You Hand Over, Rehearse

A staff member with **no developer's help** should: sign in with two-step verification, add a person, reset a person's two-step verification, approve a field entry, and export the CRM. (Editing public page text from the admin site was removed; public words change in `src/lib/content.js` through a pull request and a deploy.) A non-technical stand-in did this on 2026-12-03 in about 10 minutes. Watch where they hesitate and fix that text in the admin guide.
