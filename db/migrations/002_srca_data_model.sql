-- db/migrations/002_srca_data_model.sql: the SR&C data model, normalized to third normal form (IS 402).
--
-- Built from the 3NF tab of the team's design sheet ("SR&C DB Design"). docs/is402/data-model.md maps every sheet table to
-- the table here and lists where this file deliberately differs from the sheet (and why).
--
-- Same rule as every file in this folder: SAFE TO RUN MORE THAN ONCE. Tables use IF NOT EXISTS, lookup rows use
-- ON CONFLICT DO NOTHING, and the one constraint added to an existing table checks first.
--
-- Naming: plural table names (like users), columns prefixed with the table's singular name (like user_email), and
-- lowercase CODES stored in the database ('basic_human_needs'), never labels. src/lib/inquiry.js turns codes into labels.
-- Sample rows for local testing are NOT here (this file also runs in production); they are in database/sample-data.sql.

-- =====================================================================================================================
-- Lookups
-- =====================================================================================================================

-- ---- roles: what a staff member may do -------------------------------------------------------------------------------
-- 3NF: a role's name and description depend on the role, not on the user, so they live here once. users.user_role keeps
-- its name (the sign-in code and src/lib/tables.js use it) and becomes a foreign key to this table.
CREATE TABLE IF NOT EXISTS roles (
  role_code         VARCHAR(10)  PRIMARY KEY,
  role_name         VARCHAR(40)  NOT NULL,
  role_description  VARCHAR(200) NOT NULL
);
INSERT INTO roles (role_code, role_name, role_description) VALUES
  ('admin',  'Admin',  'Everything, including managing users and reading the audit log'),
  ('editor', 'Editor', 'Add, change and delete content; record and review field entries'),
  ('viewer', 'Viewer', 'Look only')
ON CONFLICT (role_code) DO NOTHING;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_user_role_fkey') THEN
    ALTER TABLE users ADD CONSTRAINT users_user_role_fkey FOREIGN KEY (user_role) REFERENCES roles (role_code);
  END IF;
END $$;

-- ---- pillars: SR&C's three areas of work ------------------------------------------------------------------------------
-- Codes match src/lib/inquiry.js (PILLARS) and the field app; slugs match the public pages in src/lib/content.js.
CREATE TABLE IF NOT EXISTS pillars (
  pillar_code  VARCHAR(30) PRIMARY KEY,
  pillar_name  VARCHAR(60) NOT NULL UNIQUE,
  pillar_slug  VARCHAR(60) NOT NULL UNIQUE
);
INSERT INTO pillars (pillar_code, pillar_name, pillar_slug) VALUES
  ('education',         'Education',               'education'),
  ('basic_human_needs', 'Clean Water and Shelter', 'clean-water-and-shelter'),
  ('job_creation',      'Job Creation',            'jobs')
ON CONFLICT (pillar_code) DO NOTHING;

-- ---- locations: towns in the Solomon Islands (and their province, which depends on the town) ---------------------------
-- The latitude and longitude are the town centre, for the impact map. A field entry's own GPS reading is on field_entries.
CREATE TABLE IF NOT EXISTS locations (
  location_id         INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  location_town       VARCHAR(80)  NOT NULL,
  location_province   VARCHAR(80)  NOT NULL,
  location_latitude   NUMERIC(8,5) CHECK (location_latitude  BETWEEN -90  AND 90),
  location_longitude  NUMERIC(8,5) CHECK (location_longitude BETWEEN -180 AND 180),
  UNIQUE (location_town, location_province)
);

-- =====================================================================================================================
-- CRM: organizations, people, inquiries, gifts, newsletter
-- =====================================================================================================================

-- ---- partner_orgs: every organization SR&C works with (partners, funders, donors' trusts, universities, businesses) -------
CREATE TABLE IF NOT EXISTS partner_orgs (
  partner_org_id       INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  partner_org_name     VARCHAR(200) NOT NULL UNIQUE,
  partner_org_type     VARCHAR(20)  NOT NULL DEFAULT 'other'
    CHECK (partner_org_type IN ('ngo', 'foundation', 'family_trust', 'university', 'business', 'church', 'government', 'other')),
  partner_org_country  VARCHAR(80),
  partner_org_website  VARCHAR(300),
  partner_org_status   VARCHAR(10)  NOT NULL DEFAULT 'prospect' CHECK (partner_org_status IN ('prospect', 'active', 'inactive')),
  partner_org_notes    TEXT,
  created_at           TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- ---- contacts: every person outside SR&C (people who send inquiries, partner contacts, donors) -------------------------
-- Email is unique: the inquiry route matches a repeat sender by email and attaches the new inquiry to the same contact.
-- Last name may be empty because some people give one name only.
CREATE TABLE IF NOT EXISTS contacts (
  contact_id                INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  partner_org_id            INTEGER REFERENCES partner_orgs (partner_org_id) ON DELETE SET NULL,
  contact_first_name        VARCHAR(60)  NOT NULL,
  contact_last_name         VARCHAR(60),
  contact_email             VARCHAR(254) NOT NULL UNIQUE,       -- stored lowercase
  contact_phone             VARCHAR(30),
  contact_job_title         VARCHAR(160),                       -- role at the organization, or "university and program"
  contact_country_or_state  VARCHAR(80),                        -- one of LOCATIONS in src/lib/inquiry.js
  created_at                TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS contacts_partner_org_idx ON contacts (partner_org_id);

-- ---- inquiries: the public inquiry form, worked through by staff --------------------------------------------------------
-- The visitor's IP address is deliberately NOT stored (privacy policy). Assigned/reviewed staff are SET NULL if a user is
-- deleted, so the inquiry is never lost.
CREATE TABLE IF NOT EXISTS inquiries (
  inquiry_id                  INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  contact_id                  INTEGER NOT NULL REFERENCES contacts (contact_id),
  inquiry_type                VARCHAR(20) NOT NULL
    CHECK (inquiry_type IN ('donor', 'funder', 'university', 'business', 'volunteer_mentor', 'other')),
  inquiry_giving_range        VARCHAR(20)
    CHECK (inquiry_giving_range IN ('under_500', '500_2500', '2500_10000', '10000_50000', 'over_50000', 'not_sure')),
  inquiry_message             TEXT        NOT NULL,
  inquiry_newsletter_opt_in   BOOLEAN     NOT NULL DEFAULT FALSE,
  inquiry_consent_to_contact  BOOLEAN     NOT NULL CHECK (inquiry_consent_to_contact),   -- the form cannot be sent without it
  inquiry_source_page         VARCHAR(200) NOT NULL DEFAULT '/',
  inquiry_submitted_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  inquiry_status              VARCHAR(12) NOT NULL DEFAULT 'new'
    CHECK (inquiry_status IN ('new', 'in_progress', 'responded', 'closed')),
  inquiry_assigned_to         INTEGER REFERENCES users (user_id) ON DELETE SET NULL,
  inquiry_response            TEXT,
  inquiry_responded_at        TIMESTAMPTZ,
  inquiry_ai_priority         VARCHAR(6) CHECK (inquiry_ai_priority IN ('low', 'medium', 'high')),
  inquiry_ai_draft_reply      TEXT,                                                    -- never sent until a person approves it
  inquiry_ai_reviewed_by      INTEGER REFERENCES users (user_id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS inquiries_status_idx  ON inquiries (inquiry_status, inquiry_submitted_at);
CREATE INDEX IF NOT EXISTS inquiries_contact_idx ON inquiries (contact_id);

-- ---- inquiry_pillars / inquiry_support_types: the tick-box lists on the form (one row per box ticked) --------------------
CREATE TABLE IF NOT EXISTS inquiry_pillars (
  inquiry_id   INTEGER     NOT NULL REFERENCES inquiries (inquiry_id) ON DELETE CASCADE,
  pillar_code  VARCHAR(30) NOT NULL REFERENCES pillars (pillar_code),
  PRIMARY KEY (inquiry_id, pillar_code)
);
CREATE TABLE IF NOT EXISTS inquiry_support_types (
  inquiry_id    INTEGER     NOT NULL REFERENCES inquiries (inquiry_id) ON DELETE CASCADE,
  support_type  VARCHAR(20) NOT NULL
    CHECK (support_type IN ('funding', 'student_projects', 'mentoring', 'expertise', 'in_kind')),
  PRIMARY KEY (inquiry_id, support_type)
);

-- ---- subscribers: the newsletter list --------------------------------------------------------------------------------
-- Unsubscribing sets subscriber_unsubscribed_at instead of deleting the row, so we can prove when consent was withdrawn.
CREATE TABLE IF NOT EXISTS subscribers (
  subscriber_id               INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  subscriber_email            VARCHAR(254) NOT NULL UNIQUE,     -- stored lowercase
  subscriber_subscribed_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
  subscriber_unsubscribed_at  TIMESTAMPTZ
);

-- =====================================================================================================================
-- Programs: projects (including SR&C-run businesses), schools and students
-- =====================================================================================================================

-- ---- projects --------------------------------------------------------------------------------------------------------
-- A project's pillar and town are foreign keys (3NF). SR&C's own businesses (the café, the farm) are projects in the
-- job_creation pillar; the field app's "businesses" list is those projects (docs/is402/data-model.md).
CREATE TABLE IF NOT EXISTS projects (
  project_id          INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  pillar_code         VARCHAR(30)  NOT NULL REFERENCES pillars (pillar_code),
  location_id         INTEGER      REFERENCES locations (location_id),
  project_name        VARCHAR(160) NOT NULL UNIQUE,
  project_status      VARCHAR(10)  NOT NULL DEFAULT 'planned'
    CHECK (project_status IN ('planned', 'active', 'paused', 'completed')),
  project_start_date  DATE,
  project_budget_usd  NUMERIC(12,2) CHECK (project_budget_usd >= 0)
);
CREATE INDEX IF NOT EXISTS projects_pillar_idx ON projects (pillar_code);

-- ---- schools and students ---------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS schools (
  school_id    INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  location_id  INTEGER      REFERENCES locations (location_id),
  school_name  VARCHAR(160) NOT NULL,
  UNIQUE (school_name, location_id)
);

-- Students are children: only staff ever see this table, and nothing in it is ever sent to an AI service.
CREATE TABLE IF NOT EXISTS students (
  student_id          INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  school_id           INTEGER     REFERENCES schools (school_id),
  student_first_name  VARCHAR(60) NOT NULL,
  student_last_name   VARCHAR(60),
  student_grade       VARCHAR(20),                    -- text on purpose: "Nursery", "3", "Form 7"
  student_guardian_name VARCHAR(120)
);

-- =====================================================================================================================
-- Field entries (from the offline phone app; contract in docs/field-api.md)
-- =====================================================================================================================

-- field_entry_client_id is the UUID the phone makes. UNIQUE is what makes a retried sync safe:
--   INSERT ... ON CONFLICT (field_entry_client_id) DO NOTHING, then select the row.
-- The pillar is NOT stored here: it depends on the project (that was the 3NF fix). The route checks that the pillar the
-- phone sends matches the project's pillar.
CREATE TABLE IF NOT EXISTS field_entries (
  field_entry_id                INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  field_entry_client_id         UUID        NOT NULL UNIQUE,
  project_id                    INTEGER     NOT NULL REFERENCES projects (project_id),
  location_id                   INTEGER     REFERENCES locations (location_id),
  student_id                    INTEGER     REFERENCES students (student_id) ON DELETE SET NULL,
  field_entry_type              VARCHAR(20) NOT NULL
    CHECK (field_entry_type IN ('visit', 'people_served', 'business_metrics', 'story')),
  field_entry_date              DATE        NOT NULL,
  field_entry_latitude          NUMERIC(8,5) CHECK (field_entry_latitude  BETWEEN -90  AND 90),     -- the phone's GPS, if any
  field_entry_longitude         NUMERIC(8,5) CHECK (field_entry_longitude BETWEEN -180 AND 180),
  field_entry_gps_accuracy_m    NUMERIC(8,1) CHECK (field_entry_gps_accuracy_m >= 0),
  field_entry_notes             TEXT,
  -- Consent (the brief: photos or a story need recorded consent with names; a child also needs a guardian's consent).
  field_entry_consent_recorded  BOOLEAN     NOT NULL DEFAULT FALSE,
  field_entry_consent_names     VARCHAR(300),
  field_entry_includes_child    BOOLEAN     NOT NULL DEFAULT FALSE,
  field_entry_guardian_consent  BOOLEAN     NOT NULL DEFAULT FALSE,
  field_entry_recorded_by       INTEGER     REFERENCES users (user_id) ON DELETE SET NULL,   -- from the session, never the phone
  field_entry_review_status     VARCHAR(12) NOT NULL DEFAULT 'pending'
    CHECK (field_entry_review_status IN ('pending', 'approved', 'rejected', 'not_required')),
  field_entry_reviewed_by       INTEGER     REFERENCES users (user_id) ON DELETE SET NULL,
  field_entry_reviewed_at       TIMESTAMPTZ,
  field_entry_captured_at       TIMESTAMPTZ NOT NULL,                  -- when it was recorded on the phone
  field_entry_synced_at         TIMESTAMPTZ NOT NULL DEFAULT now(),    -- when the server received it
  field_entry_device_id         VARCHAR(60),
  CHECK (NOT field_entry_includes_child OR field_entry_guardian_consent),
  CHECK (NOT field_entry_consent_recorded OR coalesce(field_entry_consent_names, '') <> '')
);
CREATE INDEX IF NOT EXISTS field_entries_review_idx  ON field_entries (field_entry_review_status, field_entry_date);
CREATE INDEX IF NOT EXISTS field_entries_project_idx ON field_entries (project_id);

-- ---- field_entry_metrics: one row per number on an entry (people served, revenue, ...) ---------------------------------
-- Public results are SUMs of these over APPROVED entries (src/lib/results.js).
CREATE TABLE IF NOT EXISTS field_entry_metrics (
  field_entry_id  INTEGER       NOT NULL REFERENCES field_entries (field_entry_id) ON DELETE CASCADE,
  metric_type     VARCHAR(40)   NOT NULL,          -- e.g. people_served, students_registered, revenue_sbd
  metric_value    NUMERIC(14,2) NOT NULL CHECK (metric_value >= 0),
  PRIMARY KEY (field_entry_id, metric_type)
);

-- ---- field_entry_photos: photos live in S3; the database keeps only the key ---------------------------------------------
CREATE TABLE IF NOT EXISTS field_entry_photos (
  photo_id         INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  field_entry_id   INTEGER      NOT NULL REFERENCES field_entries (field_entry_id) ON DELETE CASCADE,
  client_photo_id  UUID         NOT NULL UNIQUE,                 -- from the phone; makes a retried upload safe
  photo_s3_key     VARCHAR(300) NOT NULL UNIQUE,                 -- random name, never the phone's file name
  photo_bytes      INTEGER      NOT NULL CHECK (photo_bytes BETWEEN 1 AND 1048576),
  photo_uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS field_entry_photos_entry_idx ON field_entry_photos (field_entry_id);

-- ---- receipts: money spent during a field entry ------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS receipts (
  receipt_id          INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  field_entry_id      INTEGER       NOT NULL REFERENCES field_entries (field_entry_id) ON DELETE CASCADE,
  receipt_amount      NUMERIC(12,2) NOT NULL CHECK (receipt_amount > 0),
  receipt_currency    CHAR(3)       NOT NULL DEFAULT 'SBD' CHECK (receipt_currency IN ('SBD', 'USD', 'AUD', 'NZD')),
  receipt_vendor      VARCHAR(160),
  receipt_photo_s3_key VARCHAR(300)
);
CREATE INDEX IF NOT EXISTS receipts_entry_idx ON receipts (field_entry_id);

-- =====================================================================================================================
-- Content and giving
-- =====================================================================================================================

-- ---- stories: written by staff, published on the public site ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS stories (
  story_id                  INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  project_id                INTEGER      REFERENCES projects (project_id) ON DELETE SET NULL,
  story_title               VARCHAR(200) NOT NULL,
  story_body                TEXT         NOT NULL,
  story_status              VARCHAR(10)  NOT NULL DEFAULT 'draft' CHECK (story_status IN ('draft', 'published', 'archived')),
  story_author              INTEGER      REFERENCES users (user_id) ON DELETE SET NULL,
  story_published_at        TIMESTAMPTZ,
  story_featured_photo_s3_key VARCHAR(300),
  created_at                TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CHECK (story_status <> 'published' OR story_published_at IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS stories_status_idx ON stories (story_status, story_published_at DESC);

-- ---- donations: gifts from an organization (a person who gives is linked through their family trust or as "other") ----
CREATE TABLE IF NOT EXISTS donations (
  donation_id          INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  partner_org_id       INTEGER       NOT NULL REFERENCES partner_orgs (partner_org_id),
  project_id           INTEGER       REFERENCES projects (project_id) ON DELETE SET NULL,   -- empty = not designated
  donation_amount_usd  NUMERIC(12,2) NOT NULL CHECK (donation_amount_usd > 0),
  donation_date        DATE          NOT NULL
);
CREATE INDEX IF NOT EXISTS donations_partner_org_idx ON donations (partner_org_id);
