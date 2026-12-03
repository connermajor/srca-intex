# AWS Setup Guide: SR&C on Elastic Beanstalk

A click-by-click build of the IS 404 environment for this project. It repeats the shape you already built in Labs 5, 6 and 7 (VPC, Beanstalk behind a load balancer, PostgreSQL, Secrets Manager, custom DNS, HTTPS) with three differences:

1. **A new VPC with a different address range.** The brief says our VPC must not overlap the labs' `10.10.0.0/16` (nothing from `10.10.0.0` through `10.10.255.255`). We use `10.20.0.0/16`.
2. **A least-privilege database role.** The app can read and write rows but cannot create or drop tables. An admin applies the schema once. (Why this matters is in the section "Database Access Model".)
3. **Photos and email.** Photos go to an S3 bucket, and email is sent from SR&C's domain with SPF, DKIM and DMARC.

**Who does what:** a human on the team runs every AWS step. Nobody pastes passwords, secret values, access keys or MFA codes into chat, screenshots, a PDF, the repo or an AI tool. Resource names, IDs and ARNs are not secrets.

**Honest caveat:** the console changes its labels now and then. Where a label here does not match what you see, follow the intent (and the lab you did earlier). Prices in the cost section are approximate list prices; confirm them in the AWS Pricing Calculator before you put numbers in the handoff.

Use **one Region for everything**. This guide assumes `us-west-2` (Oregon), the same as your labs.

---

## The Fast Path: Run These Scripts in Order

Everything below can be done by clicking in the console (the numbered sections after this one), but each step has a PowerShell script that does the same thing, shows you **which AWS account and Region** it will use, asks before changing anything, and **never prints a secret**. Run each with `-CheckOnly` first to see what it would do. Every script is safe to run twice, and the ones that create things also have a way to remove them.

| # | Run this (from the repository folder) | What it makes | Cost | Takes |
|---|---|---|---|---|
| 00 | `.\infra\aws-00-find-resources.ps1` | **For a teammate's computer:** finds the names of what already exists in AWS (read-only) and saves them locally, so that person can run the deploy script without having built anything. See `docs/DEPLOY.md` | none | 1 min |
| 0a | `.\infra\aws-05-budget.ps1` | **A spending alarm, run before anything that costs money.** One AWS budget (default $100 a month, counted BEFORE free credits) that emails you at $25, $50, $75 and $90 of actual spend. Free. It is a warning, not a brake: AWS updates figures about once a day | none | 1 min |
| 0 | `.\infra\deploy-network.ps1` | The network (VPC, subnets, security groups) from the CloudFormation template. **Screenshot the stack's Events tab for the extra credit** | none | 2 min |
| 1 | `.\infra\aws-10-iam.ps1` | The permission roles for the web servers and Beanstalk | none | 1 min |
| 2 | `.\infra\aws-20-bucket-and-secrets.ps1` | The private photo bucket, and the secrets. **You type the first admin's email and a password (hidden)**; every other secret is generated and never shown | about $1/month | 1 min |
| 3 | `.\infra\aws-30-database.ps1` | The PostgreSQL database (private, encrypted, daily backups) | **about $14 to $18/month starts here** | about 10 min |
| 4 | see below | The tables and the website's restricted database account | none | 5 min |
| 5 | `npm run bundle`, then `.\infra\aws-40-beanstalk.ps1` | The web servers (two, in two zones) and the load balancer, with the database login and the site's keys fetched from Secrets Manager. HTTP only until DNS and HTTPS are set up | **about $35 to $45/month starts here** | about 10 min |

**On a Mac,** install PowerShell 7 and the AWS CLI into your home folder (no admin rights needed), and write each command as `pwsh ./infra/aws-10-iam.ps1` (forward slashes, `pwsh` in front). On Windows, `.\infra\aws-10-iam.ps1` as written. Sign the AWS CLI in with `aws configure` (an IAM user's access key; delete that key when the project ends) or `aws configure sso`.

**Step 4, the tables.** The database is private, so this runs from a shell inside the network. A shell inside the network has **no internet access and cannot call AWS**, so you copy three values from the console in your browser (the same way you did in Lab 5):
1. On your computer: `npm run db:bundle`. This makes one file, `dist/srca-db-setup.sql` (tables, migrations, and the website's account, with no password in it).
2. In the AWS console open **CloudShell**, then create a **VPC environment**: name `srca-db-admin-shell`, VPC `srca-vpc`, subnet `srca-subnet-private1`, security group `srca-db-admin-sg`. VPC shells have **no Upload or Download file** menu, so deliver the two files through S3 (the network already has a private S3 route): on your computer run `aws s3 cp dist/srca-db-setup.sql s3://srca-photos-<account>-<region>/setup/` and the same for `infra/cloudshell-db-setup.sh`; then in the shell run `aws s3 cp s3://srca-photos-<account>-<region>/setup/srca-db-setup.sql .` and the same for the script. Delete the `setup/` folder from the bucket afterward (`aws s3 rm s3://srca-photos-<account>-<region>/setup/ --recursive`).
3. In that shell: `bash cloudshell-db-setup.sh`. It asks for three things, which you copy from the console in another browser tab (the passwords are hidden as you paste): the database **Endpoint** (RDS, Databases, `srca-db`, Connectivity & security), the **admin password** (Secrets Manager, the secret named like `rds!db-...`, Retrieve secret value, `password`), and the **website account's password** (Secrets Manager, `srca/database/app-role`, Retrieve secret value, `password`). Copy only the value, not the quotes.
4. It applies the setup file and then **proves the website's account is restricted** (it can read and write rows; dropping or creating a table must fail). It ends with `RESULT: PASS`. **Copy that output into the IS 404 handoff, section 6.8.**

The scripts remember what earlier ones made in `infra/aws-resources.json` (names and ARNs only; not committed). If something goes wrong, stop and tell the team. **To remove things, in reverse order:** `aws-30-database.ps1 -Delete`, then `deploy-network.ps1 -Delete`; the bucket and the secrets are removed in the console (empty the bucket first).

## 0. Decisions to Make First

| Decision | Recommendation | Why |
|---|---|---|
| AWS account | Whoever's account has a working CloudShell, or Conner's if it is fixed | CloudShell is needed once, for the final PDF |
| Database | **RDS for PostgreSQL, `db.t4g.micro`, single instance** (Aurora steps are noted) | About $14/month and no cold start. Aurora Serverless v2 at 0 ACU pauses and the first request after a pause can take many seconds, which is bad in a live demo. Both satisfy the brief |
| Domain | **Faculty said we may use the IS 404 domain site** (the `is404.net` names from Lab 6) and must not use the default AWS URL. Ask the TA two things: how we request a hostname, and **whether we can add TXT, CNAME and MX records under our name** | Custom DNS and HTTPS only need a CNAME. **Email authentication (section 12) needs us to control DNS records**; if the course domain does not allow that, a cheap domain of our own (about $13 a year) is the fallback |
| Region | **us-west-2 (Oregon)** for the whole stack, across two Availability Zones | AWS has **no Solomon Islands region**, and an Availability Zone is a data center group inside one region, not a country. The teacher's point was that the site must work well for both the Solomon Islands and the US, which our offline field app and small pages address. See `docs/is401/faculty-notes-2026-11-30.md` |
| Names | Prefix everything with `srca` | Easy to find and delete |
| Tags on everything | `Course=IS404`, `Application=SRCA` | Cost tracking |

## 1. Before You Start (15 Minutes)

1. Sign in as your IAM admin user (not root) and set the Region to **US West (Oregon) us-west-2**.
2. **Budget:** Billing and Cost Management, then Budgets. Check `aws-course-cost-budget` exists. For a team project create one more, `srca-intex-budget`, **monthly cost budget**, **$75**, emailing a monitored address. It only alerts; it does not stop spending. Everyone on the team is collectively responsible for the costs.
3. **CloudShell check:** click the `>_` icon in the top bar. It opens (confirmed 2026-11-30). If it ever says "account verification in progress" again, see "If CloudShell Stops Working" at the end.
4. Leave your old lab resources alone (the `cougarcalc-vpc`, roles, saved configurations). Do not reuse the lab VPC. If the lab Aurora cluster is still running, stop it to save money once the INTEX environment works.

## 2. Create the VPC (Preferred: From the CloudFormation Template)

**Preferred, and worth one extra credit point:** build sections 2 and 3 in one step from `infra/srca-network.yaml`. It creates exactly what those two sections describe, and building the real network from it proves the template works.

### Fastest: One PowerShell Command

Instead of the console steps below, you can run a script that does the same thing and tells you what it is doing. It shows you **which AWS account and Region** it is about to use and asks before changing anything. It never reads or prints your keys, and it only touches the one stack named `srca-network`.

1. Open PowerShell (Windows PowerShell 5.1 or PowerShell 7). In the repository folder, first look without changing anything:

   ```powershell
   .\infra\deploy-network.ps1 -CheckOnly
   ```

   On a Mac or Linux with PowerShell installed, use `pwsh ./infra/deploy-network.ps1 -CheckOnly`. If Windows says scripts are blocked, run `Set-ExecutionPolicy -Scope Process Bypass` in that window first (it lasts only for that window).
2. It checks that the AWS command line tool is installed (version 2) and that you are signed in. If you are not, sign in the way your account is set up (for example `aws configure sso` then `aws sso login`), or add `-AwsProfile NAME`. **Read the Account line it prints: it must be the account the team agreed on.**
3. Deploy:

   ```powershell
   .\infra\deploy-network.ps1
   ```

   Type `y` when it shows the account and Region. It waits 1 to 3 minutes, then prints the new VPC, subnet, and security-group IDs (also saved to `infra/network-outputs.json`, which is not committed).
4. **Screenshot for the extra credit:** it prints the console link. Open CloudFormation, click `srca-network`, choose the **Events** tab, and capture it showing `CREATE_COMPLETE`. Save it as `docs/is404/evidence/cloudformation-stack.png`.
5. If it fails, it prints the reasons AWS recorded. Fix the cause and run it again; it offers to clean up the failed attempt (you type the stack name to confirm).
6. **Cleaning up later:** `.\infra\deploy-network.ps1 -Delete` removes the stack after you type its name. AWS will refuse while a database, servers, or a load balancer still use the network, so delete those first.

The script is tested against a stand-in for AWS (`tests/deploy-network.test.js`), which covers the paths above, but **it has not yet run against a real account**. If anything looks wrong, stop and tell the team before continuing.

### Or Use the Console

1. Console search bar, type **CloudFormation**, open it, and check the Region says **us-west-2**.
2. **Create stack**, **With new resources (standard)**. **Choose an existing template**, **Upload a template file**, choose `infra/srca-network.yaml` from the repo. **Next**.
3. Stack name: **srca-network**. Leave every parameter at its default (the VPC is `10.20.0.0/16`). **Next**, **Next**, tick nothing special (the template creates no IAM resources), **Submit**.
4. Wait for **CREATE_COMPLETE** (a minute or two). Open the **Events** tab and **screenshot it** (evidence for the extra credit), then open the **Outputs** tab and copy the VPC ID, subnet IDs, and security group IDs into your notes.
5. If it ends in **ROLLBACK_COMPLETE**, open **Events**, read the first red `CREATE_FAILED` line, fix that, delete the failed stack, and try again.
6. **Skip the rest of section 2 and all of section 3**, which are the same thing done by hand. Keep them as the fallback.

### Manual Steps (Fallback)


1. Console search bar, type **VPC**, open it. Click **Create VPC**.
2. Choose **VPC and more**.
3. Set exactly:
   - Name tag auto-generation: **srca**
   - IPv4 CIDR block: **10.20.0.0/16**
   - IPv6: **No IPv6 CIDR block**. Tenancy: **Default**
   - Number of Availability Zones: **2** (pick two)
   - Number of public subnets: **2**. Number of private subnets: **2**
   - NAT gateways: **None** (a NAT gateway costs about $32 a month; our instances use a public IP instead, as in the labs)
   - VPC endpoints: **S3 Gateway**
   - Enable DNS hostnames and DNS resolution: **both checked**
4. The preview should show 1 VPC, 4 subnets, route tables, 1 internet gateway, and 1 S3 endpoint. Click **Create VPC**, wait, then **View VPC**.
5. Write down: VPC ID (`vpc-...`), and the 4 subnet IDs, noting which are public and which are private.

**Why public subnets for the web servers:** with no NAT gateway, the instances need a public IPv4 address to reach the internet (to run `npm install` during deploys and to talk to AWS services). Visitors still reach the site only through the load balancer.

## 3. Create the Security Groups

VPC, then **Security groups**, then **Create security group**. For all three: **VPC = srca-vpc**, default outbound rules, and the tags above.

| Name | Description | Inbound rules |
|---|---|---|
| `srca-app-sg` | Identity of the SR&C Beanstalk instances when they reach the database | **None** |
| `srca-db-admin-sg` | Identity for administrative database access | **None** |
| `srca-db-rds-sg` | SR&C database | Rule 1: Type **PostgreSQL**, port 5432, Source **srca-app-sg**. Rule 2: Type **PostgreSQL**, port 5432, Source **srca-db-admin-sg**. **No 0.0.0.0/0.** |

Write down the three security group IDs.

**Why it works this way:** the database accepts connections only from machines wearing the `srca-app-sg` or `srca-db-admin-sg` label. The web servers carry the app label and need no inbound rules of their own, since they start the connection and security groups are stateful.

## 4. Create the IAM Role for the Servers

1. **IAM**, **Roles**, **Create role**. Trusted entity: **AWS service**, use case **EC2**. Next.
2. Attach exactly these two managed policies: **AWSElasticBeanstalkWebTier** and **AmazonSSMManagedInstanceCore**. (SSM lets you open a browser shell on the instance with no SSH.)
3. Name it **srca-eb-ec2-role**. Create it.
4. Later, after the bucket and secrets exist (sections 5 and 7), open this role and add one **inline policy** that allows only what the app needs. Template (replace the placeholders with your real ARNs):

```json
{
  "Version": "2012-10-17",
  "Statement": [
    { "Sid": "ReadSrcaSecrets", "Effect": "Allow", "Action": "secretsmanager:GetSecretValue",
      "Resource": ["SECRET_ARN_DB_APP_ROLE", "SECRET_ARN_APP_SETTINGS"] },
    { "Sid": "SendSrcaEmail", "Effect": "Allow", "Action": ["ses:SendEmail", "ses:SendRawEmail"], "Resource": "SES_IDENTITY_ARN" },
    { "Sid": "SrcaPhotos", "Effect": "Allow", "Action": ["s3:PutObject", "s3:GetObject", "s3:DeleteObject"],
      "Resource": "arn:aws:s3:::YOUR_PHOTO_BUCKET/photos/*" }
  ]
}
```

No `*` for resources. For IAM secret ARNs, leave off any `:username` or `:password` suffix.

5. The service role `aws-elasticbeanstalk-service-role` already exists from the labs. If it does not, Beanstalk offers to create it in the next section.

## 5. Create the Photo Bucket (S3)

1. **S3**, **Create bucket**. Name: `srca-photos-` plus a few random characters (names are global). Region us-west-2.
2. **Block all public access: leave ALL four boxes checked.** The photos include people, some of them children. They are never served from the bucket directly; the app checks consent and approval first.
3. Default encryption: **SSE-S3** (the default). Create bucket.
4. Add the inline policy from section 4 now that you know the bucket name.

## 6. Create the Database (RDS for PostgreSQL)

1. **RDS**, **Subnet groups**, **Create DB subnet group**: name `srca-db-subnet-group`, VPC `srca-vpc`, the same two AZs, and select **only the two private subnets**.
2. **RDS**, **Databases**, **Create database**, **Full configuration** (not Easy create).
3. Settings:
   - Engine: **PostgreSQL**, newest 16 or 17 minor version. Template: **Dev/test**
   - Availability: **Single-AZ DB instance**
   - DB instance identifier: `srca-db`
   - Master username: `srcaadmin`. Credentials management: **Managed in AWS Secrets Manager**
   - Instance class: **Burstable, db.t4g.micro**. Storage: **gp3, 20 GiB**, storage autoscaling off
   - Connectivity: **Don't connect to an EC2 compute resource**. VPC `srca-vpc`. Subnet group `srca-db-subnet-group`. **Public access: No**. Existing security group: **only `srca-db-rds-sg`** (remove default)
   - Database authentication: Password
   - Additional configuration: Initial database name **srca**. **Automated backups on, retention 7 days**. Encryption enabled. Deletion protection off (so teardown works)
   - Monitoring: leave defaults
4. Create. Wait for **Available**. Open the database, **Connectivity & security**, and write down the **Endpoint**. That hostname is `DATABASE_HOST`.

*If you prefer Aurora (as in Lab 5):* use the Aurora PostgreSQL settings from your Lab 5 guide with names `srca-aurora` and `srca`, but set **minimum ACUs to 0.5, not 0** before the demo so it never pauses, and use the **cluster writer endpoint**. Expect about $45 a month while it runs.

## 7. Create the Secrets

**Secrets Manager** is where passwords live. RDS already made one for the master user (`rds!db-...`); nobody types that password anywhere except at a database prompt.

1. **Store a new secret**, type **Credentials for Amazon RDS database**. Username `srca_app_role`. Password: **Generate** a strong random one in your password manager, or use the console's generator. Choose the `srca-db` database. Name: `srca/database/app-role`. No rotation. Create, then copy the secret **ARN**.
2. **Store a new secret**, type **Other type of secret**, add key/value pairs (**one secret, several keys**):
   - `SESSION_SECRET` = a long random string (for example 64 characters from a password manager)
   - `ADMIN_EMAIL` = the first staff login email
   - `ADMIN_PASSWORD` = a strong first password (change it after the first sign-in; remove this key afterwards)
   - `MFA_ENCRYPTION_KEY` = a different long random string. It encrypts each person's authenticator secret in the database. **Never change it later**, or everyone must set up their authenticator again
   Name: `srca/app/settings`. Copy the ARN.
3. Add both ARNs to the inline policy on `srca-eb-ec2-role` (section 4).

## 8. Database Access Model (Read This Once)

The app logs in as **`srca_app_role`**, which can only **SELECT, INSERT, UPDATE, DELETE**. It cannot create or drop tables. That limits the damage if the app is ever compromised, and "least privilege" is an explicit expectation in the brief.

Two facts from our own tests (`tests/site.test.js`):
- **The schema must not use row-level security** (we removed it). A non-owner role with row-level security and no policies is locked out of every table.
- **The app cannot run the schema at startup as `srca_app_role`.** So on AWS we set the environment property **`DATABASE_INIT=off`**. The app then skips creating tables but still creates the first admin user.

The admin applies the schema once (section 9), and again whenever the schema file changes.

## 9. Apply the Schema and Create the App Role

The database is private, so you reach it from a shell inside the VPC. **CloudShell now works on our account, so use a VPC CloudShell** (what you did in Lab 5 Part 2). It already has `psql`, and it needs no instance, so you can do this before or after the Beanstalk environment exists. The Session Manager route below is the fallback.

**Preferred: VPC CloudShell**

1. Open **CloudShell** (the `>_` icon). Click the **+** (Actions menu, **Create VPC environment**). Name `srca-db-admin-shell`. VPC **srca-vpc**. Subnet: one of the **private** subnets (`srca-subnet-private1`). Security group: **srca-db-admin-sg**. Create. (A VPC CloudShell in a private subnet has no internet access, which is fine: it only talks to the database.)
2. **Get the files into the shell:** CloudShell has no internet here, so copy them in through S3 (VPC shells have no Upload file menu): from your laptop run `aws s3 cp --recursive` on `database/schema.sql` and `db/migrations/` to `s3://srca-photos-<account>-<region>/setup/`, then run the matching `aws s3 cp` in the shell to bring them down. Check with `ls`, then remove the `setup/` folder from the bucket.
3. Test the network path: `psql --version`, then `nc -vz YOUR_DB_ENDPOINT 5432` (if `nc` is missing, skip to the next step; the `psql` login proves it).
4. Get the **master** password: Secrets Manager, the `rds!db-...` secret, **Retrieve secret value**. Type it only at the `psql` prompt (`-W`), never in a command line or a screenshot.
5. Apply the schema:

```bash
psql "host=YOUR_DB_ENDPOINT port=5432 dbname=srca user=srcaadmin sslmode=require" -W -f schema.sql
```

Then continue with the migrations and the app role below, using the same connection string. In the commands below, replace the `/var/app/current/...` paths with the file names you uploaded.

**Fallback: Session Manager on a Beanstalk instance** (needs the environment from section 10 first)

1. **EC2**, **Instances**, select the Beanstalk instance, **Connect**, **Session Manager**, **Connect**.
2. Install the client once: `sudo dnf install -y postgresql16` (or `postgresql15`; any recent client works).
3. Get the repo's `database/schema.sql` onto the instance. The deployed app already contains it at `/var/app/current/database/schema.sql`.
4. Retrieve the **master** password: Secrets Manager, the `rds!db-...` secret, **Retrieve secret value**. Type it only at the `psql` prompt, never into a command line or a screenshot.
5. Connect and apply the schema (replace the endpoint):

```bash
psql "host=YOUR_DB_ENDPOINT port=5432 dbname=srca user=srcaadmin sslmode=require" -W -f /var/app/current/database/schema.sql
```

6. Apply the **migrations** (roles, two-step verification, audit log, and anything the team adds later). Every file in `db/migrations/` is safe to run twice, so run them all, in order, every time the schema changes:

```bash
for f in /var/app/current/db/migrations/*.sql; do
  psql "host=YOUR_DB_ENDPOINT port=5432 dbname=srca user=srcaadmin sslmode=require" -W -f "$f"
done
```

7. Create the app role and grant only what it needs. At the `psql` prompt (same connection method, no `-f`):

```sql
CREATE ROLE srca_app_role WITH LOGIN;
\password srca_app_role
GRANT CONNECT ON DATABASE srca TO srca_app_role;
GRANT USAGE ON SCHEMA public TO srca_app_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO srca_app_role;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO srca_app_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO srca_app_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE ON SEQUENCES TO srca_app_role;
```

At `\password` paste the same password you stored in the `srca/database/app-role` secret.

**Order matters:** run `schema.sql`, then the migrations, **then** the `GRANT` lines, so the grants cover the tables the migrations create (`audit_log`). If you add a table later, run the `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES ...` line again (the `ALTER DEFAULT PRIVILEGES` lines usually cover it, but only for tables created by the same admin role).

8. **Prove it is least privilege** (also an IS 404 evidence item): connect as `srca_app_role` and run `DELETE FROM users WHERE false;` (works) then `DROP TABLE users;` (must fail with `must be owner of table`). That failure is the success.

Keep a list of every database role and its grants for the handoff document.

**If every admin loses their phone and recovery codes** (the one case the app cannot fix itself), an admin of the database resets one account by hand, then that person signs in and sets up a new authenticator:

```sql
UPDATE users SET mfa_enabled = FALSE, mfa_secret_enc = NULL, mfa_last_step = 0, mfa_recovery_hashes = '[]' WHERE user_email = 'admin@example.org';
```

Put this in the runbook.

## 10. Create the Elastic Beanstalk Environment

1. First build the bundle on a laptop in the repo: `npm ci`, `npm test`, `npm run bundle`. It creates `dist/srca-intex-<version>.zip`. Do not zip by hand.
2. **Elastic Beanstalk**, **Create environment**:
   - Environment tier: **Web server environment**
   - Application name: `srca`. Environment name: `srca-env`
   - Platform: **Node.js 22 running on 64bit Amazon Linux 2023** (recommended version)
   - Application code: **Upload your code**, choose the zip, version label like `v0-1-0`
   - Presets: **Custom configuration**
3. **Service access:** Service role `aws-elasticbeanstalk-service-role`. EC2 instance profile `srca-eb-ec2-role`. No EC2 key pair.
4. **Networking:** VPC `srca-vpc`. Public IP address: **Activated**. Instance subnets: the **two public** subnets. Instance security group: **`srca-app-sg`** (not default).
5. **Instance traffic and scaling:**
   - Environment type: **Load balanced**
   - Instances: **Min 1, Max 2** (the brief only requires that the environment can use more than one Availability Zone as it scales; both public subnets are in different AZs)
   - Instance types: **t3.micro**. IMDSv1: **Disabled**
6. **Load balancer:** Application Load Balancer, Public, the same two public subnets. Listener HTTP port 80. Process `default`: port 80, protocol HTTP, health check path **`/health/live`**.
7. **Updates, monitoring, and logging:** Enhanced health. Stream instance logs to CloudWatch, 7 days, delete on termination. Rolling deployments, 30%. Managed updates: patch only.
8. **Environment properties** (everything the app needs, nothing pasted as plain text that is secret):

| Name | Type | Value |
|---|---|---|
| `NODE_ENV` | Plain text | `production` |
| `DATABASE_HOST` | Plain text | the RDS endpoint |
| `DATABASE_PORT` | Plain text | `5432` |
| `DATABASE_NAME` | Plain text | `srca` |
| `DATABASE_TLS_MODE` | Plain text | `verify-full` |
| `DATABASE_CA_PATH` | Plain text | `database/certs/global-bundle.pem` |
| `DATABASE_INIT` | Plain text | `off` |
| `DATABASE_USER` | **Secrets Manager** | `srca/database/app-role` ARN with `:username` |
| `DATABASE_PASSWORD` | **Secrets Manager** | the same ARN with `:password` |
| `SESSION_SECRET` | **Secrets Manager** | the `srca/app/settings` ARN with `:SESSION_SECRET` |
| `ADMIN_EMAIL` | **Secrets Manager** | the `srca/app/settings` ARN with `:ADMIN_EMAIL` |
| `ADMIN_PASSWORD` | **Secrets Manager** | the `srca/app/settings` ARN with `:ADMIN_PASSWORD` |
| `MFA_ENCRYPTION_KEY` | **Secrets Manager** | the `srca/app/settings` ARN with `:MFA_ENCRYPTION_KEY` |
| `EMAIL_TRANSPORT` | Plain text | `ses` |
| `EMAIL_FROM` | Plain text | an address on the domain you verified in SES, for example `Solomon Rise & Care <no-reply@your-domain>` |
| `EMAIL_REPLY_TO` | Plain text | a monitored inbox, so visitors' replies reach a person |
| `PHOTO_BUCKET` | Plain text | the bucket name |
| `AWS_REGION` | Plain text | `us-west-2` |

9. Review, then **Create environment**. Wait for Health **Ok**.

**Deploy order, to avoid a confusing first run:** with `DATABASE_INIT=off` and no tables yet, the app starts but `/health/ready` returns 503 (like Lab 5 Part 1) until section 9 is done. That is expected. After the schema and role exist, restart: Environment, **Actions**, **Restart app server(s)**. Then `/health/ready` should return 200.

**Check:**

```bash
curl -i http://YOUR_ENV_DOMAIN/health/live     # 200 {"status":"live"}
curl -i http://YOUR_ENV_DOMAIN/health/ready    # 200 {"status":"ready"} once the schema is applied
```

## 11. Custom DNS and HTTPS

> **Done 2026-12-02.** The site is **https://www.solomonrise-care.org** (domain registered at Squarespace, DNS kept at Squarespace).
> - ACM certificate in us-west-2 for `solomonrise-care.org` and `www.solomonrise-care.org`, DNS-validated. Its two `_…acm-validations.aws` CNAME records in Squarespace must stay, or the certificate cannot renew.
> - Squarespace DNS: the "Squarespace Defaults" preset was deleted; `www` is a CNAME to `srca-intex-prod.eba-mfzudhj4.us-west-2.elasticbeanstalk.com`. Squarespace cannot point the bare domain at a load balancer, so a Squarespace **domain forwarding** rule sends `solomonrise-care.org` to `https://www.solomonrise-care.org` (301, keeps the path).
> - Beanstalk: 443 HTTPS listener with that certificate. Load balancer: port 80 redirects to HTTPS (301).
> - Both load balancer settings are also in `.ebextensions/https.config` (bundled by `npm run bundle`), so later Beanstalk changes keep them.

1. **Get the hostname.** Either the course gives you one (ask the TA how the CNAME is created, as in Lab 6) or you own a domain. For a domain bought in Route 53, a hosted zone is created automatically.
2. **Request a certificate:** **Certificate Manager (ACM)** in **us-west-2** (the same Region as the load balancer), **Request**, **Request a public certificate**, your hostname, **DNS validation**. Open the request, and either click **Create records in Route 53** or add the shown CNAME record where your DNS lives. Wait for **Issued**.
3. **Add the HTTPS listener in Beanstalk:** your environment, **Configuration**, **Instance traffic and scaling**/**Load balancer**, **Add listener**: port **443**, protocol **HTTPS**, SSL certificate = your ACM cert, SSL policy a recent TLS 1.2+ policy, default process `default`. Apply.
4. **Redirect HTTP to HTTPS:** EC2, **Load Balancers**, select the environment's ALB, **Listeners and rules**, listener `HTTP:80`, edit the default action to **Redirect to URL**, protocol HTTPS, port 443, status **301**. If your Lab 6 guide did this differently, follow that. **Check it after every deploy:** a manual ALB edit can be reset when Beanstalk updates the environment.
5. **Point the name at the load balancer:** a **CNAME** (or, in Route 53, an **A record with Alias**) from your hostname to the environment's load balancer domain.
6. **Prove it** (evidence for the PDF):

```bash
curl -i https://YOUR_HOSTNAME/health/live       # HTTP/2 200, no -k flag
curl -i http://YOUR_HOSTNAME/health/live        # 301 with a Location: https://... header
```

## 12. Email From SR&C's Domain (SPF, DKIM, DMARC)

**Option we can use: Conner's own `connermajor.com`,** as was done for the VenueNest project. Use a **subdomain** such as `srca.connermajor.com` as the SES identity, so none of the DKIM, SPF and DMARC records touch the main domain's own mail. Honest limitation: the brief says **SR&C owns all accounts and domains**, so this is for the demo and the handoff must say: "email currently sends from a domain owned by the student team; to take over, SR&C verifies its own domain in SES and changes `EMAIL_FROM`." Needs a domain whose DNS records **we** can edit. If the IS 404 domain site only lets us create a CNAME for the web address, we cannot add the DKIM, SPF and DMARC records and need a domain of our own for this section.

1. **Amazon SES**, **Identities**, **Create identity**, **Domain**. Check **Easy DKIM** (RSA 2048). Create. SES shows three CNAME records; add all three to DNS (Route 53 has a one-click option). Wait for **Verified**.
2. **Custom MAIL FROM domain** (so SPF lines up with your domain): in the identity, set a MAIL FROM subdomain such as `mail.yourdomain`, and add the MX and TXT records SES shows.
3. **SPF:** the TXT record on the MAIL FROM subdomain from step 2 (`v=spf1 include:amazonses.com ~all`).
4. **DMARC:** add a TXT record at `_dmarc.yourdomain` with `v=DMARC1; p=none; rua=mailto:an-address-we-read@yourdomain`. Start with `p=none`; tighten later.
5. **Sandbox:** new SES accounts can only send to addresses you have verified. **Request production access now** (SES, **Account dashboard**, **Request production access**) because approval can take about a day. For the demo, verify the team's emails as recipients so it works either way.
6. Prove it: send a test message to a Gmail address, open **Show original**, and look for `SPF: PASS`, `DKIM: PASS`, `DMARC: PASS`. Screenshot that for the handoff.
7. The instance role needs permission to send. The inline policy in section 4 already has a `SendSrcaEmail` statement: replace `SES_IDENTITY_ARN` with your verified identity's ARN (SES, Identities, your domain, the ARN is shown on its page). The app's code and settings are described in `docs/inquiry-and-email.md`.

## 13. Backups and the Restore Test (Required Before Launch)

RDS already takes automated daily backups (7 days). The brief wants **one restore tested**:

1. **RDS**, **Databases**, select `srca-db`, **Actions**, **Restore to point in time**. Choose **Latest restorable time**. Identifier `srca-db-restore-test`. Same VPC, subnet group, **Public access: No**, security group `srca-db-rds-sg`. Restore.
2. When Available, copy its **Endpoint**, open the private CloudShell (`srca-db-admin-shell`) and run `psql` as `srca_app_role` against both the original and the copy, counting rows in a few tables (users, contacts, inquiries, field entries, audit log). The counts must match. Screenshot the output with the date (`date -u`). Choose **Single-AZ** and Availability Zone **No preference** on the restore form: choosing Multi-AZ gives an error.
3. **Delete `srca-db-restore-test`** (skip the final snapshot) so it stops costing money.

## 14. Monthly Cost Estimate (Approximate, for the Handoff)

*Approximate us-west-2 on-demand list prices. Confirm in the AWS Pricing Calculator and write your assumptions in the handoff.*

| Item | Assumption | Low | High |
|---|---|---|---|
| Application Load Balancer | 1 ALB, light traffic | $17 | $25 |
| EC2 instances | t3.micro, 1 to 2 running | $8 | $16 |
| Public IPv4 addresses | 2 on the ALB + 1 to 2 on instances (about $3.65 each) | $11 | $15 |
| RDS PostgreSQL | db.t4g.micro single-AZ + 20 GiB gp3 + backups | $14 | $18 |
| S3 photos | under 10 GB | $0 | $1 |
| Secrets Manager | 3 secrets ($0.40 each) | $1 | $2 |
| CloudWatch logs and metrics | 7-day retention | $1 | $4 |
| Route 53 + domain | 1 zone ($0.50) + domain (about $13 a year) | $2 | $2 |
| SES email | a few hundred messages | $0 | $1 |
| AI service (triage and drafts) | depends on the choice; list separately | $0 | $5 |
| **Total** | | **about $54** | **about $89** |

**What it really costs for this project:** the table is a full month. We only need the environment from about Wednesday until grading ends on Friday, roughly a week, so the real spend is closer to **$10 to $20**. Build it when the code is ready to deploy, and tear it down when grading is over (see Teardown). The budget alert from section 1 is the safety net.

Biggest levers: Aurora instead of RDS adds about $30; a NAT gateway adds about $32; two always-on instances add about $8.

## 15. IS 404 Deliverable Checklist

- [ ] URL of the page on the custom hostname
- [ ] Full text of the Beanstalk **saved configuration** (save it, then read it from the S3 bucket `elasticbeanstalk-<region>-<account-id>` under `resources/templates/srca/`, as you did in Lab 6; review it first: no passwords or keys)
- [ ] The CloudShell output of the two commands in the brief (`describe-subnets`, `describe-vpcs`), after replacing `VPC_ID` with the new VPC ID
- [ ] Screenshot of the **Aurora & RDS Databases** page (DB identifier, status, role, engine, Region and AZ)
- [ ] Link to a **merged pull request** from a feature branch into `main`
- [ ] Handoff documentation: 2 to 4 sentences on why SR&C can trust the solution; bulleted security, reliability, and scalability features; a labeled architecture diagram (AZs, subnets, EC2, ALB, database); the traffic path from a visitor to the database; how to check health and troubleshoot; every database role and its grants; the monthly cost range and assumptions
- [ ] Extra credit (1 point): a CloudFormation template that recreates the VPC pieces (subnets, security groups, internet gateway)

**Traffic path for the handoff:** visitor, DNS (CNAME or alias), Application Load Balancer (terminates HTTPS, redirects HTTP), healthy EC2 target in one of two Availability Zones, nginx, the Node app, then the private database (reachable only from `srca-app-sg`).

## If CloudShell Stops Working

*As of 2026-11-30 CloudShell works on the team's account, so this section is a fallback only.*

You only need it for the two `aws ec2 describe-*` commands in the final PDF. In order of preference:
1. A teammate whose AWS account has a working CloudShell runs them against our VPC, if our resources live in that account. (CloudShell belongs to the account, so a teammate in a different account cannot see our VPC.)
2. Ask the TA in `#intex` whether running the same commands from an SSM shell on the Beanstalk instance, or from the AWS CLI on a laptop, is acceptable. The instance role would need `ec2:DescribeSubnets` and `ec2:DescribeVpcs`. Keep the TA's written answer.
3. Say so plainly in the PDF, as you did in Lab 6.

## Teardown (After Grading)

Terminate the environment, delete the databases and the restore-test copy, empty and delete the photo bucket, delete the secrets (they bill monthly), and the load balancer's leftovers. SR&C owns the accounts and domain in the real handoff, so agree with the team how ownership transfers before deleting anything the client would keep.
