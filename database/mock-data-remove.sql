-- =====================================================================================================================
-- database/mock-data-remove.sql: takes out the fictional demo data that database/mock-data.sql added, and nothing else.
--
-- How it knows what is demo data:
--   * field entries: the fixed client UUIDs, which all start with de300000-2026-4c00-8000- (their numbers, receipts and photos go with them);
--   * everything else: the exact key mock-data.sql used PLUS a second value only the demo row has (a contact's name with its email,
--     a project's start date and budget with its name, a place's position with its town, a staff account's unusable password).
--     A row staff created by hand that happens to share a name is left alone.
--   * a demo project, organization or place that real records now point to (a field entry, a gift, a contact) is KEPT, so real
--     work is never lost. psql prints how many rows each step removed.
--
-- Run it the same way as mock-data.sql (a person runs it; assistants never touch AWS):
--   psql "host=<db address> port=5432 dbname=srca user=srca_app_role sslmode=require" -v ON_ERROR_STOP=1 -f mock-data-remove.sql
-- Locally:   node --env-file=.env scripts/mock-data.js remove
-- Safe to run twice: the second run removes nothing. It is one transaction: if anything fails, nothing is removed.
-- If you change the people, projects or places in mock-data.sql, change the lists here too (tests/mock-data.test.js checks they match).
-- =====================================================================================================================
BEGIN;

-- 1. Field entries (metrics, photos and receipts are deleted with them: ON DELETE CASCADE).
DELETE FROM field_entries WHERE field_entry_client_id::text LIKE 'de300000-2026-4c00-8000-%';

-- 2. CRM people: their inquiries first (inquiries do not cascade), then the contact (tags, consents and the timeline cascade).
DELETE FROM inquiries q USING contacts c
 WHERE q.contact_id = c.contact_id
   AND (c.contact_email, c.contact_first_name, c.contact_last_name) IN (
     ('hannah.whitfield@example.org', 'Hannah', 'Whitfield'), ('robert.haines@example.com', 'Robert', 'Haines'),
     ('kelsey.brandt@example.org', 'Kelsey', 'Brandt'),       ('daniel.sore@example.com', 'Daniel', 'Sore'),
     ('lucy.fenn@example.org', 'Lucy', 'Fenn'),               ('mark.ellison@example.com', 'Mark', 'Ellison'),
     ('olivia.grant@example.com', 'Olivia', 'Grant'),         ('ethan.brooks@example.com', 'Ethan', 'Brooks'),
     ('grace.teika@example.org', 'Grace', 'Teika'),           ('priya.nair@example.com', 'Priya', 'Nair'),
     ('tom.walsh@example.com', 'Tom', 'Walsh'),               ('megan.lowe@example.com', 'Megan', 'Lowe'),
     ('jacob.reyes@example.com', 'Jacob', 'Reyes'));

DELETE FROM contacts
 WHERE (contact_email, contact_first_name, contact_last_name) IN (
     ('hannah.whitfield@example.org', 'Hannah', 'Whitfield'), ('robert.haines@example.com', 'Robert', 'Haines'),
     ('kelsey.brandt@example.org', 'Kelsey', 'Brandt'),       ('daniel.sore@example.com', 'Daniel', 'Sore'),
     ('lucy.fenn@example.org', 'Lucy', 'Fenn'),               ('mark.ellison@example.com', 'Mark', 'Ellison'),
     ('olivia.grant@example.com', 'Olivia', 'Grant'),         ('ethan.brooks@example.com', 'Ethan', 'Brooks'),
     ('grace.teika@example.org', 'Grace', 'Teika'),           ('priya.nair@example.com', 'Priya', 'Nair'),
     ('tom.walsh@example.com', 'Tom', 'Walsh'),               ('megan.lowe@example.com', 'Megan', 'Lowe'),
     ('jacob.reyes@example.com', 'Jacob', 'Reyes'));

-- Newsletter rows for those fictional addresses (example.com / example.org can never be a real subscriber).
DELETE FROM subscribers
 WHERE subscriber_email IN ('robert.haines@example.com', 'mark.ellison@example.com', 'olivia.grant@example.com',
                            'grace.teika@example.org', 'priya.nair@example.com', 'megan.lowe@example.com');

-- 3. Gifts: only the five demo gifts (organization, project, date and amount all match).
DELETE FROM donations d USING partner_orgs o, projects p
 WHERE d.partner_org_id = o.partner_org_id AND d.project_id = p.project_id
   AND (o.partner_org_name, p.project_name, d.donation_date, d.donation_amount_usd) IN (
     ('Harbour Light Family Trust', 'Honiara Fees and Uniforms',          DATE '2025-12-15', 5000),
     ('Harbour Light Family Trust', 'Malu''u Term Fees',                  DATE '2026-11-20', 3000),
     ('Island Timber & Hardware',   'Kirakira Cyclone Roof Repairs',      DATE '2026-10-01', 1200),
     ('Grace Chapel Mission Fund',  'Auki Water and Sanitation Stations', DATE '2026-04-18', 7500),
     ('Grace Chapel Mission Fund',  'Munda Wash Stations',                DATE '2026-06-30', 4000));

-- 4. Projects: name, start date and budget all match, and nothing real points at them any more.
DELETE FROM projects p
 WHERE (p.project_name, p.project_start_date, p.project_budget_usd) IN (
     ('Honiara Fees and Uniforms',          DATE '2025-09-01', 25000), ('Visale Classroom Books',        DATE '2026-03-01',  9000),
     ('Malu''u Term Fees',                  DATE '2025-06-01', 18000), ('Buala School Fees',             DATE '2026-02-01', 12000),
     ('Auki Water and Sanitation Stations', DATE '2025-06-01', 60000), ('Tulagi Rainwater Tanks',        DATE '2026-05-01', 22000),
     ('Kirakira Cyclone Roof Repairs',      DATE '2026-03-15', 30000), ('Munda Wash Stations',           DATE '2026-07-01', 35000),
     ('Lata Water Tanks',                   DATE '2026-11-01', 20000), ('SR&C Café and Shave Ice Shop',  DATE '2026-09-01',  8000),
     ('SR&C Farm and Gardens',              DATE '2026-08-01', 12000), ('Gizo Market Bakery',            DATE '2027-03-01',  6000))
   AND NOT EXISTS (SELECT 1 FROM field_entries f WHERE f.project_id = p.project_id)
   AND NOT EXISTS (SELECT 1 FROM donations d WHERE d.project_id = p.project_id)
   AND NOT EXISTS (SELECT 1 FROM stories s WHERE s.project_id = p.project_id);

-- 5. Organizations: name, type and country match, and no contact or gift is linked to them any more.
DELETE FROM partner_orgs o
 WHERE (o.partner_org_name, o.partner_org_type, o.partner_org_country) IN (
     ('Coral Coast Foundation', 'foundation', 'Australia'),        ('Harbour Light Family Trust', 'family_trust', 'United States'),
     ('Cedar Ridge University Service Corps', 'university', 'United States'), ('Island Timber & Hardware', 'business', 'Solomon Islands'),
     ('Pacific Wells Network', 'ngo', 'New Zealand'),              ('Grace Chapel Mission Fund', 'church', 'United States'))
   AND NOT EXISTS (SELECT 1 FROM contacts c WHERE c.partner_org_id = o.partner_org_id)
   AND NOT EXISTS (SELECT 1 FROM donations d WHERE d.partner_org_id = o.partner_org_id);

-- 6. Places: town, province AND the exact position match, and no project, field entry or school uses them.
--    (A place staff added by hand, or moved on the map, has a different position and stays.)
DELETE FROM locations l
 WHERE (l.location_town, l.location_province, l.location_latitude, l.location_longitude) IN (
     ('Honiara', 'Guadalcanal', -9.43330, 159.95000), ('Tetere', 'Guadalcanal', -9.41670, 160.23330),
     ('Visale', 'Guadalcanal', -9.26500, 159.70500),  ('Auki', 'Malaita', -8.76760, 160.70340),
     ('Malu''u', 'Malaita', -8.35500, 160.63900),     ('Gizo', 'Western Province', -8.10300, 156.84190),
     ('Munda', 'Western Province', -8.32700, 157.26400), ('Kirakira', 'Makira-Ulawa', -10.45400, 161.92000),
     ('Tulagi', 'Central', -9.10300, 160.14900),      ('Buala', 'Isabel', -8.14500, 159.59000),
     ('Lata', 'Temotu', -10.73800, 165.85700))
   AND NOT EXISTS (SELECT 1 FROM projects p WHERE p.location_id = l.location_id)
   AND NOT EXISTS (SELECT 1 FROM field_entries f WHERE f.location_id = l.location_id)
   AND NOT EXISTS (SELECT 1 FROM schools s WHERE s.location_id = l.location_id);

-- 7. The fictional staff accounts: the email AND the unusable password must both match. Anything they "did" keeps its row
--    (every reference to users is ON DELETE SET NULL).
DELETE FROM users
 WHERE user_password = '$2b$10$mock.data.account.cannot.sign.in.xxxxxxxxxxxxxxxxxxxxxx'
   AND user_email IN ('ellen.ramo@example.org', 'peter.hou@example.org', 'joy.kabini@example.org',
                      'naomi.tura@example.org', 'samuel.riro@example.org');

-- The audit log keeps the record that demo data was loaded, and gets one more that it was removed.
INSERT INTO audit_log (actor_email, action, detail)
VALUES (left(current_user::text, 254), 'mock_data_remove', 'database/mock-data-remove.sql: fictional demo rows removed');

COMMIT;
