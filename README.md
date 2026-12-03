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
| `docs/is401`, `docs/is402`, `docs/is404` | Course deliverables |
| `brand/` | Logo source files, palette, fonts |
| `AI-DISCLOSURE.md` | Running log of how AI was used |

## Team

Sharon (Product Owner), Heber and Conner. Carlos was on the team at the start and is no longer working on the project. [FILL: who is the Scrum Master now?]

See `CLAUDE.md` for the working rules and `.github/PULL_REQUEST_TEMPLATE.md` for the PR checklist.
