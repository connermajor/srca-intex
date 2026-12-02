# Data Model (IS 402)

The tables come from the 3NF tab of the design sheet "SR&C DB Design" (Sheet1 = 1NF, then the 2NF and 3NF tabs). The SQL is in `database/schema.sql` (users, sessions) and `db/migrations/` (`001` roles, two-step sign-in and audit log; `002` everything else). Made-up sample rows for local testing are in `database/sample-data.sql`, which the app never runs.

## Entity Relationship Diagram

![SR&C entity relationship diagram](erd.png)

PK = primary key, FK = foreign key, UK = unique. Lines use crow's-foot notation: a double bar means exactly one, a circle and bar means zero or one, and a circle and crow's foot means zero or many. Each line is labeled with its foreign key column. Also available as [erd.svg](erd.svg) (sharp at any size) and [erd.mmd](erd.mmd) (Mermaid text).

The diagram is generated from the real database, so it always matches the SQL. After any schema change, rebuild it against a local database: `ERD_DATABASE_URL=postgres://... node docs/is402/build-erd.mjs`. The sign-in `session` table and the `audit_log` are left out because they are plumbing, not part of the data model.

## Sheet Table to SQL Table

| 3NF sheet | SQL | Notes |
|---|---|---|
| Role | `roles` | Keyed by code (`admin`, `editor`, `viewer`); `users.user_role` is a foreign key to it |
| User | `users` | Existing table, names kept (`user_password` holds the bcrypt hash). Last sign-in comes from `audit_log` |
| Pillar | `pillars` | Keyed by code: `education`, `basic_human_needs`, `job_creation` |
| Location | `locations` | Town, province, and the town centre's latitude and longitude |
| Partner_Org | `partner_orgs` | Partners, funders, donors' trusts, universities and businesses |
| Contact | `contacts` | Everyone outside SR&C. Email is unique, so a repeat sender is matched to the same contact |
| Inquiry | `inquiries` | No IP address, on purpose (privacy policy) |
| Inquiry_Pillar, Inquiry_Support_Type | `inquiry_pillars`, `inquiry_support_types` | One row per box ticked |
| Project | `projects` | SR&C's own businesses are projects in the `job_creation` pillar |
| School, Student | `schools`, `students` | |
| Field_Entry | `field_entries` | Matches `docs/field-api.md`. The pillar comes from the project |
| Field_Entry_Metric, Field_Entry_Photo | `field_entry_metrics`, `field_entry_photos` | Photos are S3 keys, not URLs |
| Receipt, Story, Donation, Subscriber | `receipts`, `stories`, `donations`, `subscribers` | |

## The Lite CRM (Migration 003, Waiting for the Schema Owner's Review)

`db/migrations/003_crm.sql` only adds to the 002 tables; nothing is renamed or dropped. It reuses `contacts`, `partner_orgs`, `inquiries`, `donations` and `subscribers` instead of duplicating them.

| Added | Why | 3NF note |
|---|---|---|
| `contacts.contact_type`, `contact_stage`, `contact_owner_id`, `contact_updated_at` | The CRM card's relationship type, stage (New to Closed) and owner | Each depends only on the contact. The owner is a foreign key to `users` (SET NULL if the user is deleted) |
| `contact_tags` | Free labels such as `gizo-pilot` | One row per tag, so no multi-value cell (1NF) and "filter by tag" is an index lookup |
| `interactions` | The timeline: call, email, meeting, Messenger, note, with an optional follow-up date | Depends on the contact and the staff member, both foreign keys |
| `contact_consents` | What the person agreed to, when, and how it was recorded | Append-only history; the current answer is the newest row per type. A backfill gives every existing inquiry sender a "web form" consent record |

Deleting a contact cascades to tags, interactions and consents. Inquiries reference contacts with no cascade (from 002), so the app deletes them first in the same transaction.

## Where the SQL Differs From the Sheet, and Why

- **Codes instead of labels.** Types and statuses are stored as lowercase codes checked by the database (`in_progress`, `people_served`). The lists are the same ones the form and the field app already use (`src/lib/inquiry.js`, `docs/field-api.md`), so the code, filters and exports agree.
- **Real pillar names.** The sheet's sample pillars ("Water & Sanitation", "Livelihoods") are replaced by SR&C's three: Education, Clean Water and Shelter, Job Creation.
- **Roles.** The sheet's "Field Officer" is not a separate role. The sign-in code uses admin, editor and viewer, and editors record and review field entries.
- **Integer ids.** The database creates the ids (`GENERATED ALWAYS AS IDENTITY`). The sheet's `U001`-style ids are only for the sample rows.
- **Field-app consent and GPS.** The sheet's single photo-consent column became the consent fields the field app sends: recorded, names, includes a child, guardian consent. The database rejects a child without guardian consent. The entry also keeps the phone's own GPS reading.
- **Retry-safe ids.** `field_entry_client_id` and `client_photo_id` are UNIQUE UUIDs from the phone. A sync that is sent twice never creates a second row.
- **Money columns name their currency.** `project_budget_usd` and `donation_amount_usd` are in US dollars; receipts carry their own currency (usually SBD).
- **Consent history.** `subscriber_unsubscribed_at` records when someone left the newsletter, instead of deleting the row.

## Why Each Step Was Needed

- **1NF to 2NF:** separate things got separate tables. Multi-value cells (pillars, support types, metrics, photos) became rows, and combined values were split (names, organization and role, town and province).
- **2NF to 3NF:** facts that depended on another non-key column moved to their own tables:
  - A role's name and permissions depend on the role (`roles`).
  - A province depends on its town (`locations`).
  - An inquirer's name and phone depend on their email (`contacts`).
  - A school's name depends on the school (`schools`).
  - A field entry's pillar depends on its project, so it was removed from the entry.
  - A donor's details depend on the donor (`partner_orgs`).

## Trying It Locally

1. Start the app once (`npm run dev`); it creates every table.
2. Optionally load the samples: `psql "$DATABASE_URL" -f database/sample-data.sql`. It refuses to run on a database that already has partner organizations.
3. On AWS (`DATABASE_INIT=off`) an admin applies `database/schema.sql` and then each file in `db/migrations/` in order, with `psql`, as described in the AWS guide. Never load the sample file there.
