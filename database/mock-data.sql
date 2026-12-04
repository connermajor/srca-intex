-- =====================================================================================================================
-- database/mock-data.sql: fictional demo data that makes the LIVE site look lived-in for grading and the presentations.
--
-- WHY A SECOND FILE: database/sample-data.sql is for an EMPTY local database (it stops if any organization exists) and points
-- its photos at placeholder files that only exist on a developer's computer. This file is the production-safe version:
--   * SAFE TO RUN TWICE. Field entries carry FIXED client-generated UUIDs (all start with de300000-2026-4c00-8000-), and every
--     other row is matched on its natural key (an email, a name) with ON CONFLICT DO NOTHING or NOT EXISTS, so a second run adds nothing.
--   * REMOVABLE. database/mock-data-remove.sql deletes exactly these rows again (keyed on the fixed UUIDs and the keys below)
--     and leaves anything staff created by hand alone.
--   * Nothing fake about the RESULTS. The map, Our Businesses and the "recorded since November 30" numbers are still calculated by
--     the app from APPROVED entries (src/lib/results.js, map-data.js, businesses.js). Pending and rejected entries are here on purpose
--     so the review queue has work in it; they never count. No numbers are typed into any page.
--   * Every person is invented. Emails are example.org / example.com (reserved for examples), US phones use the fictional 555-01xx
--     range, and other phones are left empty. Consent is recorded for every person, and for every field entry that involves people.
--   * NO PHOTOS. There are no photos cleared for public use in S3, so no entry has one; the cards show without a picture.
--   * The staff accounts below have a password "hash" that matches no password, and two-step is off, so nobody can sign in as them.
--     They exist so entries have someone who recorded and reviewed them and CRM contacts have an owner.
--
-- HOW TO RUN IT (a person runs it; assistants never touch AWS). The database is private, so run it from a VPC CloudShell
-- (docs/DEPLOY.md, "Demo data on the live site"). Use the website's own least-privilege account; it may insert and delete rows:
--   psql "host=<db address> port=5432 dbname=srca user=srca_app_role sslmode=require" -v ON_ERROR_STOP=1 -f mock-data.sql
-- On a local database instead:   node --env-file=.env scripts/mock-data.js load
-- To take it all out again:       psql ... -f mock-data-remove.sql      or   node --env-file=.env scripts/mock-data.js remove
--
-- Matches the schema in database/schema.sql and db/migrations/001 to 005. Metric codes are the ones the field app sends
-- (src/lib/field-entry.js METRICS_BY_TYPE). It is one transaction: if anything fails, nothing is added.
-- =====================================================================================================================
BEGIN;

-- ---- Staff (fictional; cannot sign in) -------------------------------------------------------------------------------
INSERT INTO users (user_email, user_password, user_first_name, user_last_name, user_role) VALUES
  ('ellen.ramo@example.org',    '$2b$10$mock.data.account.cannot.sign.in.xxxxxxxxxxxxxxxxxxxxxx', 'Ellen',  'Ramo',   'editor'),
  ('peter.hou@example.org',     '$2b$10$mock.data.account.cannot.sign.in.xxxxxxxxxxxxxxxxxxxxxx', 'Peter',  'Hou',    'editor'),
  ('joy.kabini@example.org',    '$2b$10$mock.data.account.cannot.sign.in.xxxxxxxxxxxxxxxxxxxxxx', 'Joy',    'Kabini', 'editor'),
  ('naomi.tura@example.org',    '$2b$10$mock.data.account.cannot.sign.in.xxxxxxxxxxxxxxxxxxxxxx', 'Naomi',  'Tura',   'editor'),
  ('samuel.riro@example.org',   '$2b$10$mock.data.account.cannot.sign.in.xxxxxxxxxxxxxxxxxxxxxx', 'Samuel', 'Riro',   'viewer')
ON CONFLICT (user_email) DO NOTHING;

-- ---- Places (approximate town centres; a place that already exists keeps its own position) ----------------------------
INSERT INTO locations (location_town, location_province, location_latitude, location_longitude) VALUES
  ('Honiara',  'Guadalcanal',      -9.43330, 159.95000),
  ('Tetere',   'Guadalcanal',      -9.41670, 160.23330),
  ('Visale',   'Guadalcanal',      -9.26500, 159.70500),
  ('Auki',     'Malaita',          -8.76760, 160.70340),
  ('Malu''u',  'Malaita',          -8.35500, 160.63900),
  ('Gizo',     'Western Province', -8.10300, 156.84190),
  ('Munda',    'Western Province', -8.32700, 157.26400),
  ('Kirakira', 'Makira-Ulawa',     -10.45400, 161.92000),
  ('Tulagi',   'Central',          -9.10300, 160.14900),
  ('Buala',    'Isabel',           -8.14500, 159.59000),
  ('Lata',     'Temotu',           -10.73800, 165.85700)
ON CONFLICT (location_town, location_province) DO NOTHING;

-- ---- Projects, including the two SR&C-owned businesses (job_creation pillar) ------------------------------------------
-- Lata's projects only have PENDING entries, so they stay off the public map until someone approves one (the map shows work done).
-- The Gizo bakery is "planned", so Our Businesses does not list it yet.
INSERT INTO projects (pillar_code, location_id, project_name, project_status, project_start_date, project_budget_usd, project_public_description)
SELECT p.pillar, l.location_id, p.name, p.status, p.start::date, p.budget, p.description
  FROM (VALUES
    ('education',         'Honiara',  'Guadalcanal', 'Honiara Fees and Uniforms',          'active',  '2025-09-01', 25000,
     'Pays school fees and buys uniforms and books for children whose families cannot afford them, from nursery through Form 7.'),
    ('education',         'Visale',   'Guadalcanal', 'Visale Classroom Books',             'active',  '2026-03-01',  9000,
     'Exercise books, readers and chalkboards for village primary schools on the northwest coast of Guadalcanal.'),
    ('education',         'Malu''u',  'Malaita',     'Malu''u Term Fees',                  'active',  '2025-06-01', 18000,
     'Keeps children in north Malaita in school by paying term fees the week registration opens.'),
    ('education',         'Buala',    'Isabel',      'Buala School Fees',                  'active',  '2026-02-01', 12000,
     'School fees for children on Isabel, paid directly to the school.'),
    ('basic_human_needs', 'Auki',     'Malaita',     'Auki Water and Sanitation Stations',  'active',  '2025-06-01', 60000,
     'Clean Water & Shelter: stations with a water tank, toilet, shower and sink, each looked after by a village committee.'),
    ('basic_human_needs', 'Tulagi',   'Central',     'Tulagi Rainwater Tanks',             'active',  '2026-05-01', 22000,
     'Clean Water & Shelter: rainwater tanks and guttering so families have safe water through the dry months.'),
    ('basic_human_needs', 'Kirakira', 'Makira-Ulawa','Kirakira Cyclone Roof Repairs',      'active',  '2026-03-15', 30000,
     'Clean Water & Shelter: new roofs for homes damaged by storms, finished before cyclone season.'),
    ('basic_human_needs', 'Munda',    'Western Province', 'Munda Wash Stations',           'active',  '2026-07-01', 35000,
     'Clean Water & Shelter: wash stations for families and a primary school near Munda.'),
    ('basic_human_needs', 'Lata',     'Temotu',      'Lata Water Tanks',                   'active',  '2026-11-01', 20000,
     'Clean Water & Shelter: water tanks for villages around Lata.'),
    ('job_creation',      'Honiara',  'Guadalcanal', 'SR&C Café and Shave Ice Shop',       'active',  '2026-09-01',  8000,
     'A café and shave ice shop run by the SR&C women''s team. It gives local people steady jobs, and its income helps fund SR&C''s programs.'),
    ('job_creation',      'Tetere',   'Guadalcanal', 'SR&C Farm and Gardens',              'active',  '2026-08-01', 12000,
     'Chickens, pigs and vegetables raised for local markets. Steady farm jobs first; the income helps fund SR&C''s programs.'),
    ('job_creation',      'Gizo',     'Western Province', 'Gizo Market Bakery',            'planned', '2027-03-01',  6000,
     'A small bakery planned for the Gizo market.')
  ) AS p (pillar, town, province, name, status, start, budget, description)
  JOIN locations l ON l.location_town = p.town AND l.location_province = p.province
ON CONFLICT (project_name) DO NOTHING;

-- ---- Field entries (fixed client UUIDs: a second run, like a retried sync, adds nothing) -------------------------------
-- Review status: most approved; six pending (the review queue); one rejected (recorded twice on two phones).
-- Consent: entries that involve people record who agreed (described by role here; the paper form holds the names). Entries with
-- children also record a guardian's consent. Site-only visits with nobody recorded need no consent and say so in the note.
INSERT INTO field_entries (field_entry_client_id, project_id, location_id, field_entry_type, field_entry_date, field_entry_notes,
                           field_entry_consent_recorded, field_entry_consent_names, field_entry_includes_child, field_entry_guardian_consent,
                           field_entry_recorded_by, field_entry_review_status, field_entry_reviewed_by, field_entry_reviewed_at,
                           field_entry_captured_at, field_entry_synced_at, field_entry_device_id)
SELECT e.uuid::uuid, p.project_id, p.location_id, e.type, e.day::date, e.notes,
       e.consent, e.names, e.child, e.child, rec.user_id, e.review,
       CASE WHEN e.reviewed IS NOT NULL THEN rev.user_id END, e.reviewed::timestamptz,
       e.captured::timestamptz, e.synced::timestamptz, e.device
  FROM (VALUES
    -- Honiara Fees and Uniforms
    ('de300000-2026-4c00-8000-000000000001', 'Honiara Fees and Uniforms', 'people_served', '2026-09-08', 'Term 3 fees paid for children at two primary schools',
     TRUE, 'Parents and guardians at registration', TRUE, 'ellen.ramo@example.org', 'approved', '2026-09-10 09:15+11', '2026-09-08 10:20+11', '2026-09-08 17:05+11', 'PHONE-21'),
    ('de300000-2026-4c00-8000-000000000002', 'Honiara Fees and Uniforms', 'people_served', '2026-10-13', 'Term 4 registration day',
     TRUE, 'Parents and guardians at registration', TRUE, 'ellen.ramo@example.org', 'approved', '2026-10-15 10:40+11', '2026-10-13 09:50+11', '2026-10-13 16:30+11', 'PHONE-21'),
    ('de300000-2026-4c00-8000-000000000003', 'Honiara Fees and Uniforms', 'visit',         '2026-11-04', 'Delivered uniforms and exercise books',
     TRUE, 'Head teacher', FALSE, 'ellen.ramo@example.org', 'approved', '2026-11-05 08:30+11', '2026-11-04 11:10+11', '2026-11-04 18:45+11', 'PHONE-21'),
    ('de300000-2026-4c00-8000-000000000004', 'Honiara Fees and Uniforms', 'people_served', '2026-12-01', 'Early registration for the 2027 school year',
     TRUE, 'Parents and guardians at registration', TRUE, 'ellen.ramo@example.org', 'approved', '2026-12-02 10:00+11', '2026-12-01 09:40+11', '2026-12-01 15:20+11', 'PHONE-21'),
    ('de300000-2026-4c00-8000-000000000005', 'Honiara Fees and Uniforms', 'story',         '2026-12-02', 'A guardian told how fee help kept two children in school this year',
     TRUE, 'Guardian (name on the paper consent form)', TRUE, 'ellen.ramo@example.org', 'pending', NULL, '2026-12-02 13:30+11', '2026-12-02 17:10+11', 'PHONE-21'),
    -- Visale Classroom Books
    ('de300000-2026-4c00-8000-000000000006', 'Visale Classroom Books', 'visit',         '2026-10-20', 'Checked which classrooms still need readers; no people recorded',
     FALSE, NULL, FALSE, 'ellen.ramo@example.org', 'approved', '2026-10-22 09:00+11', '2026-10-20 10:30+11', '2026-10-20 19:00+11', 'PHONE-21'),
    ('de300000-2026-4c00-8000-000000000007', 'Visale Classroom Books', 'people_served', '2026-11-17', 'Books and readers handed out in three classrooms',
     TRUE, 'Head teacher and school committee', TRUE, 'ellen.ramo@example.org', 'approved', '2026-11-18 14:20+11', '2026-11-17 12:00+11', '2026-11-17 18:30+11', 'PHONE-21'),
    ('de300000-2026-4c00-8000-000000000008', 'Visale Classroom Books', 'people_served', '2026-12-01', 'Chalkboards for the two youngest classes',
     TRUE, 'Class teachers', TRUE, 'ellen.ramo@example.org', 'approved', '2026-12-02 11:30+11', '2026-12-01 13:15+11', '2026-12-01 19:40+11', 'PHONE-21'),
    -- Malu'u Term Fees
    ('de300000-2026-4c00-8000-000000000009', 'Malu''u Term Fees', 'people_served', '2026-10-06', 'Term 4 fees paid on registration day',
     TRUE, 'Parents and guardians at registration', TRUE, 'peter.hou@example.org', 'approved', '2026-10-08 09:45+11', '2026-10-06 10:05+11', '2026-10-07 07:30+11', 'PHONE-22'),
    ('de300000-2026-4c00-8000-000000000010', 'Malu''u Term Fees', 'people_served', '2026-11-24', 'Late fees paid for children who missed registration',
     TRUE, 'Parents and guardians', TRUE, 'peter.hou@example.org', 'approved', '2026-11-26 10:10+11', '2026-11-24 11:40+11', '2026-11-25 08:15+11', 'PHONE-22'),
    ('de300000-2026-4c00-8000-000000000011', 'Malu''u Term Fees', 'visit',         '2026-12-02', 'Met the school board about 2027 registration dates',
     TRUE, 'School board chair', FALSE, 'peter.hou@example.org', 'pending', NULL, '2026-12-02 09:20+11', '2026-12-02 16:50+11', 'PHONE-22'),
    -- Buala School Fees
    ('de300000-2026-4c00-8000-000000000012', 'Buala School Fees', 'people_served', '2026-11-10', 'Fees paid for the new term',
     TRUE, 'Parents and guardians at registration', TRUE, 'peter.hou@example.org', 'approved', '2026-11-12 09:00+11', '2026-11-10 10:30+11', '2026-11-11 07:45+11', 'PHONE-22'),
    ('de300000-2026-4c00-8000-000000000013', 'Buala School Fees', 'visit',         '2026-11-26', 'Recorded twice on two phones; the other copy was kept',
     TRUE, 'Head teacher', FALSE, 'peter.hou@example.org', 'rejected', '2026-11-28 08:40+11', '2026-11-26 14:00+11', '2026-11-27 09:10+11', 'PHONE-23'),
    ('de300000-2026-4c00-8000-000000000014', 'Buala School Fees', 'people_served', '2026-12-02', 'Fees for children joining mid-term',
     TRUE, 'Parents and guardians', TRUE, 'peter.hou@example.org', 'approved', '2026-12-02 16:30+11', '2026-12-02 09:10+11', '2026-12-02 13:00+11', 'PHONE-22'),
    -- Lata Water Tanks (pending only: not on the public map yet)
    ('de300000-2026-4c00-8000-000000000015', 'Lata Water Tanks', 'visit',         '2026-12-01', 'Surveyed roofs for guttering',
     TRUE, 'Village chief', FALSE, 'peter.hou@example.org', 'pending', NULL, '2026-12-01 10:00+11', '2026-12-02 08:20+11', 'PHONE-23'),
    ('de300000-2026-4c00-8000-000000000016', 'Lata Water Tanks', 'people_served', '2026-12-01', 'First two tanks filled after rain',
     TRUE, 'Village chief and the families at each tank', TRUE, 'peter.hou@example.org', 'pending', NULL, '2026-12-01 15:30+11', '2026-12-02 08:20+11', 'PHONE-23'),
    -- Auki Water and Sanitation Stations
    ('de300000-2026-4c00-8000-000000000017', 'Auki Water and Sanitation Stations', 'visit',         '2026-09-15', 'Station committee training on tank cleaning',
     TRUE, 'Station committee members', FALSE, 'peter.hou@example.org', 'approved', '2026-09-17 09:30+11', '2026-09-15 13:00+11', '2026-09-16 07:10+11', 'PHONE-22'),
    ('de300000-2026-4c00-8000-000000000018', 'Auki Water and Sanitation Stations', 'people_served', '2026-10-02', 'Two new stations handed over to families',
     TRUE, 'Station committee chair', TRUE, 'peter.hou@example.org', 'approved', '2026-10-04 10:15+11', '2026-10-02 11:20+11', '2026-10-02 18:40+11', 'PHONE-22'),
    ('de300000-2026-4c00-8000-000000000019', 'Auki Water and Sanitation Stations', 'people_served', '2026-11-12', 'Station opened beside the community school',
     TRUE, 'Head teacher and station committee', TRUE, 'peter.hou@example.org', 'approved', '2026-11-14 09:50+11', '2026-11-12 10:45+11', '2026-11-12 17:30+11', 'PHONE-22'),
    ('de300000-2026-4c00-8000-000000000020', 'Auki Water and Sanitation Stations', 'visit',         '2026-11-28', 'Fixed a leaking tank; no people recorded',
     FALSE, NULL, FALSE, 'peter.hou@example.org', 'approved', '2026-11-30 08:20+11', '2026-11-28 14:10+11', '2026-11-29 07:50+11', 'PHONE-22'),
    ('de300000-2026-4c00-8000-000000000021', 'Auki Water and Sanitation Stations', 'people_served', '2026-12-02', 'Station handed over in a hillside village',
     TRUE, 'Village chief and station committee', TRUE, 'peter.hou@example.org', 'approved', '2026-12-02 17:45+11', '2026-12-02 09:30+11', '2026-12-02 15:10+11', 'PHONE-22'),
    -- Tulagi Rainwater Tanks
    ('de300000-2026-4c00-8000-000000000022', 'Tulagi Rainwater Tanks', 'visit',         '2026-10-27', 'Tank bases poured; no people recorded',
     FALSE, NULL, FALSE, 'ellen.ramo@example.org', 'approved', '2026-10-29 10:30+11', '2026-10-27 11:00+11', '2026-10-28 08:00+11', 'PHONE-21'),
    ('de300000-2026-4c00-8000-000000000023', 'Tulagi Rainwater Tanks', 'people_served', '2026-11-19', 'Four tanks connected to roofs',
     TRUE, 'Household heads at each tank', TRUE, 'ellen.ramo@example.org', 'approved', '2026-11-21 09:10+11', '2026-11-19 12:30+11', '2026-11-20 07:20+11', 'PHONE-21'),
    ('de300000-2026-4c00-8000-000000000024', 'Tulagi Rainwater Tanks', 'people_served', '2026-12-01', 'Two more tanks connected',
     TRUE, 'Household heads at each tank', TRUE, 'ellen.ramo@example.org', 'approved', '2026-12-02 14:00+11', '2026-12-01 10:50+11', '2026-12-01 18:15+11', 'PHONE-21'),
    -- Kirakira Cyclone Roof Repairs
    ('de300000-2026-4c00-8000-000000000025', 'Kirakira Cyclone Roof Repairs', 'people_served', '2026-10-15', 'Two homes re-roofed',
     TRUE, 'Homeowners', TRUE, 'peter.hou@example.org', 'approved', '2026-10-17 11:00+11', '2026-10-15 15:00+11', '2026-10-16 08:30+11', 'PHONE-23'),
    ('de300000-2026-4c00-8000-000000000026', 'Kirakira Cyclone Roof Repairs', 'people_served', '2026-11-20', 'Two more homes re-roofed before cyclone season',
     TRUE, 'Homeowners', TRUE, 'peter.hou@example.org', 'approved', '2026-11-22 10:30+11', '2026-11-20 14:20+11', '2026-11-21 07:40+11', 'PHONE-23'),
    ('de300000-2026-4c00-8000-000000000027', 'Kirakira Cyclone Roof Repairs', 'visit',         '2026-12-02', 'Measured a fifth roof; timber ordered',
     TRUE, 'Homeowner', FALSE, 'peter.hou@example.org', 'pending', NULL, '2026-12-02 10:00+11', '2026-12-02 18:30+11', 'PHONE-23'),
    -- Munda Wash Stations
    ('de300000-2026-4c00-8000-000000000028', 'Munda Wash Stations', 'visit',         '2026-11-03', 'Site chosen with the school committee',
     TRUE, 'School committee members', FALSE, 'ellen.ramo@example.org', 'approved', '2026-11-05 09:00+11', '2026-11-03 10:00+11', '2026-11-04 07:30+11', 'PHONE-24'),
    ('de300000-2026-4c00-8000-000000000029', 'Munda Wash Stations', 'people_served', '2026-11-25', 'First station opened at the primary school',
     TRUE, 'Head teacher and school committee', TRUE, 'ellen.ramo@example.org', 'approved', '2026-11-27 08:45+11', '2026-11-25 11:30+11', '2026-11-25 19:20+11', 'PHONE-24'),
    ('de300000-2026-4c00-8000-000000000030', 'Munda Wash Stations', 'story',         '2026-12-01', 'The caretaker described the first week of the new station',
     TRUE, 'Station caretaker', FALSE, 'ellen.ramo@example.org', 'approved', '2026-12-02 12:15+11', '2026-12-01 16:00+11', '2026-12-01 20:10+11', 'PHONE-24'),
    -- SR&C Café and Shave Ice Shop (monthly business figures)
    ('de300000-2026-4c00-8000-000000000031', 'SR&C Café and Shave Ice Shop', 'business_metrics', '2026-09-30', 'First month open',
     TRUE, 'Café team members', FALSE, 'naomi.tura@example.org', 'approved', '2026-10-02 09:00+11', '2026-09-30 17:30+11', '2026-09-30 18:00+11', 'TABLET-02'),
    ('de300000-2026-4c00-8000-000000000032', 'SR&C Café and Shave Ice Shop', 'business_metrics', '2026-10-31', 'October figures',
     TRUE, 'Café team members', FALSE, 'naomi.tura@example.org', 'approved', '2026-11-02 09:30+11', '2026-10-31 17:45+11', '2026-10-31 18:10+11', 'TABLET-02'),
    ('de300000-2026-4c00-8000-000000000033', 'SR&C Café and Shave Ice Shop', 'business_metrics', '2026-11-30', 'November figures',
     TRUE, 'Café team members', FALSE, 'naomi.tura@example.org', 'approved', '2026-12-02 09:20+11', '2026-11-30 17:40+11', '2026-11-30 18:05+11', 'TABLET-02'),
    ('de300000-2026-4c00-8000-000000000034', 'SR&C Café and Shave Ice Shop', 'story',            '2026-11-21', 'The team on their busiest after-school afternoon so far',
     TRUE, 'Café team members', FALSE, 'naomi.tura@example.org', 'approved', '2026-11-23 10:00+11', '2026-11-21 16:30+11', '2026-11-21 18:00+11', 'TABLET-02'),
    ('de300000-2026-4c00-8000-000000000035', 'SR&C Café and Shave Ice Shop', 'visit',            '2026-12-02', 'Freezer serviced; no people recorded',
     FALSE, NULL, FALSE, 'naomi.tura@example.org', 'pending', NULL, '2026-12-02 11:00+11', '2026-12-02 11:05+11', 'TABLET-02'),
    -- SR&C Farm and Gardens (monthly business figures)
    ('de300000-2026-4c00-8000-000000000036', 'SR&C Farm and Gardens', 'business_metrics', '2026-08-31', 'First month: clearing and planting',
     TRUE, 'Farm crew members', FALSE, 'naomi.tura@example.org', 'approved', '2026-09-02 09:00+11', '2026-08-31 16:00+11', '2026-08-31 19:30+11', 'PHONE-25'),
    ('de300000-2026-4c00-8000-000000000037', 'SR&C Farm and Gardens', 'business_metrics', '2026-09-30', 'First egg sales at the Honiara market',
     TRUE, 'Farm crew members', FALSE, 'naomi.tura@example.org', 'approved', '2026-10-02 09:40+11', '2026-09-30 16:20+11', '2026-09-30 19:00+11', 'PHONE-25'),
    ('de300000-2026-4c00-8000-000000000038', 'SR&C Farm and Gardens', 'business_metrics', '2026-10-31', 'October figures',
     TRUE, 'Farm crew members', FALSE, 'naomi.tura@example.org', 'approved', '2026-11-02 10:10+11', '2026-10-31 16:10+11', '2026-10-31 19:15+11', 'PHONE-25'),
    ('de300000-2026-4c00-8000-000000000039', 'SR&C Farm and Gardens', 'business_metrics', '2026-11-30', 'November figures',
     TRUE, 'Farm crew members', FALSE, 'naomi.tura@example.org', 'approved', '2026-12-02 09:50+11', '2026-11-30 16:30+11', '2026-11-30 19:40+11', 'PHONE-25'),
    ('de300000-2026-4c00-8000-000000000040', 'SR&C Farm and Gardens', 'visit',            '2026-11-12', 'Delivered day-old chicks and feed; no people recorded',
     FALSE, NULL, FALSE, 'naomi.tura@example.org', 'approved', '2026-11-13 09:00+11', '2026-11-12 08:30+11', '2026-11-12 18:00+11', 'PHONE-25')
  ) AS e (uuid, project, type, day, notes, consent, names, child, recorder, review, reviewed, captured, synced, device)
  JOIN projects p ON p.project_name = e.project
  JOIN users rec ON rec.user_email = e.recorder
  JOIN users rev ON rev.user_email = 'joy.kabini@example.org'
ON CONFLICT (field_entry_client_id) DO NOTHING;

-- The numbers on each entry (the field app's metric codes). Business figures are monthly snapshots; the public pages show the latest.
INSERT INTO field_entry_metrics (field_entry_id, metric_type, metric_value)
SELECT f.field_entry_id, m.metric, m.value
  FROM (VALUES
    ('de300000-2026-4c00-8000-000000000001', 'people_served', 24), ('de300000-2026-4c00-8000-000000000002', 'people_served', 31),
    ('de300000-2026-4c00-8000-000000000004', 'people_served', 18), ('de300000-2026-4c00-8000-000000000007', 'people_served', 46),
    ('de300000-2026-4c00-8000-000000000008', 'people_served', 12), ('de300000-2026-4c00-8000-000000000009', 'people_served', 22),
    ('de300000-2026-4c00-8000-000000000010', 'people_served', 15), ('de300000-2026-4c00-8000-000000000012', 'people_served', 19),
    ('de300000-2026-4c00-8000-000000000014', 'people_served',  9), ('de300000-2026-4c00-8000-000000000016', 'people_served', 60),
    ('de300000-2026-4c00-8000-000000000018', 'people_served', 85), ('de300000-2026-4c00-8000-000000000019', 'people_served', 64),
    ('de300000-2026-4c00-8000-000000000021', 'people_served', 38), ('de300000-2026-4c00-8000-000000000023', 'people_served', 52),
    ('de300000-2026-4c00-8000-000000000024', 'people_served', 27), ('de300000-2026-4c00-8000-000000000025', 'people_served', 14),
    ('de300000-2026-4c00-8000-000000000026', 'people_served', 11), ('de300000-2026-4c00-8000-000000000029', 'people_served', 40),
    ('de300000-2026-4c00-8000-000000000031', 'employees', 4), ('de300000-2026-4c00-8000-000000000031', 'hours', 520), ('de300000-2026-4c00-8000-000000000031', 'monthly_revenue', 6200),
    ('de300000-2026-4c00-8000-000000000032', 'employees', 5), ('de300000-2026-4c00-8000-000000000032', 'hours', 690), ('de300000-2026-4c00-8000-000000000032', 'monthly_revenue', 9400),
    ('de300000-2026-4c00-8000-000000000033', 'employees', 6), ('de300000-2026-4c00-8000-000000000033', 'hours', 810), ('de300000-2026-4c00-8000-000000000033', 'monthly_revenue', 12850),
    ('de300000-2026-4c00-8000-000000000036', 'employees', 3), ('de300000-2026-4c00-8000-000000000036', 'hours', 410), ('de300000-2026-4c00-8000-000000000036', 'monthly_revenue', 1900),
    ('de300000-2026-4c00-8000-000000000037', 'employees', 4), ('de300000-2026-4c00-8000-000000000037', 'hours', 560), ('de300000-2026-4c00-8000-000000000037', 'monthly_revenue', 3150),
    ('de300000-2026-4c00-8000-000000000038', 'employees', 5), ('de300000-2026-4c00-8000-000000000038', 'hours', 700), ('de300000-2026-4c00-8000-000000000038', 'monthly_revenue', 4600),
    ('de300000-2026-4c00-8000-000000000039', 'employees', 6), ('de300000-2026-4c00-8000-000000000039', 'hours', 760), ('de300000-2026-4c00-8000-000000000039', 'monthly_revenue', 5250)
  ) AS m (uuid, metric, value)
  JOIN field_entries f ON f.field_entry_client_id = m.uuid::uuid
ON CONFLICT (field_entry_id, metric_type) DO NOTHING;

-- Receipts for money spent on a few visits (no receipt photos).
INSERT INTO receipts (field_entry_id, receipt_amount, receipt_currency, receipt_vendor)
SELECT f.field_entry_id, r.amount, 'SBD', r.vendor
  FROM (VALUES
    ('de300000-2026-4c00-8000-000000000003', 1450, 'Stationery and uniform supplier, Honiara'),
    ('de300000-2026-4c00-8000-000000000017',  820, 'Hardware store, Auki'),
    ('de300000-2026-4c00-8000-000000000022',  300, 'Boat transport, Tulagi'),
    ('de300000-2026-4c00-8000-000000000025', 2600, 'Timber yard, Kirakira'),
    ('de300000-2026-4c00-8000-000000000040', 1800, 'Feed and day-old chicks, Honiara')
  ) AS r (uuid, amount, vendor)
  JOIN field_entries f ON f.field_entry_client_id = r.uuid::uuid
 WHERE NOT EXISTS (SELECT 1 FROM receipts x WHERE x.field_entry_id = f.field_entry_id AND x.receipt_vendor = r.vendor AND x.receipt_amount = r.amount);

-- ---- Organizations (fictional) -----------------------------------------------------------------------------------------
INSERT INTO partner_orgs (partner_org_name, partner_org_type, partner_org_country, partner_org_website, partner_org_status, partner_org_notes) VALUES
  ('Coral Coast Foundation',              'foundation',   'Australia',       'https://example.org/coral-coast', 'prospect', '2027 grant round opens in February; funds water projects in Melanesia'),
  ('Harbour Light Family Trust',          'family_trust', 'United States',   NULL,                              'active',   'Gives each December; prefers school fees'),
  ('Cedar Ridge University Service Corps','university',   'United States',   'https://example.org/cedar-ridge', 'prospect', 'Student service trips in May and June'),
  ('Island Timber & Hardware',            'business',     'Solomon Islands', NULL,                              'active',   'Gives timber and roofing iron at cost for the Kirakira roofs'),
  ('Pacific Wells Network',               'ngo',          'New Zealand',     'https://example.org/pacific-wells', 'prospect', 'Shares training for village water committees'),
  ('Grace Chapel Mission Fund',           'church',       'United States',   NULL,                              'active',   'Chooses projects each spring')
ON CONFLICT (partner_org_name) DO NOTHING;

-- Gifts (by organization, as the schema records them).
INSERT INTO donations (partner_org_id, project_id, donation_amount_usd, donation_date)
SELECT o.partner_org_id, p.project_id, d.amount, d.day::date
  FROM (VALUES
    ('Harbour Light Family Trust', 'Honiara Fees and Uniforms',          5000, '2025-12-15'),
    ('Harbour Light Family Trust', 'Malu''u Term Fees',                  3000, '2026-11-20'),
    ('Island Timber & Hardware',   'Kirakira Cyclone Roof Repairs',      1200, '2026-10-01'),
    ('Grace Chapel Mission Fund',  'Auki Water and Sanitation Stations', 7500, '2026-04-18'),
    ('Grace Chapel Mission Fund',  'Munda Wash Stations',                4000, '2026-06-30')
  ) AS d (org, project, amount, day)
  JOIN partner_orgs o ON o.partner_org_name = d.org
  JOIN projects p ON p.project_name = d.project
 WHERE NOT EXISTS (SELECT 1 FROM donations x WHERE x.partner_org_id = o.partner_org_id AND x.project_id = p.project_id
                                              AND x.donation_date = d.day::date AND x.donation_amount_usd = d.amount);

-- ---- CRM contacts (fictional people) -----------------------------------------------------------------------------------
INSERT INTO contacts (partner_org_id, contact_first_name, contact_last_name, contact_email, contact_phone, contact_job_title,
                      contact_country_or_state, contact_type, contact_stage, contact_owner_id)
SELECT o.partner_org_id, c.first_name, c.last_name, c.email, c.phone, c.title, c.place, c.type, c.stage, u.user_id
  FROM (VALUES
    ('hannah.whitfield@example.org', 'Hannah',  'Whitfield', 'Coral Coast Foundation',               NULL,              'Grants Officer',      'Australia',              'partner',   'in_conversation', 'joy.kabini@example.org'),
    ('robert.haines@example.com',    'Robert',  'Haines',    'Harbour Light Family Trust',           '+1 801 555 0164', 'Trustee',             'United States: Utah',    'donor',     'partner_donor',   'joy.kabini@example.org'),
    ('kelsey.brandt@example.org',    'Kelsey',  'Brandt',    'Cedar Ridge University Service Corps', '+1 208 555 0137', 'Faculty Advisor',     'United States: Idaho',   'partner',   'contacted',       'ellen.ramo@example.org'),
    ('daniel.sore@example.com',      'Daniel',  'Sore',      'Island Timber & Hardware',             NULL,              'Store Manager',       'Solomon Islands',        'partner',   'partner_donor',   'peter.hou@example.org'),
    ('lucy.fenn@example.org',        'Lucy',    'Fenn',      'Pacific Wells Network',                NULL,              'Program Lead',        'New Zealand',            'partner',   'new',             'joy.kabini@example.org'),
    ('mark.ellison@example.com',     'Mark',    'Ellison',   'Grace Chapel Mission Fund',            '+1 480 555 0118', 'Missions Committee Chair', 'United States: Arizona', 'donor', 'partner_donor',   'joy.kabini@example.org'),
    ('olivia.grant@example.com',     'Olivia',  'Grant',     NULL,                                   '+1 385 555 0142', NULL,                  'United States: Utah',    'donor',     'partner_donor',   'joy.kabini@example.org'),
    ('ethan.brooks@example.com',     'Ethan',   'Brooks',    NULL,                                   '+1 801 555 0179', NULL,                  'United States: Utah',    'volunteer', 'contacted',       'ellen.ramo@example.org'),
    ('grace.teika@example.org',      'Grace',   'Teika',     NULL,                                   NULL,              NULL,                  'Solomon Islands',        'volunteer', 'in_conversation', 'ellen.ramo@example.org'),
    ('priya.nair@example.com',       'Priya',   'Nair',      NULL,                                   NULL,              NULL,                  'Canada',                 'donor',     'new',             NULL),
    ('tom.walsh@example.com',        'Tom',     'Walsh',     NULL,                                   NULL,              NULL,                  'United Kingdom',         'other',     'new',             NULL),
    ('megan.lowe@example.com',       'Megan',   'Lowe',      NULL,                                   '+1 916 555 0133', NULL,                  'United States: California', 'donor', 'closed',          'joy.kabini@example.org'),
    ('jacob.reyes@example.com',      'Jacob',   'Reyes',     NULL,                                   '+1 512 555 0156', NULL,                  'United States: Texas',   'volunteer', 'contacted',       'ellen.ramo@example.org')
  ) AS c (email, first_name, last_name, org, phone, title, place, type, stage, owner)
  LEFT JOIN partner_orgs o ON o.partner_org_name = c.org
  LEFT JOIN users u ON u.user_email = c.owner
ON CONFLICT (contact_email) DO NOTHING;

INSERT INTO contact_tags (contact_id, tag)
SELECT c.contact_id, t.tag
  FROM (VALUES
    ('hannah.whitfield@example.org', 'grant-2027'), ('hannah.whitfield@example.org', 'water'),
    ('robert.haines@example.com', 'school-fees'), ('robert.haines@example.com', 'year-end'),
    ('kelsey.brandt@example.org', 'student-group'), ('daniel.sore@example.com', 'in-kind'), ('daniel.sore@example.com', 'kirakira'),
    ('lucy.fenn@example.org', 'water'), ('mark.ellison@example.com', 'water'), ('olivia.grant@example.com', 'monthly-giver'),
    ('ethan.brooks@example.com', 'mentor'), ('grace.teika@example.org', 'honiara'), ('grace.teika@example.org', 'registration-days'),
    ('priya.nair@example.com', 'year-end'), ('jacob.reyes@example.com', 'youth-group')
  ) AS t (email, tag)
  JOIN contacts c ON c.contact_email = t.email
ON CONFLICT DO NOTHING;

-- Consent for every person: how and when they agreed. Megan later withdrew (a new row, never an edit).
INSERT INTO contact_consents (contact_id, consent_type, consent_given, consent_method, consent_note, consent_recorded_at, consent_recorded_by)
SELECT c.contact_id, k.type, k.given, k.method, k.note, k.at::timestamptz, u.user_id
  FROM (VALUES
    ('hannah.whitfield@example.org', 'contact',    TRUE,  'web_form',  'Get Involved form',                    '2026-11-18 10:12+10', NULL),
    ('robert.haines@example.com',    'contact',    TRUE,  'in_person', 'Met at a Salt Lake City fireside',     '2025-11-02 19:00-07', 'joy.kabini@example.org'),
    ('robert.haines@example.com',    'newsletter', TRUE,  'in_person', 'Signed the sign-up sheet',             '2025-11-02 19:00-07', 'joy.kabini@example.org'),
    ('kelsey.brandt@example.org',    'contact',    TRUE,  'web_form',  'Get Involved form',                    '2026-11-20 15:40-07', NULL),
    ('daniel.sore@example.com',      'contact',    TRUE,  'in_person', 'Agreed at the store in Honiara',       '2026-09-10 11:00+11', 'peter.hou@example.org'),
    ('lucy.fenn@example.org',        'contact',    TRUE,  'web_form',  'Get Involved form',                    '2026-12-01 09:05+13', NULL),
    ('mark.ellison@example.com',     'contact',    TRUE,  'web_form',  'Get Involved form',                    '2026-03-04 20:10-07', NULL),
    ('mark.ellison@example.com',     'newsletter', TRUE,  'web_form',  'Get Involved form',                    '2026-03-04 20:10-07', NULL),
    ('olivia.grant@example.com',     'contact',    TRUE,  'web_form',  'Get Involved form',                    '2026-05-12 08:30-06', NULL),
    ('olivia.grant@example.com',     'newsletter', TRUE,  'web_form',  'Get Involved form',                    '2026-05-12 08:30-06', NULL),
    ('ethan.brooks@example.com',     'contact',    TRUE,  'web_form',  'Get Involved form',                    '2026-11-25 21:15-07', NULL),
    ('grace.teika@example.org',      'contact',    TRUE,  'web_form',  'Get Involved form',                    '2026-11-19 12:00+11', NULL),
    ('grace.teika@example.org',      'newsletter', TRUE,  'messenger', 'Asked for the newsletter on Messenger', '2026-11-22 18:30+11', 'ellen.ramo@example.org'),
    ('priya.nair@example.com',       'contact',    TRUE,  'web_form',  'Get Involved form',                    '2026-12-02 07:45-05', NULL),
    ('priya.nair@example.com',       'newsletter', TRUE,  'web_form',  'Get Involved form',                    '2026-12-02 07:45-05', NULL),
    ('tom.walsh@example.com',        'contact',    TRUE,  'web_form',  'Get Involved form',                    '2026-11-24 13:20+00', NULL),
    ('megan.lowe@example.com',       'contact',    TRUE,  'phone',     'Called after a donation in July',      '2026-07-20 10:00-07', 'joy.kabini@example.org'),
    ('megan.lowe@example.com',       'newsletter', TRUE,  'phone',     NULL,                                   '2026-07-20 10:00-07', 'joy.kabini@example.org'),
    ('megan.lowe@example.com',       'contact',    FALSE, 'email',     'Asked not to be contacted again',      '2026-11-15 09:00-08', 'joy.kabini@example.org'),
    ('megan.lowe@example.com',       'newsletter', FALSE, 'email',     'Unsubscribed',                         '2026-11-15 09:00-08', 'joy.kabini@example.org'),
    ('jacob.reyes@example.com',      'contact',    TRUE,  'web_form',  'Get Involved form',                    '2026-10-09 17:30-05', NULL)
  ) AS k (email, type, given, method, note, at, recorder)
  JOIN contacts c ON c.contact_email = k.email
  LEFT JOIN users u ON u.user_email = k.recorder
 WHERE NOT EXISTS (SELECT 1 FROM contact_consents x WHERE x.contact_id = c.contact_id AND x.consent_type = k.type
                                                     AND x.consent_given = k.given AND x.consent_recorded_at = k.at::timestamptz);

INSERT INTO subscribers (subscriber_email, subscriber_subscribed_at, subscriber_unsubscribed_at) VALUES
  ('robert.haines@example.com', '2025-11-02', NULL),
  ('mark.ellison@example.com',  '2026-03-04', NULL),
  ('olivia.grant@example.com',  '2026-05-12', NULL),
  ('grace.teika@example.org',   '2026-11-22', NULL),
  ('priya.nair@example.com',    '2026-12-02', NULL),
  ('megan.lowe@example.com',    '2026-07-20', '2026-11-15')
ON CONFLICT (subscriber_email) DO NOTHING;

-- ---- Inquiries from the Get Involved form (consent to contact is required by the form and the table) ---------------------
INSERT INTO inquiries (contact_id, inquiry_type, inquiry_giving_range, inquiry_message, inquiry_newsletter_opt_in, inquiry_consent_to_contact,
                       inquiry_source_page, inquiry_submitted_at, inquiry_status, inquiry_assigned_to, inquiry_response, inquiry_responded_at)
SELECT c.contact_id, i.type, i.giving, i.message, i.newsletter, TRUE, '/get-involved', i.submitted::timestamptz, i.status,
       u.user_id, i.response, i.responded::timestamptz
  FROM (VALUES
    ('hannah.whitfield@example.org', 'funder',           NULL,         'Our foundation''s 2027 round funds clean water in Melanesia. Could you send results from your wash stations and a budget for next year?',
     FALSE, '2026-11-18 10:12+10', 'in_progress', 'joy.kabini@example.org', NULL, NULL),
    ('kelsey.brandt@example.org',    'university',       NULL,         'A team of eight students would like to help build rainwater tanks next May. Is that a good fit?',
     FALSE, '2026-11-20 15:40-07', 'responded',   'ellen.ramo@example.org', 'Thank you, Kelsey. May works well for Tulagi. Could we set up a call to plan the trip?', '2026-11-23 09:30+11'),
    ('lucy.fenn@example.org',        'other',            NULL,         'We run training for village water committees and would be glad to share our materials.',
     FALSE, '2026-12-01 09:05+13', 'new',         NULL, NULL, NULL),
    ('mark.ellison@example.com',     'donor',            '2500_10000', 'Our mission fund chooses projects each spring. We are interested in water projects.',
     TRUE,  '2026-03-04 20:10-07', 'responded',   'joy.kabini@example.org', 'Thank you, Mark. I have attached a short summary of the Auki stations and their costs.', '2026-03-06 10:00+11'),
    ('olivia.grant@example.com',     'donor',            'under_500',  'I would like to give a small amount every month toward school fees.',
     TRUE,  '2026-05-12 08:30-06', 'closed',      'joy.kabini@example.org', 'Thank you, Olivia. Here is how to set up a monthly gift.', '2026-05-13 09:10+11'),
    ('ethan.brooks@example.com',     'volunteer_mentor', NULL,         'I am a returned missionary and can mentor students online in English and maths.',
     FALSE, '2026-11-25 21:15-07', 'in_progress', 'ellen.ramo@example.org', NULL, NULL),
    ('grace.teika@example.org',      'volunteer_mentor', NULL,         'I live in Honiara and can help on registration days on Saturdays.',
     FALSE, '2026-11-19 12:00+11', 'responded',   'ellen.ramo@example.org', 'Thank you, Grace. Our next registration day is Saturday; can you come at 9?', '2026-11-20 08:45+11'),
    ('priya.nair@example.com',       'donor',            '2500_10000', 'I am thinking about a year-end gift for clean water. Which project needs it most?',
     TRUE,  '2026-12-02 07:45-05', 'new',         NULL, NULL, NULL),
    ('tom.walsh@example.com',        'other',            NULL,         'Do you accept donated laptops for schools?',
     FALSE, '2026-11-24 13:20+00', 'new',         NULL, NULL, NULL),
    ('jacob.reyes@example.com',      'volunteer_mentor', NULL,         'Our youth group wants to raise money for a wash station. How do we start?',
     FALSE, '2026-10-09 17:30-05', 'responded',   'ellen.ramo@example.org', 'Thank you, Jacob. A station costs about $600; here is a fundraising guide.', '2026-10-12 09:00+11')
  ) AS i (email, type, giving, message, newsletter, submitted, status, assignee, response, responded)
  JOIN contacts c ON c.contact_email = i.email
  LEFT JOIN users u ON u.user_email = i.assignee
 WHERE NOT EXISTS (SELECT 1 FROM inquiries x WHERE x.contact_id = c.contact_id AND x.inquiry_message = i.message);

INSERT INTO inquiry_pillars (inquiry_id, pillar_code)
SELECT q.inquiry_id, p.pillar
  FROM (VALUES ('hannah.whitfield@example.org', 'basic_human_needs'), ('kelsey.brandt@example.org', 'basic_human_needs'),
               ('lucy.fenn@example.org', 'basic_human_needs'), ('mark.ellison@example.com', 'basic_human_needs'),
               ('olivia.grant@example.com', 'education'), ('ethan.brooks@example.com', 'education'), ('grace.teika@example.org', 'education'),
               ('priya.nair@example.com', 'basic_human_needs'), ('tom.walsh@example.com', 'education'), ('jacob.reyes@example.com', 'basic_human_needs'))
    AS p (email, pillar)
  JOIN contacts c ON c.contact_email = p.email JOIN inquiries q ON q.contact_id = c.contact_id
ON CONFLICT DO NOTHING;

INSERT INTO inquiry_support_types (inquiry_id, support_type)
SELECT q.inquiry_id, s.support
  FROM (VALUES ('hannah.whitfield@example.org', 'funding'), ('kelsey.brandt@example.org', 'student_projects'), ('lucy.fenn@example.org', 'expertise'),
               ('mark.ellison@example.com', 'funding'), ('olivia.grant@example.com', 'funding'), ('ethan.brooks@example.com', 'mentoring'),
               ('grace.teika@example.org', 'expertise'), ('priya.nair@example.com', 'funding'), ('tom.walsh@example.com', 'in_kind'),
               ('jacob.reyes@example.com', 'funding'))
    AS s (email, support)
  JOIN contacts c ON c.contact_email = s.email JOIN inquiries q ON q.contact_id = c.contact_id
ON CONFLICT DO NOTHING;

-- Triage suggestions: made by the KEYWORD RULES (source 'rules'), not an AI service, and decided by a person where a decision is shown.
-- The three newest inquiries are still waiting for a person to decide, so the CRM's "needs triage" list has something in it.
INSERT INTO inquiry_triage (inquiry_id, suggested_type, suggested_pillar, suggested_owner, suggested_priority, suggested_reasoning, suggested_source,
                            suggested_at, chosen_type, chosen_pillar, chosen_owner, chosen_priority, decision, decided_by, decided_at)
SELECT q.inquiry_id, t.s_type, t.s_pillar, t.s_owner, t.s_priority, t.reason, 'rules', q.inquiry_submitted_at + interval '1 minute',
       t.c_type, t.c_pillar, t.c_owner, t.c_priority, t.decision, CASE WHEN t.decision IS NOT NULL THEN u.user_id END, t.decided::timestamptz
  FROM (VALUES
    ('hannah.whitfield@example.org', 'funder', 'basic_human_needs', 'fundraising', 'high', 'Keyword rules: "foundation", "funds", "clean water".',
     'funder', 'basic_human_needs', 'fundraising', 'high', 'accepted', '2026-11-19 09:00+11'),
    ('kelsey.brandt@example.org', 'volunteer_mentor', 'basic_human_needs', 'volunteers', 'medium', 'Keyword rules: "help build", "students".',
     'university', 'basic_human_needs', 'partnerships', 'medium', 'overridden', '2026-11-21 10:30+11'),
    ('ethan.brooks@example.com', 'volunteer_mentor', 'education', 'volunteers', 'medium', 'Keyword rules: "mentor", "students".',
     'volunteer_mentor', 'education', 'volunteers', 'medium', 'accepted', '2026-11-26 15:00+11'),
    ('grace.teika@example.org', 'volunteer_mentor', 'education', 'volunteers', 'low', 'Keyword rules: "help", "registration".',
     'volunteer_mentor', 'education', 'volunteers', 'medium', 'overridden', '2026-11-19 16:20+11'),
    ('lucy.fenn@example.org', 'other', 'basic_human_needs', 'general', 'medium', 'Keyword rules: "water committees", "training".',
     NULL, NULL, NULL, NULL, NULL, NULL),
    ('priya.nair@example.com', 'donor', 'basic_human_needs', 'fundraising', 'high', 'Keyword rules: "gift", "clean water"; a giving range was chosen.',
     NULL, NULL, NULL, NULL, NULL, NULL),
    ('tom.walsh@example.com', 'other', 'education', 'general', 'low', 'Keyword rules: "donated", "schools".',
     NULL, NULL, NULL, NULL, NULL, NULL)
  ) AS t (email, s_type, s_pillar, s_owner, s_priority, reason, c_type, c_pillar, c_owner, c_priority, decision, decided)
  JOIN contacts c ON c.contact_email = t.email JOIN inquiries q ON q.contact_id = c.contact_id
  JOIN users u ON u.user_email = 'joy.kabini@example.org'
ON CONFLICT (inquiry_id) DO NOTHING;

-- ---- The relationship timeline. Dates count back from the day this is loaded, so follow-ups are late, due today and coming up. --
INSERT INTO interactions (contact_id, interaction_type, interaction_date, interaction_staff_id, interaction_summary, interaction_follow_up_date, interaction_follow_up_done)
SELECT c.contact_id, i.type, current_date - i.days_ago, u.user_id, i.summary, current_date + i.follow_in, i.done
  FROM (VALUES
    ('hannah.whitfield@example.org', 'email',     14, 'joy.kabini@example.org',  'Thanked her for the inquiry; asked when the 2027 round opens.', NULL, FALSE),
    ('hannah.whitfield@example.org', 'call',       6, 'joy.kabini@example.org',  'Intro call. The round opens in February; they want station results and a budget.', 2, FALSE),
    ('robert.haines@example.com',    'meeting',   45, 'joy.kabini@example.org',  'Lunch in Salt Lake City. The trust plans its usual December gift for school fees.', NULL, FALSE),
    ('robert.haines@example.com',    'email',     13, 'joy.kabini@example.org',  'Sent the Malu''u term fee report. Gift received; thank-you letter sent.', NULL, FALSE),
    ('kelsey.brandt@example.org',    'email',     10, 'ellen.ramo@example.org',  'Replied that May works for Tulagi; offered a planning call.', NULL, FALSE),
    ('kelsey.brandt@example.org',    'note',       3, 'ellen.ramo@example.org',  'Waiting for her to confirm the student group size and dates.', -1, FALSE),
    ('daniel.sore@example.com',      'meeting',   70, 'peter.hou@example.org',   'Agreed to sell timber and roofing iron at cost for the Kirakira roofs.', NULL, FALSE),
    ('daniel.sore@example.com',      'messenger',  5, 'peter.hou@example.org',   'Asked about stock for a fifth roof; he will check the next shipment.', 4, FALSE),
    ('lucy.fenn@example.org',        'note',       1, NULL,                      'New inquiry about training materials for water committees. Needs triage.', 3, FALSE),
    ('mark.ellison@example.com',     'email',    270, 'joy.kabini@example.org',  'Sent the Auki station summary and costs.', NULL, FALSE),
    ('mark.ellison@example.com',     'call',      20, 'joy.kabini@example.org',  'Thanked the committee for the Munda gift; they will choose spring projects in March.', 90, FALSE),
    ('olivia.grant@example.com',     'email',     30, 'joy.kabini@example.org',  'Thanked her for six months of monthly giving; sent the school fees update.', NULL, FALSE),
    ('ethan.brooks@example.com',     'call',       7, 'ellen.ramo@example.org',  'Talked about online maths mentoring; sent the volunteer guidelines.', 0, FALSE),
    ('grace.teika@example.org',      'messenger', 13, 'ellen.ramo@example.org',  'Confirmed she can help at Saturday registration days.', NULL, FALSE),
    ('grace.teika@example.org',      'meeting',    4, 'ellen.ramo@example.org',  'Helped at registration day in Honiara. Interested in coordinating volunteers.', 5, FALSE),
    ('priya.nair@example.com',       'note',       0, NULL,                      'New inquiry about a year-end gift for clean water. Needs triage.', 1, FALSE),
    ('tom.walsh@example.com',        'note',       8, NULL,                      'Asked about donated laptops. Check whether the schools have power and storage first.', -3, FALSE),
    ('megan.lowe@example.com',       'call',     135, 'joy.kabini@example.org',  'Thanked her for the July gift.', NULL, FALSE),
    ('megan.lowe@example.com',       'note',      18, 'joy.kabini@example.org',  'Asked not to be contacted again. Consent withdrawn; stage set to Closed.', NULL, FALSE),
    ('jacob.reyes@example.com',      'email',     52, 'ellen.ramo@example.org',  'Sent the fundraising guide for a wash station.', 30, TRUE),
    ('jacob.reyes@example.com',      'call',      15, 'ellen.ramo@example.org',  'The youth group has raised about half; they plan a car wash in January.', 45, FALSE)
  ) AS i (email, type, days_ago, staff, summary, follow_in, done)
  JOIN contacts c ON c.contact_email = i.email
  LEFT JOIN users u ON u.user_email = i.staff
 WHERE NOT EXISTS (SELECT 1 FROM interactions x WHERE x.contact_id = c.contact_id AND x.interaction_summary = i.summary);

-- ---- Audit log: an honest record that demo data was loaded (who ran it is the database account) -------------------------
INSERT INTO audit_log (actor_email, action, detail)
VALUES (left(current_user::text, 254), 'mock_data_load', 'database/mock-data.sql: fictional demo rows added or already present (field entries de300000-2026-4c00-8000-...)');

COMMIT;
