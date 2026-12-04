# SR&C INTEX

Website, admin site and offline field app for **Solomon Rise & Care Association (SR&C)**, a non-profit in the Solomon Islands. Built by a BYU Information Systems student team for INTEX, Fall 2026.

**Stack:** Node 22, Express 5, EJS, PostgreSQL (`pg`), sessions stored in PostgreSQL. Deployed to AWS Elastic Beanstalk with an RDS or Aurora PostgreSQL database.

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
| The staff sign-off test and its first result | [`docs/STAFF-SIGNOFF-TEST.md`](docs/STAFF-SIGNOFF-TEST.md) |

## Team

Sharon (Product Owner), Heber (Scrum Master) and Conner. Carlos, who was assigned to the team, was never able to take part in the project.

See `CLAUDE.md` for the working rules and `.github/PULL_REQUEST_TEMPLATE.md` for the PR checklist.
