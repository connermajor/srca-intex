# SR&C INTEX

Website, admin site and offline field app for **Solomon Rise & Care Association (SR&C)**, a non-profit in the Solomon Islands. Built by a BYU Information Systems student team for INTEX, Fall 2026.

**Stack:** Node 22, Express 5, EJS, PostgreSQL (`pg`), sessions stored in PostgreSQL. Deployed to AWS Elastic Beanstalk with an RDS or Aurora PostgreSQL database.

## How It Works

One Node app serves three things from one database:

- **The public site.** Pages are built on the server (EJS) and work without JavaScript. Visitors get no cookie. The numbers on the Our Work page and its project cards come only from field entries that a second person approved, each with an "as of" date; the home page's headline figures are SR&C's own reported program totals, dated and labeled as SR&C's. The Get Involved form needs consent to be contacted, has spam checks, and saves to the CRM.
- **The admin site.** Staff sign in with a password and then a code from an authenticator app. Three roles (admin, editor, viewer) decide who can do what, and every change or export is written to an audit log. It holds the lite CRM, field entry review, projects, the dashboard and the AI suggestion on each inquiry. A person always decides on that suggestion.
- **The field app.** An installable web app for low-cost phones (under 1 MB on first load). It works with no signal: entries and photos are saved on the phone with IDs made on the phone, then sent when a connection returns. A retry can never create a duplicate, and an entry counts publicly only after it is approved.

Where things live: the database is PostgreSQL (RDS on AWS) with parameterized SQL and no ORM; photos go to a private S3 bucket; email goes out through Amazon SES from our own domain; secrets are in AWS Secrets Manager and reach the app as environment properties. The AI helper calls the Anthropic API and falls back to plain keyword rules when it is unavailable.

### Settings (environment variables)

Real values are never committed: `.env` is ignored by git, and on AWS they come from Elastic Beanstalk and Secrets Manager. The names:

| Setting | What it is |
|---|---|
| `DATABASE_HOST`, `DATABASE_PORT`, `DATABASE_NAME`, `DATABASE_USER`, `DATABASE_PASSWORD` | The PostgreSQL connection (or one `DATABASE_URL`) |
| `DATABASE_TLS_MODE`, `DATABASE_CA_PATH` | Encrypt the connection; `verify-full` also checks the certificate (used on AWS) |
| `DATABASE_INIT` | `off` on AWS: the app does not create tables or apply migrations itself; an admin applies them |
| `SESSION_SECRET` | Signs the sign-in cookie. Changing it signs everyone out |
| `MFA_ENCRYPTION_KEY` | Encrypts each person's authenticator secret. Do not change it casually |
| `MFA_REQUIRED` | `false` only on a developer's computer, to skip the second sign-in step |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_FIRST_NAME`, `ADMIN_LAST_NAME` | The first admin, created only on an empty database |
| `SITE_URL` | The public address, used in emails |
| `PHOTO_BUCKET`, `AWS_REGION` | Where field photos are stored (a local folder is used when unset) |
| `EMAIL_TRANSPORT`, `EMAIL_FROM`, `EMAIL_REPLY_TO`, `INQUIRY_NOTIFY_EMAIL`, `SES_CONFIGURATION_SET` | Email: `ses` to send, `console` to just print; the from and reply-to addresses; who gets new-inquiry notices |
| `ANTHROPIC_API_KEY`, `TRIAGE_ANTHROPIC_MODEL` | The AI helper. No key means keyword rules only |
| `TRIAGE_MODEL_ID` | An Amazon Bedrock model, used only if there is no Anthropic key |
| `GEOCODER_URL`, `PHOTO_LOCAL_DIR`, `PORT`, `NODE_ENV` | Place-search address (tests), sample photo folder, port, and `production` on AWS |

## Run It Locally

Short version below. Step by step, with Windows commands and fixes for common problems: [`docs/LOCAL-DEV.md`](docs/LOCAL-DEV.md).

You need Node 22 and a PostgreSQL database.

```bash
cp .env.example .env        # then edit the values
npm ci
npm run dev                 # http://localhost:3000
```

On first start the app creates the tables from `database/schema.sql` and the first admin user from `ADMIN_EMAIL` and `ADMIN_PASSWORD`.

## Signing In

Staff sign in with a password and then a 6-digit code from an authenticator app (set up the first time, with recovery codes). Roles: **admin** (everything, including users and the audit log), **editor** (change content), **viewer** (look only). On your own computer you can skip the second step with `MFA_REQUIRED=false` in `.env`. The first admin comes from `ADMIN_EMAIL` and `ADMIN_PASSWORD`.

## Test

```bash
npm test                                                   # unit tests only
TEST_DATABASE_URL=postgres://postgres@localhost:5432/srca_test npm test   # plus end-to-end tests
```

The database named in `TEST_DATABASE_URL` is **wiped** at the start of the tests. Use a throwaway database.

## Layout

| Path | What lives there |
|---|---|
| `src/`, `views/`, `public/` | The Express app (public site and admin site) |
| `database/` | `schema.sql` (idempotent) and the RDS CA bundle |
| `db/` | Numbered migrations and seed data, one owner (see `CLAUDE.md`) |
| `docs/` | All documentation; start at [`docs/README.md`](docs/README.md) |
| `docs/is401`, `docs/is402`, `docs/is404` | Course deliverables (problem/solution notes, database, AWS handoff) |
| `brand/` | Logo source files, palette, fonts |
| `AI-DISCLOSURE.md` | Running log of how AI was used |

## Documentation

| What | Where |
|---|---|
| For SR&C staff: signing in, people and roles, the CRM, field review, the audit log | [`docs/admin-guide.md`](docs/admin-guide.md) |
| For the maintainer: health checks, deploying, database changes, secrets, restores, email problems | [`docs/runbook.md`](docs/runbook.md) and [`docs/DEPLOY.md`](docs/DEPLOY.md) |
| AWS handoff (IS 404): configuration, security, reliability, scalability, traffic flow, roles, cost | [`docs/is404/handoff.md`](docs/is404/handoff.md) (built into `handoff.pdf`), [`docs/is404/cost-and-region.md`](docs/is404/cost-and-region.md) |
| Database (IS 402): 3NF workbook, ERD, data model, SQL | [`docs/is402/README.md`](docs/is402/README.md) |
| The AI inquiry helper: service, data sent, monthly cost, behavior when it is down, accuracy on 30 inquiries | [`docs/ai/ai-services.md`](docs/ai/ai-services.md) |
| AI disclosure statement and the running log behind it | [`docs/ai-disclosure-statement.md`](docs/ai-disclosure-statement.md), [`AI-DISCLOSURE.md`](AI-DISCLOSURE.md) |
| Why we built, configured or bought each part | [`docs/build-vs-buy.md`](docs/build-vs-buy.md) |
| Security and privacy: threats and what we did; the privacy policy | [`docs/threat-model.md`](docs/threat-model.md), [`docs/privacy-policy.md`](docs/privacy-policy.md) (public text: `content/privacy-policy.txt`) |
| The field app and its server contract (offline, nothing lost or doubled) | [`docs/field-api.md`](docs/field-api.md) |
| Brand: logo files (color, black, white; SVG, PNG, PDF), colors, type | [`brand/BRAND.md`](brand/BRAND.md) |
| Screenshots of the platform: public site, admin site, field app and emails (fictional demo data) | [`docs/screenshots/README.md`](docs/screenshots/README.md) |
| Accessibility (WCAG 2.2 AA): automated checks, the manual pass, known limits | [`docs/accessibility.md`](docs/accessibility.md) |
| The staff sign-off test and its first result | [`docs/STAFF-SIGNOFF-TEST.md`](docs/STAFF-SIGNOFF-TEST.md) |

## Team

Sharon (Product Owner), Heber (Scrum Master) and Conner. Carlos, who was assigned to the team, was never able to take part in the project.

See `CLAUDE.md` for the working rules and `.github/PULL_REQUEST_TEMPLATE.md` for the PR checklist.
