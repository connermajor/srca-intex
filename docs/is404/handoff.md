# IS 404 Handoff: The SR&C Website on AWS

*Team: Sharon, Heber, Conner. Client: Solomon Rise & Care Association (SR&C). INTEX Fall 2026.*

<!-- draft-only:start -->
> **Fastest way to fill the blanks:** run `bash infra/cloudshell-evidence.sh 2>&1 | tee evidence.txt` in AWS CloudShell (us-west-2). It prints the health checks, the saved configuration (checked for secrets), the subnet and VPC output, the database facts, the servers and the log and budget checks, each in a labeled section. Paste each section where this file says `[FILL ...]`. The screenshot of the Databases list page is the one item it cannot do.
>
> **How to use this file.** It is pre-written from our design. Every item in **red `[FILL ...]`** can only be completed from the real deployed environment (a URL, a pasted output, a screenshot, a check we ran). Do not guess: run the thing, paste the result. Build the PDF with `node docs/is404/build-handoff-pdf.mjs` (add `--final` for the version you submit: it refuses to build while any `[FILL` is left, or if it spots something that looks like a password or key). **Never put a password, access key, or secret value in this document.** Resource names, IDs, and ARNs are not secrets. Review the saved configuration text before you paste it.
<!-- draft-only:end -->

| | |
|---|---|
| **Website address** | https://www.solomonrise-care.org |
| **Elastic Beanstalk environment** | `srca-intex-prod`, application `srca-intex` |
| **AWS Region** | us-west-2 (Oregon), across two Availability Zones |
| **Database** | RDS for PostgreSQL, `srca-db`, class db.t4g.micro, Availability Zone us-west-2b; PostgreSQL 18.3, a single instance (no standby), private (not publicly accessible), encrypted, with 7-day automated backups |
| **Date this was written** | 2026-12-03 |

## 1. The Live Website

**URL:** https://www.solomonrise-care.org

It uses a custom hostname (not the default AWS address) and HTTPS, and plain `http://` redirects to `https://`. Quick proof, run from any computer:

```bash
curl -i https://www.solomonrise-care.org/health/live      # expect: HTTP/2 200  {"status":"live"}
curl -i http://www.solomonrise-care.org/health/live       # expect: 301 with a Location: https://... header
curl -i https://www.solomonrise-care.org/health/ready     # expect: HTTP/2 200  {"status":"ready"}
```

Results from AWS CloudShell on 2026-12-03 (09:25 UTC), outside any company network. The security headers are shown on the first response; the third is shortened to its status and body.

```text
$ curl -sS -i --max-time 20 https://www.solomonrise-care.org/health/live
HTTP/2 200
date: Thu, 03 Dec 2026 09:25:24 GMT
content-type: application/json; charset=utf-8
content-length: 17
server: nginx
content-security-policy: default-src 'self';script-src 'self';style-src 'self';font-src 'self';img-src 'self' data: blob: https://images.unsplash.com https://tile.openstreetmap.org;connect-src 'self';form-action 'self';frame-ancestors 'none';base-uri 'self';object-src 'none'
cross-origin-opener-policy: same-origin
cross-origin-resource-policy: same-origin
origin-agent-cluster: ?1
referrer-policy: no-referrer
strict-transport-security: max-age=31536000; includeSubDomains
x-content-type-options: nosniff
x-dns-prefetch-control: off
x-download-options: noopen
x-frame-options: SAMEORIGIN
x-permitted-cross-domain-policies: none
x-xss-protection: 0
etag: W/"11-oM4ub/mmEIwBlYTbXJnDIjZC0yg"

{"status":"live"}

$ curl -sS -i --max-time 20 http://www.solomonrise-care.org/health/live
HTTP/1.1 301 Moved Permanently
Server: awselb/2.0
Date: Thu, 03 Dec 2026 09:25:24 GMT
Content-Type: text/html
Content-Length: 134
Connection: keep-alive
Location: https://www.solomonrise-care.org:443/health/live
...

$ curl -sS -i --max-time 20 https://www.solomonrise-care.org/health/ready
HTTP/2 200
date: Thu, 03 Dec 2026 09:25:24 GMT
content-type: application/json; charset=utf-8
{"status":"ready"}
```

The certificate and the redirect were also checked separately from CloudShell:

![HTTPS 200, HTTP 301 and the Amazon certificate, from AWS CloudShell](evidence/https-check.png)

## 2. Elastic Beanstalk Saved Configuration (Full Text)

How it was produced: Elastic Beanstalk, application `srca-intex`, **Saved configurations**, save the running environment as `srca-final`; then read the file from the Beanstalk S3 bucket (`elasticbeanstalk-us-west-2-<account-id>`, folder `resources/templates/srca-intex/`) in CloudShell or the S3 console.

**Before pasting:** names, ARNs, subnet and security-group IDs are fine. If you see anything that looks like a password, key, or token, stop and fix the environment (secrets must be Secrets Manager references, never plain text).

```yaml
EnvironmentConfigurationMetadata:
  DateCreated: '1796336977000'
  DateModified: '1796336977000'
Platform:
  PlatformArn: arn:aws:elasticbeanstalk:us-west-2::platform/Node.js 22 running on
    64bit Amazon Linux 2023/6.12.4
OptionSettings:
  aws:elasticbeanstalk:command:
    BatchSize: '1'
    BatchSizeType: Fixed
    DeploymentPolicy: Rolling
  aws:ec2:instances:
    InstanceTypes: t3.micro
  aws:elasticbeanstalk:application:environment:
    EMAIL_TRANSPORT: ses
    AWS_REGION: us-west-2
    DATABASE_NAME: srca
    DATABASE_TLS_MODE: verify-full
    DATABASE_HOST: srca-db.c5qi0mogmz19.us-west-2.rds.amazonaws.com
    DATABASE_PORT: '5432'
    EMAIL_REPLY_TO: ctmajor@byu.edu
    EMAIL_FROM: SR&C <no-reply@solomonrise-care.org>
    INQUIRY_NOTIFY_EMAIL: ctmajor@byu.edu
    MFA_REQUIRED: true
    SITE_URL: https://www.solomonrise-care.org
    PHOTO_BUCKET: srca-photos-065340792708-us-west-2
    NODE_ENV: production
    DATABASE_INIT: 'off'
  aws:elasticbeanstalk:cloudwatch:logs:
    RetentionInDays: '7'
    StreamLogs: true
  aws:elasticbeanstalk:environment:
    ServiceRole: aws-elasticbeanstalk-service-role
    EnvironmentType: LoadBalanced
    LoadBalancerType: application
  aws:elasticbeanstalk:healthreporting:system:
    SystemType: enhanced
  aws:ec2:vpc:
    Subnets: subnet-0009a9ba62ea0936b,subnet-0a8feb035f2cd547f
    VPCId: vpc-079a0b57a40e665ff
    ELBSubnets: subnet-0009a9ba62ea0936b,subnet-0a8feb035f2cd547f
    ELBScheme: public
    AssociatePublicIpAddress: true
  aws:elbv2:listener:443:
    ListenerEnabled: true
    SSLPolicy: ELBSecurityPolicy-TLS13-1-2-Res-PQ-2025-09
    SSLCertificateArns: arn:aws:acm:us-west-2:065340792708:certificate/53687c1a-87a7-484d-8f0e-d12c41d1aa77
    DefaultProcess: default
    Protocol: HTTPS
  aws:elasticbeanstalk:application:environmentsecrets:
    ADMIN_PASSWORD: arn:aws:secretsmanager:us-west-2:065340792708:secret:srca/app/settings-yYmCZj:ADMIN_PASSWORD
    SESSION_SECRET: arn:aws:secretsmanager:us-west-2:065340792708:secret:srca/app/settings-yYmCZj:SESSION_SECRET
    ADMIN_EMAIL: arn:aws:secretsmanager:us-west-2:065340792708:secret:srca/app/settings-yYmCZj:ADMIN_EMAIL
    MFA_ENCRYPTION_KEY: arn:aws:secretsmanager:us-west-2:065340792708:secret:srca/app/settings-yYmCZj:MFA_ENCRYPTION_KEY
    ANTHROPIC_API_KEY: arn:aws:secretsmanager:us-west-2:065340792708:secret:srca/app/settings-yYmCZj:ANTHROPIC_API_KEY
    DATABASE_USER: arn:aws:secretsmanager:us-west-2:065340792708:secret:srca/database/app-role-Vg9o1X:username
    DATABASE_PASSWORD: arn:aws:secretsmanager:us-west-2:065340792708:secret:srca/database/app-role-Vg9o1X:password
  aws:autoscaling:launchconfiguration:
    SecurityGroups: sg-014bc1e815f6850ef
    DisableIMDSv1: true
    IamInstanceProfile: srca-eb-ec2-profile
  aws:elasticbeanstalk:environment:process:default:
    HealthCheckPath: /health/live
  aws:autoscaling:asg:
    MinSize: '2'
    MaxSize: '2'
EnvironmentTier:
  Type: Standard
  Name: WebServer
AWSConfigurationTemplateVersion: 1.1.0.0
Tags:
  Course: IS404
  Application: SRCA
```

Saved as `srca-final` on 2026-12-03 at 22:29 UTC, from the running environment after the final deploy (application version `1.0.0-20261203-151641`). Every secret is a Secrets Manager reference (an ARN), never a value, including `ANTHROPIC_API_KEY`, which points at a field of the same secret as the site's other keys. Email is on (`EMAIL_TRANSPORT: ses`, sent from our own domain); the AI inquiry helper's key is passed to the servers by reference.

## 3. CloudShell Output

Run in AWS CloudShell, in the Region of our environment. The VPC ID below is the one in our CloudFormation stack's **Outputs**. Paste the **complete** output of each.

```bash
VPC_ID="vpc-079a0b57a40e665ff"

aws ec2 describe-subnets   --filters "Name=vpc-id,Values=$VPC_ID"   --query "Subnets[*].{Name:Tags[?Key=='Name']|[0].Value,SubnetId:SubnetId,AZ:AvailabilityZone,CIDR:CidrBlock,State:State}"   --output table

aws ec2 describe-vpcs \
  --vpc-ids "$VPC_ID" \
  --query 'Vpcs[0].{VpcId:VpcId,IsDefault:IsDefault,PrimaryIPv4:CidrBlock,AssociatedIPv4CIDRs:CidrBlockAssociationSet[?CidrBlockState.State==`associated`].CidrBlock}' \
  --output json
```

Output, 2026-12-03:

```text
--------------------------------------------------------------------------------------------------
|                                         DescribeSubnets                                        |
+------------+----------------+-----------------------+------------+-----------------------------+
|     AZ     |     CIDR       |         Name          |   State    |          SubnetId           |
+------------+----------------+-----------------------+------------+-----------------------------+
|  us-west-2b|  10.20.1.0/24  |  srca-subnet-public2  |  available |  subnet-0a8feb035f2cd547f   |
|  us-west-2a|  10.20.0.0/24  |  srca-subnet-public1  |  available |  subnet-0009a9ba62ea0936b   |
|  us-west-2b|  10.20.11.0/24 |  srca-subnet-private2 |  available |  subnet-0b8a06f323651833e   |
|  us-west-2a|  10.20.10.0/24 |  srca-subnet-private1 |  available |  subnet-00fcc2b36dc973fc1   |
+------------+----------------+-----------------------+------------+-----------------------------+

{
    "VpcId": "vpc-079a0b57a40e665ff",
    "IsDefault": false,
    "PrimaryIPv4": "10.20.0.0/16",
    "AssociatedIPv4CIDRs": [
        "10.20.0.0/16"
    ]
}
```

Four subnets (two public, two private) in two Availability Zones, and a VPC with the range 10.20.0.0/16, which does not overlap the labs' 10.10.0.0/16.

## 4. Database Console Screenshot

The Amazon RDS **Databases** page, showing the table with the columns **DB identifier, Status, Role, Engine, and Region & AZ**.

![The RDS Databases page](evidence/rds-databases.png)

The list above was taken on 2026-12-03 after the restore test copy was deleted. It also shows two older rows (`cougarcalc-aurora`) left over from the IS 404 labs. Those two rows are being stopped.

## 5. A Merged Pull Request From a Feature Branch Into `main`

Every change to `main` went through a reviewed pull request from a feature branch. Examples:

- Staff login with roles and two-step verification: https://github.com/connermajor/srca-intex/pull/4 (branch `feat/admin-roles-mfa`, merged into `main`)
- Brand and public pages: https://github.com/connermajor/srca-intex/pull/6 (branch `feat/brand-public-pages`, merged into `main`)
- The full list: https://github.com/connermajor/srca-intex/pulls?q=is%3Apr+is%3Amerged

## 6. Handoff Documentation

### 6.1 Why SR&C Can Trust This Solution

The site runs on AWS behind a load balancer that is ready to use two data-center zones, with a private database that only our application can reach and that is backed up every day (with a restore we tested before launch). Every sign-in and change by staff is recorded, staff accounts need a code from their phone as well as a password, and the people shown in photos are protected by consent rules built into the software. It was built with automated tests on every change, and it comes with a staff guide and a technical runbook so SR&C's own people can run it.

### 6.2 Security Features

- **Encrypted in transit:** HTTPS with a certificate from AWS Certificate Manager; `http://` redirects to `https://`; the app connects to the database over TLS and verifies the server's certificate.
- **Private database:** it sits in private subnets with **no public address and no route to the internet**.
- **Tight firewalls (security groups):** the database accepts connections on port 5432 **only** from the application's security group and an administrator's security group, never from `0.0.0.0/0`.
- **Least-privilege database access:** the application connects as `srca_app_role`, which can read and write rows but cannot create, change, or drop tables (details in 6.8).
- **No secrets in code:** passwords and keys live in AWS Secrets Manager and reach the app as environment properties; nothing secret is in the repository (checked by a scan of the code and its full history).
- **Encrypted at rest:** the database and the photo storage are encrypted. The photo bucket **blocks all public access**; photos are only reachable through the app, which checks consent and approval.
- **Scoped server permissions:** the web servers' IAM role may read only the named secrets, write only the `photos/` part of the bucket, and send email only from a verified identity, and run Anthropic models on Amazon Bedrock (nothing else; no model management).
- **No remote login to servers:** no SSH port is open; administrators use AWS Systems Manager Session Manager (browser shell). The instance metadata service version 1 is disabled.
- **Staff access control:** password plus authenticator-app code, three roles (admin, editor, viewer) re-checked from the database on every request, an audit log of sign-ins and changes, and login rate limiting.
- **Web protections:** strict content security policy, a secret token on every form (CSRF), parameterized SQL only, escaped output, and checked uploads.
- **Documented threats:** an 18-item threat model in `docs/threat-model.md` lists what we did and what is still open.

### 6.3 Reliability Features

- **Two Availability Zones:** the load balancer and the environment's networking cover two zones (public subnets in different zones), so the environment can run web servers in both and keep serving if one zone fails.
- **Health checks:** the load balancer checks `/health/live` and only sends visitors to healthy servers; `/health/ready` also proves the database is reachable.
- **Rolling deployments with health checks:** new versions are put on one server at a time (`DeploymentPolicy` is `Rolling`, batch size 1), so the other server keeps serving while the first is replaced; a release whose health check fails is stopped, and the previous version can be redeployed.
- **Backups and a tested restore:** automated daily database backups kept 7 days; one restore was performed and compared before launch. On 2026-12-03 we restored `srca-db` to a new, separate database (`srca-db-restore-test`, from the latest restorable time) and compared five tables as the website's own database account: users 3, contacts 1, inquiries 1, field entries 2 and audit log 24 rows, identical in the original and the restored copy (checked at 08:44 UTC). We then deleted the copy. Screenshots: section 4 and the two pictures below.

  ![The same five row counts from the original and the restored database, with the date](evidence/restore-counts.png)

  ![The Databases list while the restored copy existed: both Available](evidence/restore-databases.png)
- **Offline-first field app:** staff in places with no signal keep recording on their phones, and entries sync later without loss or duplication, so a short outage or a bad connection does not lose data.
- **Monitoring:** enhanced health reporting, logs streamed to CloudWatch (kept 7 days), and a budget alert that emails when spending drifts. Checked 2026-12-03: seven CloudWatch log groups under `/aws/elasticbeanstalk/srca-intex-prod/` exist with 7-day retention, and the budget `srca-project-cap` ($100 a month, with alerts at $25, $50, $75 and $90) exists.
- **Honest limit:** the database is a **single instance** with no automatic failover. A zone failure affecting it would mean restoring from backup. Multi-AZ (a standby in the second zone) is the upgrade and costs roughly double the database line.

### 6.4 Scalability Features

- **Auto Scaling:** the environment runs exactly 2 servers today, one in each zone (minimum 2, maximum 2); raising the maximum is one setting. The load balancer spreads visitors across them.
- **Stateless web servers:** sessions live in PostgreSQL and photos live in S3, never on a server's disk, so any server can answer any request and servers can be added or replaced freely.
- **Small pages where it matters:** the field app is about 49 KB, measured in a real browser on every code change, and most public pages are 12 to 250 KB. The home page is the exception at about 2.7 MB because of its photos. The brief's 1 MB limit applies to the in-country field app, which is far under it. The field app does most of its work on the phone.
- **Database growth path:** storage can grow, the instance can be moved to a bigger class, and Aurora Serverless is an alternative if traffic becomes unpredictable.
- **Photos:** S3 scales without any change, and photos are shrunk to about 150 KB before upload.
- **Next steps if SR&C grows:** a content delivery network for faster pages in the Pacific, a read replica, and a Multi-AZ database.

### 6.5 Architecture Diagram

![Architecture: Availability Zones, subnets, Elastic Beanstalk load balancer and servers, and the database](architecture.png)

Solid boxes run from day one. Dashed boxes are added when load grows or are an optional upgrade. Subnet ranges match the CloudFormation template `infra/srca-network.yaml`. The diagram was checked against the deployment scripts on 2026-12-03 (two t3.micro servers, one per zone, a db.t4g.micro database). The zone letters A and B are generic labels: the database is in `us-west-2b`. Checked 2026-12-03 with `infra/cloudshell-evidence.sh`: two running `t3.micro` servers, one in `us-west-2a` and one in `us-west-2b`; the database is a single `db.t4g.micro` PostgreSQL 18.3 instance in `us-west-2b`.

### 6.6 How a Request Travels: From the Public Internet to the Database

1. **A visitor opens our address.** Their browser asks DNS for our custom hostname, which points (a CNAME) to the environment's load balancer.
2. **The request enters the VPC through the internet gateway** and reaches the **Application Load Balancer**, which lives in both public subnets.
3. **The load balancer ends the secure connection** (it holds the certificate) and answers plain `http://` with a redirect to `https://`.
4. **It forwards the request to a healthy web server** (an EC2 instance in a public subnet). On the server, nginx hands the request to the Node.js application.
5. **The application checks the visitor's session and queries the database.** The database is in a private subnet and its firewall only accepts the application's security group, so this is the only path in. The application uses `srca_app_role` and a verified TLS connection.
6. **The application may also use** S3 (photos, through a private endpoint), Secrets Manager (passwords at startup), SES (email), and CloudWatch (logs). The response goes back out the same way.

### 6.7 Checking Health and Troubleshooting

**Is it up?** Open `https://YOUR-HOSTNAME/health/live` (should say `{"status":"live"}`) and `/health/ready` (should say `{"status":"ready"}`). In the Elastic Beanstalk console the environment should show health **Ok**.

| What you see | What it usually means | What to do |
|---|---|---|
| `/health/live` fails or times out | The server or load balancer is down or unhealthy | Elastic Beanstalk, **Health** and **Logs**; restart the app server; if a recent deployment caused it, redeploy the previous version |
| `/health/ready` returns 503 but `/health/live` is fine | The app cannot reach the database | Check the database is **Available** in RDS; check the security group rule from the app group to the database group; check the database password secret was not changed without changing the database role |
| Staff cannot sign in | Wrong password, expired code, or the 15-minute lockout after repeated failures | Wait 15 minutes; an admin can reset two-step verification (Admin Guide, section 7) |
| Emails not arriving | SES still in sandbox, domain not verified, or sending permission missing | Runbook, "Email Is Not Arriving" |
| Photos not saving | Server role lacks bucket permission, or the bucket name setting is wrong | Check `PHOTO_BUCKET` and the role's S3 permission |
| The costs look high | An environment or database left running | Billing, Cost Explorer; follow the teardown steps in the runbook |

More detail is in `docs/runbook.md` and `docs/admin-guide.md`. Logs are in Elastic Beanstalk, **Logs**, and CloudWatch Logs.

### 6.8 Database Roles and Grants

**`srcaadmin`** (the RDS master user)
- Created by RDS; its password is generated and kept in AWS Secrets Manager (a secret named like `rds!db-...`), never typed anywhere except at a database prompt.
- Member of `rds_superuser` (the highest privilege RDS allows).
- Used **only** by an administrator, in a VPC CloudShell, to create tables, run migrations, and set grants. The application never uses it.

**`srca_app_role`** (what the website runs as)
- `LOGIN` only; not a superuser; cannot create roles or databases.
- `CONNECT` on database `srca`
- `USAGE` on schema `public`
- `SELECT, INSERT, UPDATE, DELETE` on all tables in schema `public`, and on tables created later (default privileges set by `srcaadmin`)
- `USAGE` on all sequences in schema `public` (so it can generate ids), and on sequences created later
- **No** `CREATE`, `ALTER`, `DROP`, or `TRUNCATE`, and no ownership of any table. This is deliberate and proven below.

How to show it (run in a VPC CloudShell, paste the output):

```sql
\du                                  -- lists the roles and their attributes
\dp public.*                         -- lists each table and who may do what
-- connected as srca_app_role:
DELETE FROM users WHERE false;       -- works (a normal write permission)
DROP TABLE users;                    -- must FAIL with: must be owner of table users
```

The proof was run from a CloudShell inside our VPC by `infra/cloudshell-db-setup.sh` on 2026-12-01. It connects as `srca_app_role` and shows, in this order: the normal write works (`DELETE 0`), dropping a table fails (`ERROR: must be owner of table users`), creating a table fails (`ERROR: permission denied for schema public`), and the script prints `RESULT: PASS`.

![The website's database account can read and write rows but cannot drop or create tables](evidence/db-setup-result.png)

### 6.9 Why This Region

We host in **us-west-2 (Oregon)** across **two Availability Zones.** AWS has no region in the Solomon Islands, and two zones are two buildings inside one region, not two countries. The nearest AWS region to the Solomon Islands is Sydney, which is about 2,900 km from Honiara against about 9,800 km for Oregon, but it is about 12,900 km from the donors, board and graders in Utah (Oregon is about 1,100 km), and it costs about $11 a month more for the servers, database and storage alone. The field app is **offline-first**: it saves entries on the phone and sends small requests when a connection appears, so distance makes a sync slightly slower and never makes the app unusable, and the in-country first load is under 1 MB. We chose on design and cost, **not on measured delay** (we did not measure round trips from the Solomon Islands). We would move to Sydney if staff in the Solomon Islands did heavy interactive work in the admin site, or if most users turned out to be in Australia or the Pacific. The full comparison is in `docs/is404/cost-and-region.md`.

### 6.10 Monthly Cost Estimate

**Estimated range: about $64 to $80 per month if the environment runs all month; about $67 is the likeliest.** That is about $2.20 a day. Prices were read from the AWS Price List on 2026-12-02 and are explained in full, with what we measured and the region comparison, in `docs/is404/cost-and-region.md`.

| Item | Assumption | Low | High |
|---|---|---|---|
| Application Load Balancer | 1 load balancer ($0.0225 an hour is $16.43), light traffic | $17 | $22 |
| EC2 web servers and disks | 2 × t3.micro always on (one per zone, as the brief requires), $0.0104 an hour each, plus 2 × 8 GiB disks | $16 | $17 |
| Public IPv4 addresses | 2 on the servers and 2 on the load balancer, $0.005 an hour each ($3.65) | $15 | $15 |
| RDS PostgreSQL | db.t4g.micro single instance ($0.016 an hour is $11.68) plus 20 GiB gp3 storage ($0.115 per GiB-month is $2.30), 7-day backups | $14 | $14 |
| S3 photos | under 10 GB | $0 | $1 |
| Secrets Manager | 3 secrets at $0.40 each | $1 | $1 |
| CloudWatch logs and metrics | short retention | $1 | $4 |
| Route 53 and domain | 1 hosted zone ($0.50), domain about $13 a year | $1 | $2 |
| SES email | a few hundred messages ($0.10 per 1,000) | $0 | $1 |
| AI inquiry helper (optional) | Claude Haiku 5.5 through the Anthropic API (not an AWS service), about 1,000 input and 200 output tokens per inquiry, a few cents a month at our volume. Paid today from Heber's personal Anthropic account; SR&C creates its own key at handoff | $0 on AWS | a few cents on Anthropic |
| **Total** | | **about $64** | **about $80** |

**Measured, not only calculated:** AWS Cost Explorer showed about $1.10 of gross usage in the first part of the environment's life, dominated by the database, the load balancer, the public addresses and the servers, which matches the table.

**Assumptions:** Region us-west-2; on-demand list prices (not reserved or savings plans); about 730 hours in a month; low traffic (a small charity's site); no NAT gateway (it would add about $33 a month, and we avoided it by using public addresses and a free S3 endpoint); no Multi-AZ database (that would add about $14); no data-transfer charges worth noting at this size.

**Biggest levers:** a Multi-AZ database (about $14 more), Aurora instead of RDS (about $30 more), a NAT gateway (about $33 more), and a test environment left running (about $2.20 a day for each full copy). Shutting the web servers down while nobody uses the site stops about $48 of the monthly $67. For the project week the real spend is about $10 to $15, because the environment only runs for a few days.

**Who pays:** SR&C owns the AWS account and the domain at handoff. A budget alert (`infra/aws-05-budget.ps1`) emails at $25, $50, $75 and $90 of actual spend against a $100 monthly limit, counted before credits; it warns but does not stop spending.

### 6.11 Known Limits (Honest List)

- The database is a single instance (no automatic failover); recovery is from a backup.
- The login attempt limiter counts per server, so with two servers an attacker gets about twice the attempts.
- Entries waiting on a phone are protected by the phone's screen lock, not by extra encryption from our app.
- Editing the same record on two phones, and the screen to choose between versions, is not built yet.
- The AI inquiry helper only suggests; a person approves everything. It uses the Anthropic API when a key is set, otherwise keyword rules, and on our 30 labeled test inquiries the model got the inquiry type right 27 times, the pillar 28 times and the priority 18 times (all three correct 16 times), so a person checks priority in particular; those messages were written by our own team, so its accuracy on real visitor messages has not been measured (`docs/ai/ai-services.md`).
- Email is live from `no-reply@solomonrise-care.org` (SPF, DKIM and DMARC pass). The Amazon SES account is still in its **sandbox** because AWS **denied** our production-access request (case 179627620000704, 2026-12-03; new accounts are often denied at first, and SR&C can re-apply from its own account with a longer history), so the **automatic reply to a visitor is delivered only to addresses verified in SES**. The inquiry is always saved, the staff member is always emailed, and the failed reply is recorded in the audit log, so no message is lost, but a real launch needs production access first (SR&C requests it in its own AWS account at handoff).
- The public home page is about 2.7 MB because of its photos. Only the in-country field app has the 1 MB limit.
- The AI inquiry helper calls the Anthropic API, not Amazon Bedrock, because AWS refused Claude Haiku 5.5 on our new account and capped the daily tokens on Haiku 4.5. This sends the visitor's message (emails, links and phone numbers blanked out first, no names, no photos) outside our AWS account. The key is Heber's personal one, stored in Secrets Manager (`srca/app/settings`, field `ANTHROPIC_API_KEY`) and passed to the servers by reference. **Before real use:** SR&C creates its own key, the privacy policy names Anthropic, and Heber's key is deleted. Every deploy must include the `-AnthropicApi` switch, or the key is not passed to the site and the helper falls back to keyword rules.
- Public page text cannot be edited from the admin site. The Page Text editor (drafts, publishing and version history) was built and tested, then removed by team decision on 2026-12-03, because a wrong sentence is public the moment it is published and we wanted only the person who manages the site to change it. Public words now change in `src/lib/content.js` through a pull request and a deploy (`docs/runbook.md`). The `page_versions` table is still in the database but unused; SR&C can ask for the editor back, ideally admin-only.
- The separate Contact and Our Businesses pages were folded into Get Involved and Our Work. Two doors to one team split the inbox and confused visitors, and the businesses are part of the work. The old addresses redirect, so links keep working.
- Our own company's network filter blocks the new domain from some corporate networks (it is a new, uncategorized site). Visitors on other networks reach it normally; this was seen when testing from a company laptop.

## 7. Extra Credit: Infrastructure as Code

The foundational VPC components can be recreated in the customer's own AWS account from a CloudFormation template: `infra/srca-network.yaml` in the repository. It creates the VPC, two public and two private subnets across two Availability Zones, route tables, an internet gateway, an S3 endpoint, three security groups, and the database subnet group. (It does not create the database or the Beanstalk environment, which the brief says is not required.) The template passes `cfn-lint`, and automated tests guard its address-range rules.

![The CloudFormation stack reached CREATE_COMPLETE](evidence/cloudformation-stack.png)

## Submission Checklist

- [ ] 1. URL of the page on the custom hostname, and the three health checks pasted
- [ ] 2. Full Beanstalk saved configuration text, reviewed for secrets
- [ ] 3. CloudShell output of both commands with the real VPC ID
- [ ] 4. RDS Databases page screenshot (identifier, status, role, engine, Region and AZ)
- [ ] 5. Link to a merged pull request from a feature branch into `main`
- [ ] 6. Handoff documentation: trust paragraph, security, reliability, scalability, labeled diagram, traffic flow, health and troubleshooting, database roles and grants, monthly cost range with assumptions
- [ ] 7. Extra credit: CloudFormation template, with the stack screenshot
- [ ] Built with `--final` (no red FILL markers left) and reopened to check every page
- [ ] Every claim in sections 6.1 to 6.4 was true on the day we submitted
