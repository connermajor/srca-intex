# How to Update the Live Site

**Written for: teammates who change the site and want to put the change live.** Merging a pull request to `main` does **not** update the live site by itself. A person runs a short script that sends the new code to AWS. This page is that process.

The live site: **https://www.solomonrise-care.org** (it also answers at `solomonrise-care.org`, which sends visitors to `www`).

## The Rules (Read These First)

1. **Deploy only code that is merged to `main`** and passed the checks on GitHub. Never deploy from your own branch.
2. **One person deploys at a time.** Post in the group chat before you start ("deploying main") and after ("done, it's Green"). Two people deploying at once makes AWS refuse the second one.
3. **Deploying takes about 3 to 5 minutes, and both web servers update together,** so the site may blink for a moment. Don't deploy during a demo or presentation.
4. **If your change added a file to `db/migrations/`** (a database change), do the **database step** (section 3) **before** you deploy the code. The new code expects the new tables.
5. **Never put the AWS keys in chat, a screenshot, a file in the repository, or an AI tool.** Anyone with them can run up the bill (we have a $100 limit and an alarm, but still).
6. **Don't change things by hand in the AWS console** without telling the group. A change made by hand is invisible to our scripts and can be lost when the site is rebuilt. (The HTTPS certificate and redirect were set up by hand, so that is already one thing to remember.)

## 1. One-Time Setup on Your Computer (About 20 Minutes)

You need a copy of the repository, Node 22, PowerShell 7, and the AWS command line tool, signed in as **your own AWS user**.

**1. Ask Conner for your AWS sign-in.** He creates an IAM user for you and sends you an **access key ID and secret access key privately** (not in the group chat). You paste them in step 3 below, once.

**2. Install the tools** (skip any you already have).

| | Windows | Mac |
|---|---|---|
| **PowerShell 7** | `winget install Microsoft.PowerShell`, then open **PowerShell 7** from the Start menu | `brew install powershell`, or download from github.com/PowerShell/PowerShell/releases |
| **AWS CLI v2** | `winget install Amazon.AWSCLI`, then open a **new** window | download the installer from aws.amazon.com/cli |
| **Node 22** | nodejs.org, the 22 LTS installer | `brew install node@22` |

Check each one: `pwsh --version`, `aws --version` (must say `aws-cli/2`), `node --version` (must say `v22`).

**3. Sign in the command line:** run `aws configure` and answer four questions:
- AWS Access Key ID: paste yours
- AWS Secret Access Key: paste yours (nothing shows while you paste, and that is normal)
- Default region name: `us-west-2`
- Default output format: `json`

Check it worked: `aws sts get-caller-identity`. The **Account** must be the SR&C account (Conner will tell you the number) and the **Arn** must end in your name.

**4. Get the code and the resource names:**

```
git clone https://github.com/connermajor/srca-intex.git
cd srca-intex
npm ci
pwsh ./infra/aws-00-find-resources.ps1
```

On Windows PowerShell, write paths as `.\infra\aws-00-find-resources.ps1`. The last command **only looks** at AWS and saves the names of the database, the secrets (names only, never their values) and the other pieces to `infra/aws-resources.json`. That file is not in git. If it prints **Could not find**, you are probably signed in to the wrong account.

## 2. Every Update (About 5 Minutes)

Run these in the repository folder.

```
git checkout main
git pull
npm ci
npm test
npm run bundle
pwsh ./infra/aws-40-beanstalk.ps1 -CheckOnly
```

- `npm test` should end with `fail 0`. Some tests skip without a local database, and that is fine.
- `npm run bundle` makes the zip (`dist/srca-intex-<version>.zip`). It must say `package.json is at the top of the zip: true`.
- `-CheckOnly` changes nothing. It shows the account, the Region, the zip and the plan. **Check the account number**, then run the real thing:

```
pwsh ./infra/aws-40-beanstalk.ps1
```

Type `y` when it asks. It uploads the zip, registers it as a new version, deploys it, and waits. It ends with **`Health: Green`** and the address. If it says anything other than Green, wait two minutes and open the environment in the console (Elastic Beanstalk, `srca-intex-prod`, **Events**).

**Then look at the live site:** open https://www.solomonrise-care.org and a page you changed. Stylesheet and script addresses carry a fingerprint (`?v=...`) that changes whenever the file does, so a deploy can no longer leave a browser with the new page and the old style. **If a page still looks broken right after a deploy** (images far too big, text in the wrong place), it is one of two things: your browser kept a copy from *before the fingerprints were added*, so press **Ctrl+Shift+R** (Windows) or **Cmd+Shift+R** (Mac) once; or the page is waiting on data that does not exist yet (the map, for example, appears only after at least one active project has a place with a latitude and longitude).

## 3. If Your Change Included a Database Change

A new file in `db/migrations/` means the database needs it **before** the new code runs. The website's own database account is not allowed to create tables (on purpose), so an administrator applies them from inside the network. The full click-by-click steps are in **`docs/is404/aws-setup-guide.md`, "The Fast Path", Step 4**. In short:

1. `npm run db:bundle` makes `dist/srca-db-setup.sql`.
2. Copy it to the photo bucket's `setup/` folder with `aws s3 cp`, open a **VPC CloudShell** (VPC `srca-vpc`, subnet `srca-subnet-private1`, security group `srca-db-admin-sg`), copy it down with `aws s3 cp`, and run `bash cloudshell-db-setup.sh`.
3. It asks for three values (the database address, and two passwords from Secrets Manager) and ends with **`RESULT: PASS`**.
4. Delete the setup files from S3: `aws s3 rm s3://<photo-bucket>/setup/ --recursive`.

It is safe to run again. If this is new to you, ask Conner to do this step.

### Demo Data on the Live Site (Only When the Group Agrees)

`database/mock-data.sql` adds **fictional** demo data so the live site looks lived-in for grading and the presentations: 12 projects in 11 Solomon Islands places (including the SR&C Café and Shave Ice Shop and the SR&C Farm and Gardens), 40 field entries (most approved, 6 pending and 1 rejected so the review queue has work), 6 organizations, 13 CRM contacts with consent records, inquiries, triage decisions and a timeline, and 5 staff accounts that cannot sign in. Every person is invented (example.com and example.org emails, 555-01xx phones), and no entry has a photo. The map, Our Businesses and the results numbers are still **calculated by the site from approved entries**; nothing is typed into a page. `database/mock-data-remove.sql` takes exactly those rows out again.

Both files are safe to run twice, and each is one transaction (if anything fails, nothing changes). The schema and migrations must already be applied (section 3). Run them the same way as section 3, from the **VPC CloudShell**, as the website's own restricted account (it may add and delete rows, nothing more):

1. Copy the file up: `aws s3 cp database/mock-data.sql s3://<photo-bucket>/setup/` (and `mock-data-remove.sql` too, if you will need it).
2. In the VPC CloudShell: `aws s3 cp s3://<photo-bucket>/setup/mock-data.sql .`
3. Run it. It asks for the website account's password (Secrets Manager, `srca/database/app-role`, `password`); the database address is RDS, `srca-db`, **Endpoint**:

```
psql "host=<database address> port=5432 dbname=srca user=srca_app_role sslmode=require" -v ON_ERROR_STOP=1 -f mock-data.sql
```

It ends with `COMMIT`. Open the site's Where We Work page to check. To take it out again, run the same command with `-f mock-data-remove.sql` (it keeps any demo project, organization or place that real records now point to, so real work is never lost). Delete the files from S3 afterwards: `aws s3 rm s3://<photo-bucket>/setup/ --recursive`. Both runs leave a row in the audit log (`mock_data_load`, `mock_data_remove`).

On your own computer instead: `node --env-file=.env scripts/mock-data.js load` (or `remove`).

## 4. If Something Goes Wrong: Go Back to the Last Good Version

Every deploy is saved as a **version**, so going back takes one command and no rebuild. List them (newest first), then pick the one that worked:

```
aws elasticbeanstalk describe-application-versions --application-name srca-intex --query "ApplicationVersions[].[VersionLabel,DateCreated]" --output table
aws elasticbeanstalk update-environment --application-name srca-intex --environment-name srca-intex-prod --version-label <the label that worked>
```

Tell the group, then fix the problem on a branch the normal way. (A rollback does **not** undo a database change; that is one more reason to keep database changes small and safe to run twice.)

| What you see | Likely cause | What to do |
|---|---|---|
| `aws-resources.json has no ...` | You skipped step 4 of the setup | Run `pwsh ./infra/aws-00-find-resources.ps1` |
| `Could not find: the photo bucket` | Signed in to the wrong account or Region | `aws sts get-caller-identity`, then `aws configure` again |
| `There is no dist/srca-intex-*.zip` | You skipped `npm run bundle` | Run it, then deploy |
| `Environment named srca-intex-prod is in an invalid state for this operation` | Someone else is deploying, or an update is still running | Wait five minutes and ask the group |
| Health stays red or yellow | The new code is failing on the servers | Roll back (above), then read **Events** and the logs (Elastic Beanstalk, **Logs**, **Request logs**) |
| Pages work but a new feature errors | A database change was not applied | Section 3 |

## 5. What This Does Not Do (On Purpose)

- **No automatic deploy when you merge.** That would mean storing AWS keys inside GitHub, and a bad merge would go live in minutes with nobody watching. A person pressing the button is a deliberate safety step.
- **It never touches the database's data, the secrets, or the photos.** It only replaces the website's code (and refreshes its settings).
- **Emails are still printed to the server log, not sent,** until the email service is set up. A new inquiry still saves; staff see it in the CRM.
