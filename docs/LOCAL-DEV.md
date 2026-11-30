# Run the Site on Your Own Computer

Everything is on GitHub already. To see and try the site locally, you **clone the repository** and run it. You do not need AWS, and nothing about your copy goes back to GitHub unless you make a pull request. Your database and your `.env` file stay on your computer only.

Takes about 10 minutes the first time.

## What You Need

| Thing | Check it | Get it |
|---|---|---|
| **Git** | `git --version` | https://git-scm.com/downloads |
| **Node.js 22 or newer** | `node --version` | https://nodejs.org (the "LTS" or 22 line) |
| **PostgreSQL 15 or newer** | `psql --version` | **Mac:** Postgres.app (https://postgresapp.com) or `brew install postgresql@16`. **Windows:** the installer from https://www.postgresql.org/download/windows/ (remember the password you set for the `postgres` user) |

## Steps

**1. Get the code**

```bash
git clone https://github.com/connermajor/srca-intex.git
cd srca-intex
npm ci
```

**2. Make an empty database** (any name; we use `srca_dev`)

```bash
createdb srca_dev
```

If `createdb` is not found (common on Windows), open the "SQL Shell (psql)" app and run `CREATE DATABASE srca_dev;`.

**3. Make your settings file.** Copy the example, then edit the new `.env` file in any text editor.

Mac or Linux: `cp .env.example .env`   |   Windows PowerShell: `Copy-Item .env.example .env`

Change these lines (leave the rest). Replace `YOUR_PASSWORD` with your own PostgreSQL password, or delete `:YOUR_PASSWORD` if your local PostgreSQL has none (Postgres.app on a Mac usually has none):

```
DATABASE_URL=postgres://postgres:YOUR_PASSWORD@localhost:5432/srca_dev
SESSION_SECRET=any-long-random-text-for-local-use-only
MFA_ENCRYPTION_KEY=another-long-random-text-for-local-use-only
ADMIN_EMAIL=you@example.com
ADMIN_PASSWORD=pick-something-at-least-8-characters
MFA_REQUIRED=false
```

(`DATABASE_URL` replaces the five `DATABASE_HOST/PORT/NAME/USER/PASSWORD` lines; delete or comment those out.)

**4. Start it**

```bash
npm run dev
```

Open **http://localhost:3000**. The first start creates all the tables and your admin account from `ADMIN_EMAIL` and `ADMIN_PASSWORD`.

## What to Try

| Where | What you will see |
|---|---|
| http://localhost:3000 | The public site: Home, About, Our Work, Accountability, Privacy |
| http://localhost:3000/login | Staff sign-in. With `MFA_REQUIRED=false` it is just email and password. To try the real two-step flow (QR code, authenticator app, recovery codes), set `MFA_REQUIRED=true` and restart |
| http://localhost:3000/admin | The admin area after you sign in. Admins also see Maintain Users and the Audit Log |
| http://localhost:3000/field/ | The field app. It saves entries on your computer and works with the network turned off. The server side of syncing is not built yet, so entries stay "Waiting to send" |

Tip: in Chrome, DevTools, Network tab, choose "Offline" or "Slow 3G" to feel what field staff experience.

## Run the Tests

The test database is **erased at the start of every run**, so make a second, separate one and never point this at data you care about:

```bash
createdb srca_test
```

Mac or Linux:

```bash
TEST_DATABASE_URL=postgres://postgres:YOUR_PASSWORD@localhost:5432/srca_test npm test
```

Windows PowerShell:

```powershell
$env:TEST_DATABASE_URL = "postgres://postgres:YOUR_PASSWORD@localhost:5432/srca_test"; npm test
```

The browser checks need Google Chrome (or Edge) installed: `npm run test:field` (offline field app) and `npm run test:a11y` (accessibility and page size; set `TEST_DATABASE_URL` the same way).

## Trying It on a Real Phone

Browsers only allow the offline features (service worker, install to home screen) on **https** or on **localhost**, so opening `http://192.168.x.x:3000` from a phone on your wifi will show the pages but the field app will not work offline. Two ways around it:
- **Android with a USB cable:** in desktop Chrome open `chrome://inspect`, turn on port forwarding for `3000`, then open `http://localhost:3000` on the phone.
- **Wait for the deployed version** on AWS (https), which is the real test.

## Making a Change

1. `git checkout -b feat/short-name` (one branch per Trello card)
2. Make your change, run the tests
3. `git push -u origin feat/short-name`, then open a pull request on GitHub. Someone else approves it; nobody pushes directly to `main`
4. **Never commit `.env`** (it is ignored by git, but check `git status` before you commit), and never paste passwords or keys into chat

Pull everyone else's work with `git checkout main` then `git pull`.

## If Something Goes Wrong

| Problem | Likely fix |
|---|---|
| `ECONNREFUSED` or "database is not ready" | PostgreSQL is not running (start Postgres.app, or the Windows service), or the password or database name in `DATABASE_URL` is wrong |
| `password authentication failed` | The password in `DATABASE_URL` does not match your PostgreSQL password |
| `database "srca_dev" does not exist` | Run `createdb srca_dev` |
| Port 3000 already in use | Add `PORT=3001` to `.env` and open that port instead |
| `npm ci` fails on a school or work network | Try another network; some networks intercept HTTPS |
| You cannot sign in | Use the exact `ADMIN_EMAIL` and `ADMIN_PASSWORD` from your first start. The admin is only created when the users table is empty; to start over, drop and recreate the database |
