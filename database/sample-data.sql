-- =====================================================================================================
-- database/sample-data.sql: made-up rows for local testing and the IS 402 demo. NEVER run this in production.
--
-- The app does not run this file. Load it by hand into a LOCAL database after the app has started once (so the tables
-- exist):   psql "$DATABASE_URL" -f database/sample-data.sql
--
-- These are the sample rows from the 3NF tab of the design sheet. Every person and email is invented (example.org/.com).
-- The sample staff accounts have a hash that matches no password, so nobody can sign in as them.
-- It refuses to run twice: if any partner organization exists, it stops and changes nothing.
-- =====================================================================================================
BEGIN;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM partner_orgs) THEN
    RAISE EXCEPTION 'Sample data not loaded: partner_orgs already has rows. Use an empty local database.';
  END IF;
END $$;

-- Staff (password hashes deliberately invalid)
INSERT INTO users (user_email, user_password, user_first_name, user_last_name, user_role) VALUES
  ('mary.tagini@example.org', '$2b$10$sample.account.cannot.sign.in.xxxxxxxxxxxxxxxxxxxxxx', 'Mary',  'Tagini', 'admin'),
  ('john.kele@example.org',   '$2b$10$sample.account.cannot.sign.in.xxxxxxxxxxxxxxxxxxxxxx', 'John',  'Kele',   'editor'),
  ('grace.fiu@example.org',   '$2b$10$sample.account.cannot.sign.in.xxxxxxxxxxxxxxxxxxxxxx', 'Grace', 'Fiu',    'editor')
ON CONFLICT (user_email) DO NOTHING;

INSERT INTO locations (location_town, location_province, location_latitude, location_longitude) VALUES
  ('Honiara', 'Guadalcanal',      -9.43330, 159.95000),
  ('Auki',    'Malaita',          -8.76760, 160.70340),
  ('Gizo',    'Western Province', -8.10300, 156.84190)
ON CONFLICT (location_town, location_province) DO NOTHING;

INSERT INTO partner_orgs (partner_org_name, partner_org_type, partner_org_country, partner_org_website, partner_org_status, partner_org_notes) VALUES
  ('World Vision Solomon Islands', 'ngo',          'Solomon Islands', 'https://www.wvi.org/solomon-islands', 'active',   'Named as a possible partner at kickoff'),
  ('Pacific Hope Foundation',      'foundation',   'Australia',       'https://example.org/pacific-hope',    'prospect', 'Funds water projects in Melanesia'),
  ('Orchard Charities',            'foundation',   NULL,              NULL,                                  'active',   'Main funder with the founder''s family'),
  ('Morris Family Trust',          'family_trust', 'United States',   NULL,                                  'active',   NULL),
  ('BYU',                          'university',   'United States',   'https://www.byu.edu',                 'active',   'Source of student volunteers');

INSERT INTO contacts (partner_org_id, contact_first_name, contact_last_name, contact_email, contact_phone, contact_job_title, contact_country_or_state)
SELECT o.partner_org_id, c.first_name, c.last_name, c.email, c.phone, c.title, c.place
  FROM (VALUES
    ('World Vision Solomon Islands', 'Sarah', 'Pita',   'sarah.pita@example.org',   '+677 7491023',    'Program Manager',                'Solomon Islands'),
    ('Pacific Hope Foundation',      'Anna',  'Lee',    'anna.lee@example.org',     '+61 2 5550 1234', NULL,                             'Australia'),
    ('BYU',                          'Tyler', 'Hansen', 'tyler.hansen@example.com', '+1 801 555 0142', 'BYU, Information Systems',       'United States: Utah'),
    ('Morris Family Trust',          'David', 'Morris', 'david.morris@example.com', '+1 435 555 0187', 'Trustee',                        'United States: Utah')
  ) AS c (org, first_name, last_name, email, phone, title, place)
  JOIN partner_orgs o ON o.partner_org_name = c.org;

-- Inquiries (codes from src/lib/inquiry.js)
INSERT INTO inquiries (contact_id, inquiry_type, inquiry_giving_range, inquiry_message, inquiry_newsletter_opt_in, inquiry_consent_to_contact,
                       inquiry_source_page, inquiry_submitted_at, inquiry_status, inquiry_assigned_to, inquiry_response, inquiry_responded_at,
                       inquiry_ai_priority, inquiry_ai_draft_reply, inquiry_ai_reviewed_by)
SELECT c.contact_id, i.type, i.giving, i.message, i.newsletter, TRUE, i.page, i.submitted::timestamptz, i.status,
       u.user_id, i.response, i.responded::timestamptz, i.priority, i.draft, CASE WHEN i.reviewed THEN u.user_id END
  FROM (VALUES
    ('sarah.pita@example.org',   'other',            NULL,         'We would like to coordinate school registrations in Guadalcanal.', TRUE,  '/get-involved', '2026-11-23 14:02+11', 'responded',
     'Thanks Sarah. Could we meet Thursday to plan registrations?', '2026-11-24 09:30+11', 'high',   'Hi Sarah, thank you for reaching out about school registration in Guadalcanal.', TRUE),
    ('tyler.hansen@example.com', 'university',       NULL,         'Can students help build wash stations next summer?',               TRUE,  '/get-involved', '2026-11-28 21:10+11', 'new',
     NULL, NULL, 'medium', 'Hi Tyler, thanks for offering to help with wash stations.', FALSE),
    ('david.morris@example.com', 'donor',            '2500_10000', 'Interested in funding the shave ice pilot in Gizo.',               FALSE, '/get-involved', '2026-11-27 16:45+11', 'in_progress',
     NULL, NULL, 'high',   'Hi David, thank you for your interest in the Gizo pilot.', TRUE)
  ) AS i (email, type, giving, message, newsletter, page, submitted, status, response, responded, priority, draft, reviewed)
  JOIN contacts c ON c.contact_email = i.email
  JOIN users u ON u.user_email = 'mary.tagini@example.org';

INSERT INTO inquiry_pillars (inquiry_id, pillar_code)
SELECT q.inquiry_id, p.pillar FROM inquiries q JOIN contacts c USING (contact_id)
  JOIN (VALUES ('sarah.pita@example.org', 'education'), ('tyler.hansen@example.com', 'basic_human_needs'),
               ('david.morris@example.com', 'job_creation')) AS p (email, pillar) ON p.email = c.contact_email;

INSERT INTO inquiry_support_types (inquiry_id, support_type)
SELECT q.inquiry_id, s.support FROM inquiries q JOIN contacts c USING (contact_id)
  JOIN (VALUES ('sarah.pita@example.org', 'expertise'), ('tyler.hansen@example.com', 'student_projects'),
               ('david.morris@example.com', 'funding')) AS s (email, support) ON s.email = c.contact_email;

INSERT INTO subscribers (subscriber_email, subscriber_subscribed_at) VALUES
  ('sarah.pita@example.org',   '2026-11-23'),
  ('tyler.hansen@example.com', '2026-11-28'),
  ('lina.sasa@example.com',    '2026-11-15')
ON CONFLICT (subscriber_email) DO NOTHING;

-- Projects (the Gizo shave ice pilot is an SRCA business, so it is in the job_creation pillar)
INSERT INTO projects (pillar_code, location_id, project_name, project_status, project_start_date, project_budget_usd)
SELECT p.pillar, l.location_id, p.name, p.status, p.start::date, p.budget
  FROM (VALUES
    ('education',         'Honiara', 'Guadalcanal School Registration', 'active',  '2026-01-15', 40000),
    ('basic_human_needs', 'Auki',    'Auki Wash Stations',              'active',  '2025-06-01', 60000),
    ('job_creation',      'Gizo',    'Gizo Shave Ice Pilot',            'planned', '2027-02-01',  8000)
  ) AS p (pillar, town, name, status, start, budget)
  JOIN locations l ON l.location_town = p.town;

INSERT INTO schools (location_id, school_name)
SELECT location_id, 'Honiara Primary School' FROM locations WHERE location_town = 'Honiara';

INSERT INTO students (school_id, student_first_name, student_last_name, student_grade, student_guardian_name)
SELECT s.school_id, v.first_name, v.last_name, v.grade, v.guardian
  FROM (VALUES ('Mere', 'Tome', '3', 'Peter Tome'), ('Joseph', 'Kwaiga', '5', 'Ruth Kwaiga')) AS v (first_name, last_name, grade, guardian)
  CROSS JOIN schools s WHERE s.school_name = 'Honiara Primary School';

-- Field entries
INSERT INTO field_entries (field_entry_client_id, project_id, location_id, student_id, field_entry_type, field_entry_date, field_entry_notes,
                           field_entry_consent_recorded, field_entry_consent_names, field_entry_includes_child, field_entry_guardian_consent,
                           field_entry_recorded_by, field_entry_review_status, field_entry_reviewed_by, field_entry_reviewed_at,
                           field_entry_captured_at, field_entry_synced_at, field_entry_device_id)
SELECT e.uuid::uuid, p.project_id, p.location_id, st.student_id, e.type, e.day::date, e.notes,
       e.consent, e.names, e.child, e.guardian, rec.user_id, e.review, CASE WHEN e.reviewed IS NOT NULL THEN rev.user_id END,
       e.reviewed::timestamptz, e.captured::timestamptz, e.synced::timestamptz, e.device
  FROM (VALUES
    ('7f3c2a1e-4b9d-4e21-9a6f-1c2d3e4f5a01', 'Guadalcanal School Registration', 'Mere',   'people_served', '2026-11-24', 'Fees paid in cash',
     TRUE,  'Mere Tome and Peter Tome',     TRUE,  TRUE,  'john.kele@example.org',   'approved',     '2026-11-25 08:15+11', '2026-11-24 10:12+11', '2026-11-24 18:40+11', 'CHROMEBOOK-07'),
    ('b81e3c47-2f6a-4d10-8c3b-9e0f1a2b3c02', 'Guadalcanal School Registration', 'Joseph', 'people_served', '2026-11-24', 'Guardian paid half; balance due in December',
     TRUE,  'Joseph Kwaiga and Ruth Kwaiga', TRUE,  TRUE,  'john.kele@example.org',   'pending',      NULL,                  '2026-11-24 10:40+11', '2026-11-24 18:40+11', 'CHROMEBOOK-07'),
    ('c92f4d58-3a7b-4e2f-9d1c-0a1b2c3d4e03', 'Auki Wash Stations',              NULL,     'visit',         '2026-11-25', 'Replaced broken tap handle',
     TRUE,  'Station owner',                 FALSE, FALSE, 'grace.fiu@example.org',   'approved',     '2026-11-27 12:00+11', '2026-11-25 14:05+11', '2026-11-27 07:55+11', 'PHONE-12'),
    ('d03a5e69-4b8c-4f30-8e2d-1b2c3d4e5f04', 'Gizo Shave Ice Pilot',            NULL,     'visit',         '2026-11-27', 'Site photos only; no people',
     FALSE, NULL,                            FALSE, FALSE, 'mary.tagini@example.org', 'not_required', NULL,                  '2026-11-27 11:20+11', '2026-11-27 11:21+11', 'LAPTOP-01')
  ) AS e (uuid, project, student, type, day, notes, consent, names, child, guardian, recorder, review, reviewed, captured, synced, device)
  JOIN projects p ON p.project_name = e.project
  JOIN users rec ON rec.user_email = e.recorder
  JOIN users rev ON rev.user_email = 'mary.tagini@example.org'
  LEFT JOIN students st ON st.student_first_name = e.student;

INSERT INTO field_entry_metrics (field_entry_id, metric_type, metric_value)
SELECT f.field_entry_id, m.metric, m.value FROM field_entries f
  JOIN (VALUES ('7f3c2a1e-4b9d-4e21-9a6f-1c2d3e4f5a01', 'students_registered', 1), ('b81e3c47-2f6a-4d10-8c3b-9e0f1a2b3c02', 'students_registered', 1),
               ('c92f4d58-3a7b-4e2f-9d1c-0a1b2c3d4e03', 'stations_inspected', 1),  ('d03a5e69-4b8c-4f30-8e2d-1b2c3d4e5f04', 'vendor_sites_scouted', 2))
    AS m (uuid, metric, value) ON f.field_entry_client_id = m.uuid::uuid;

INSERT INTO field_entry_photos (field_entry_id, client_photo_id, photo_s3_key, photo_bytes)
SELECT f.field_entry_id, gen_random_uuid(), 'sample/' || f.field_entry_client_id || '.jpg', 150000 FROM field_entries f;

INSERT INTO receipts (field_entry_id, receipt_amount, receipt_currency, receipt_vendor, receipt_photo_s3_key)
SELECT f.field_entry_id, r.amount, 'SBD', r.vendor, 'sample/receipt-' || f.field_entry_id || '.jpg' FROM field_entries f
  JOIN (VALUES ('7f3c2a1e-4b9d-4e21-9a6f-1c2d3e4f5a01', 350, 'Honiara Primary School'), ('b81e3c47-2f6a-4d10-8c3b-9e0f1a2b3c02', 175, 'Honiara Primary School'),
               ('c92f4d58-3a7b-4e2f-9d1c-0a1b2c3d4e03', 820, 'Auki Hardware'),          ('d03a5e69-4b8c-4f30-8e2d-1b2c3d4e5f04', 150, 'Gizo Boat Transport'))
    AS r (uuid, amount, vendor) ON f.field_entry_client_id = r.uuid::uuid;

INSERT INTO stories (project_id, story_title, story_body, story_status, story_author, story_published_at, story_featured_photo_s3_key)
SELECT p.project_id, s.title, s.body, s.status, u.user_id, s.published::timestamptz, s.photo
  FROM (VALUES
    ('Guadalcanal School Registration', 'Twelve new students enrolled in Honiara', 'Field officers registered twelve children for the new term.', 'published', '2026-11-20', 'sample/st001.jpg'),
    ('Auki Wash Stations',              'New wash station opens in Auki',          'A new station now serves about 300 students at Auki Community School.', 'published', '2026-11-18', 'sample/st002.jpg'),
    ('Gizo Shave Ice Pilot',            'Shave ice pilot planned for Gizo',        'A small shave ice stand will give local youth their first paid jobs.', 'draft', NULL, 'sample/st003.jpg')
  ) AS s (project, title, body, status, published, photo)
  JOIN projects p ON p.project_name = s.project
  JOIN users u ON u.user_email = 'mary.tagini@example.org';

INSERT INTO donations (partner_org_id, project_id, donation_amount_usd, donation_date)
SELECT o.partner_org_id, p.project_id, d.amount, d.day::date
  FROM (VALUES ('Orchard Charities', 'Guadalcanal School Registration', 5000, '2026-11-10'),
               ('Orchard Charities', 'Auki Wash Stations', 12000, '2026-10-05'),
               ('Morris Family Trust', 'Gizo Shave Ice Pilot', 2500, '2026-11-28')) AS d (org, project, amount, day)
  JOIN partner_orgs o ON o.partner_org_name = d.org
  JOIN projects p ON p.project_name = d.project;

COMMIT;
