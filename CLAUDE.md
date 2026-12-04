# CLAUDE.md: SR&C INTEX

Shared context for every teammate's AI assistant. Read this before changing code. Keep it short and current.

## What This Is

A website for Solomon Rise & Care Association (SR&C), a non-profit in the Solomon Islands (education, clean water and shelter, job creation). Three parts: a **public site**, an **admin site** (staff login with MFA and roles, a lite CRM, content management, consent records, AI helpers), and an **offline-first field app** (installable web app for low-cost Android phones). One product, graded by IS 401, 402, 403 and 404. Due Thu 2026-12-03 11:59 PM; presentations Fri 2026-12-04.

## Hard Constraints (From the Brief)

- Anything used in-country (the field app) loads in **under 1 MB** and is readable in **5 seconds on throttled slow 3G**. No video or large downloads there.
- Acceptance test: record **10 entries with photos in airplane mode**, reconnect, and see all 10 in admin with **nothing lost or duplicated**. Use client-generated IDs so a retried sync never duplicates.
- Public results are **calculated from approved field entries** (with an as-of date), never typed into a page.
- AI output is always **human-approved**. Never send beneficiary personal information or photos without consent to an AI service. Document which service, what data, monthly cost, and behavior when it is down.
- WCAG 2.2 AA. Consent on every form. HTTPS. Audit log of who changed or exported what.
- IS 403: login, cookies, at least one external API call, comments that explain decisions.
- IS 404: Elastic Beanstalk, multi-AZ with a load balancer, custom DNS, HTTPS with redirect, PostgreSQL (RDS or Aurora), DB credentials as Beanstalk environment properties backed by Secrets Manager, VPC CIDR must not overlap 10.10.0.0/16, least privilege. A merged PR from a feature branch into `main` must exist.

## Naming: SR&C

In anything a person reads (pages, emails, error messages, documents, the pitch) write **SR&C**, never "SRCA": the professor said to use the client's own spelling. In HTML templates (`.ejs`, `.svg`) write `SR&amp;C`; everywhere else plain `SR&C` is right, because text is escaped on its way to the page. The full name is "Solomon Rise & Care" (the "Association" is left off the wordmark). **Do not rename identifiers:** the repository `srca-intex`, the database `srca`, the secrets `srca/...`, the sign-in cookie `srca.sid`, the AWS names and the tag `Application=SRCA`. Changing those would break the live environment.

## Stack Rules

- Node 22, Express 5, EJS, `pg`. No ORM. Sessions live in PostgreSQL (never memory; there will be more than one instance).
- **User uploads go to S3, never the instance disk** (disk is ephemeral and multi-AZ).
- All SQL uses parameters (`$1`, `$2`). Column and table names come from code, never from the request.
- Treat external API responses as untrusted input. Escape on output (`<%= %>`).
- Uploads: check magic bytes, not the client-claimed MIME type; save under random names.
- Multipart forms: order the route as `requireAdmin, upload, csrfProtect, handler`.
- No row-level security in `database/schema.sql`: on AWS the app connects as a non-owner role, and RLS with no policies would lock it out of every table.
- Do not use `helmet`'s `upgrade-insecure-requests` or HSTS on localhost (production only).

## Working Rules

- **Never commit secrets.** `.env` is gitignored; `.env.example` is committed. Real values live in Beanstalk environment properties and Secrets Manager.
- Branch per Trello card: `feat/<short-name>`. One PR per card, small, squash-merged into `main`. Put the Trello card link in the PR title or description. No direct pushes to `main`.
- `database/schema.sql` and `db/migrations/` have **one owner** (the IS 402 lead). Everyone else proposes schema changes in a PR to that owner's files.
- **Migrations:** `database/schema.sql` plus numbered files in `db/migrations/`. Every migration must be safe to run twice (`IF NOT EXISTS`). The app applies them at startup unless `DATABASE_INIT=off` (AWS), where an admin runs them with `psql`.
- **Sign in has two steps** (password, then an authenticator code), and roles are `admin`, `editor`, `viewer`. Role rules live in `src/lib/tables.js` (`access`). Add `audit(pool, req, 'action', 'detail')` calls to anything that changes or exports data.
- Every PR notes any AI use (checkbox in the PR template). Add a line to `AI-DISCLOSURE.md`. The Thursday AI disclosure statement is built from that log.
- AWS console and credentials are touched only by a human on the team. Assistants write guides and scripts; people run the AWS steps.
- You own what you submit: read it, run it, test it, and handle bad input.

## Writing Tests That Don't Break When the Design Changes

Designers (Sharon, Heber) change wording and layout all the time, and a test that pins exact words fails for no good reason. So:

- **Be strict about behavior and safety.** Who can see or do what, that only approved entries count, that consent is required, that nothing private leaks, that a retry never duplicates. These must fail loudly when broken.
- **Be loose about wording and layout.** Do not assert on headings, button labels, marketing sentences, CSS classes or the exact markup around something.
- **Test data, not sentences.** Put a `data-*` attribute on a number or state you need to check (see `data-baseline-as-of` in `views/partials/stats.ejs`) and read it with `attr(html, 'data-baseline-as-of')` from `tests/helpers.js`. To check a few words that really matter (a privacy promise, an honest "as of" label), use `plainText(html)` from the same file: it ignores tags, line breaks and `&amp;`.
- **Prefer form field names, ids and links** (`name="email"`, `href="/admin/users"`) to the text next to them.
- **After loosening a test, break the code on purpose** and confirm the test still fails.

## Commands

```bash
npm run dev     # run locally (reads .env)
npm test        # unit tests; set TEST_DATABASE_URL for the end-to-end tests (wipes that database)
npm run bundle  # build dist/srca-intex-<version>.zip for Elastic Beanstalk
```
