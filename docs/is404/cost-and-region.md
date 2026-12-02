# Monthly Cost Estimate and Hosting Region Choice

*Prices in this document were read from AWS's own price list (the AWS Price List API) on **2026-12-02**. Spend figures were read from AWS Cost Explorer the same day. Where something is a calculation or a judgment rather than a measurement, it says so.*

## 1. The Short Version

- **Running everything all month costs about $64 to $80, most likely about $67.** That is about **$2.20 a day.**
- **The project week costs far less,** about **$10 to $15 in total,** because the environment only exists for a few days. The one-time setup (network, roles, bucket) costs nothing.
- **Region: us-west-2 (Oregon),** across two Availability Zones. The reasons are in section 4. The nearest AWS region to the Solomon Islands is Sydney, and we compared it honestly. It costs **about $11 more per month** for the items we priced, and it would make the site slower for the donors, graders and staff who use the admin site from the United States.
- **A spending alarm is in place** (`infra/aws-05-budget.ps1`): it emails at $25, $50, $75 and $90 of actual spend against a $100 monthly limit. It is a warning, not a brake.

## 2. The Monthly Estimate

Assumptions: us-west-2, on-demand list prices, 730 hours in a month, low traffic (a small non-profit's site), two web servers always on (one in each of two zones, which the brief requires), one database instance, and no NAT gateway.

| Item | How we use it | Unit price (checked 2026-12-02) | Per month |
|---|---|---|---|
| Web servers (EC2) | 2 × `t3.micro`, always on | $0.0104 per hour each | **$15.18** |
| Server disks | 2 × 8 GiB root volume | about $0.08 per GiB-month | about $1.30 |
| Load balancer | 1 Application Load Balancer | $0.0225 per hour = **$16.43**, plus usage-based capacity, small at low traffic | **$17 to $22** |
| Public IPv4 addresses | 2 on the servers, 2 on the load balancer (one per zone) | $0.005 per hour each = $3.65 | **$14.60** |
| Database (RDS PostgreSQL) | 1 × `db.t4g.micro`, single instance | $0.016 per hour | **$11.68** |
| Database storage | 20 GiB `gp3`, encrypted | $0.115 per GiB-month | **$2.30** |
| Database backups | 7 days, within the database's own size | free up to the size of the database | $0 |
| Secrets Manager | 3 secrets (website database login, site keys, the database's managed admin password) | $0.40 each | **$1.20** |
| Photo storage (S3) | well under 10 GB | about $0.023 per GB-month | $0 to $1 |
| Logs and metrics (CloudWatch) | short retention | usage-based | $1 to $4 |
| DNS (Route 53) and domain | 1 hosted zone; the team bought a domain | $0.50 per zone-month; domain about $13 a year | $1 to $2 |
| Email (SES) | a few hundred messages | $0.10 per 1,000 | $0 to $1 |
| AI services | **none in the current build** | pay per use | **$0** |
| **Total** | | | **about $64 to $80** |

**How it adds up.** The always-on core (servers, disks, load balancer, addresses, database, storage, secrets) is about **$61 to $66.** The small items add $2 to $14 depending on traffic and logging. The midpoint, about **$67,** is the number to quote.

**What the biggest lines are, and why.** The load balancer ($17+) and the four public addresses ($14.60) are about half the bill. They are the price of the brief's "multi-AZ with a load balancer" requirement. AWS has charged for public IPv4 addresses since 2024, which surprises most people.

### 2.1 What We Actually Measured

This is not only a calculation. AWS Cost Explorer showed this **gross usage** (before your free credits are applied) for the first part of the environment's life, through the afternoon of 2026-12-02:

| Service | Gross usage so far |
|---|---|
| Database (RDS) | $0.32 |
| Load balancer | $0.27 |
| Network (public addresses) | $0.22 |
| Web servers (EC2) | $0.19 |
| Secrets Manager | $0.09 |
| Everything else (storage, disks, CloudWatch, CloudFormation, CloudShell) | under $0.02 |
| **Total** | **about $1.10** |

Cost Explorer reports with a delay of up to a day, and the services were running for different lengths of time, so this cannot be turned directly into a monthly figure. What it does confirm is the **order and rough size** of the lines: the database, load balancer, addresses and servers dominate, and everything else is pennies. It matches the table above.

### 2.2 What Could Make It Higher

| Change | Effect |
|---|---|
| Database with a standby in the second zone (Multi-AZ) | about **+$14** a month (roughly doubles the database line) |
| Aurora instead of RDS PostgreSQL | about **+$30** a month (our earlier estimate; not re-priced today) |
| A NAT gateway so servers can sit in private subnets | about **+$33** a month (standard rate of $0.045 per hour; not re-priced today); we avoided it by using public addresses and a free S3 endpoint |
| A third server, or larger servers | about $12 a month per extra `t3.micro` (server, disk and public address) |
| Lots of photos or heavy traffic | storage and transfer: pennies per GB, the first 100 GB out each month is free |
| Leaving a test environment running | the main real risk: about $2.20 a day for each full copy |

### 2.3 What Could Make It Lower

| Change | Effect |
|---|---|
| Shut the web servers down when nobody is using the site | about **$48** of the $67 stops while they are off (servers and disks about $16.50, load balancer about $16.50 or more, four public addresses $14.60). Run `pwsh ./infra/aws-40-beanstalk.ps1 -Delete` and start again later |
| Stop the database when it is not needed | RDS stops for up to 7 days at a time and charges only for storage |
| One server instead of two | saves about $12 (the server, its disk and its public address), but **breaks the brief's multi-AZ requirement**, so we did not |

## 3. Who Pays, and Staying Under a Limit

- **During the project,** the account owner pays (your free AWS credits cover it). The spending alarm counts usage **before** credits are applied, so it keeps tracking real usage even while credits cover the bill.
- **At handoff,** SR&C owns the AWS account and the domain. The estimate above is what they should expect, and the teardown steps are in the runbook.
- **To stop all spending after the project:** delete the web servers (`aws-40-beanstalk.ps1 -Delete`), then the database (`aws-30-database.ps1 -Delete`, which keeps a final backup unless told not to), then the secrets and bucket if they are not wanted.

## 4. Why us-west-2 (Oregon)

### 4.1 The Options

AWS has **no region in the Solomon Islands.** The brief's "servers near the Solomon Islands and Utah" cannot be taken literally, and two Availability Zones are two buildings inside **one** region, not two countries. The honest choices are a region near the staff in the Solomon Islands, or a region near the United States users. The nearest long-established AWS region to the Solomon Islands is **Sydney (ap-southeast-2)**.

| | **us-west-2 (Oregon)** | **ap-southeast-2 (Sydney)** |
|---|---|---|
| Distance from Honiara (calculated) | about 9,800 km | about 2,900 km |
| Distance from Provo, Utah (calculated) | about 1,100 km | about 12,900 km |
| Shortest possible round trip from Honiara (the speed of light in fiber, so a floor, not a measurement) | about 100 ms | about 30 ms |
| Shortest possible round trip from Utah (same caveat) | about 11 ms | about 130 ms |
| Web server `t3.micro`, per hour | $0.0104 | $0.0132 (+27%) |
| Database `db.t4g.micro`, per hour | $0.016 | $0.025 (+56%) |
| Database storage, per GiB-month | $0.115 | $0.138 (+20%) |
| Our estimate for the priced items (servers, database, storage) | $29.2 | about $40.3 (about **+$11** a month) |
| IS 404 labs and our existing environment | **already here** | would mean rebuilding everything |

Prices for the load balancer, addresses and secrets were not compared for Sydney. They differ slightly, so Sydney's real total is somewhat above the +$11 shown.

### 4.2 Why Oregon

1. **The field app does not depend on the distance.** It is built to work with no signal at all: it saves entries on the phone, and when the phone reaches the internet it sends small requests (an entry is a few hundred bytes, a photo about 150 KB). The app's first load is under 1 MB and is cached by the phone after that. A longer round trip makes a sync a little slower; it never makes the app unusable. This is the part of the system the brief says must work on slow connections, and the design already handles it.
2. **Most of the interactive use is in the United States.** The donors, the board, the graders and the teams that will review the admin site are in the US. The admin site is the part with many back-and-forth requests, and a 130 ms floor per request from Utah to Sydney would be felt on every page. Oregon is about 11 ms from Utah.
3. **The brief only requires the in-country part to be light.** The professor confirmed the 1 MB rule applies to the field app for people in the Solomon Islands, not to donors and not to the admin pages.
4. **It costs less,** about $11 a month less for the priced items, and it is already built and tested here.
5. **A bad connection in the Solomon Islands is mostly the last mile,** not the distance to the data center: satellite and shared mobile links add far more delay than the difference between Oregon and Sydney. No region choice fixes that. Offline-first does.

### 4.3 What Would Change Our Mind

- If SR&C's staff in the Solomon Islands do **heavy interactive work in the admin site** (not just the field app), and measured delays hurt them: move to Sydney.
- If most users turn out to be in Australia, New Zealand or the Pacific: move to Sydney.
- If speed to Oregon is a problem for a small group of users: add a content delivery network (CloudFront) in front of the public pages, which caches them close to the visitor without moving the database.

Moving later is possible, because the whole environment is built from scripts (`infra/`), but it is a rebuild: new network, new database restored from a backup, new domain records. It takes hours, not minutes.

### 4.4 What We Did Not Measure

We did not measure real round trips from the Solomon Islands. The "shortest possible" numbers are physics (distance divided by the speed of light in glass), so real results will be higher. We chose on design and cost, not on a measured delay. If a team member with a connection in the Solomon Islands can run a few requests to each region, that would turn this section from reasoning into evidence.

## 5. Reading Your Own Bill

- **Cost Explorer** (console, Billing, then Cost Explorer) shows spending by service and by day. Choose **Group by: Service.** Figures arrive a day late.
- **Gross usage before credits:** filter **Charge type** to **Usage.** Without this filter, free credits cancel the charges and everything reads $0.
- **The budget alarm** is described in `infra/aws-05-budget.ps1`. It emails at $25, $50, $75 and $90.
- **Pricing Calculator:** the numbers in section 2 can be rebuilt at calculator.aws using the unit prices in the table.
