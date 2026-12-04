-- =====================================================================================================================
-- database/is402-extra-rows.sql: a few rows for the tables database/mock-data.sql leaves empty, used ONLY in the IS 402
-- create-and-populate script (docs/is402/srca-create-and-populate.sql, built by scripts/build-is402-sql.js).
--
-- WHY: mock-data.sql is the demo data for the live site, and it has no schools, students or stories. Those are real tables
-- in the 3NF design and the ERD, so a grader should see rows in them. These rows are adapted from database/sample-data.sql
-- (the 3NF sample rows), re-pointed at the places, projects and staff that mock-data.sql creates. sample-data.sql itself
-- cannot be used: it stops if any organization exists, and its photo rows point at placeholder files on one developer's computer.
--
-- Every person here is invented. The students are made-up children with made-up guardians. No photos (story photo keys stay empty).
-- SAFE TO RUN TWICE: schools use their unique (name, place) key, students and stories are skipped if already there.
-- Runs after mock-data.sql, inside the same transaction.
-- =====================================================================================================================

-- ---- Schools (at places mock-data.sql already added) ----------------------------------------------------------------
INSERT INTO schools (location_id, school_name)
SELECT l.location_id, s.name
  FROM (VALUES ('Honiara', 'Guadalcanal', 'Honiara Primary School'),
               ('Malu''u', 'Malaita',     'Malu''u Community School'),
               ('Buala',   'Isabel',      'Buala Primary School')) AS s (town, province, name)
  JOIN locations l ON l.location_town = s.town AND l.location_province = s.province
ON CONFLICT (school_name, location_id) DO NOTHING;

-- ---- Students (children whose fees SR&C pays; staff-only, never sent to an AI service) -------------------------------
INSERT INTO students (school_id, student_first_name, student_last_name, student_grade, student_guardian_name)
SELECT sc.school_id, v.first_name, v.last_name, v.grade, v.guardian
  FROM (VALUES ('Honiara Primary School',   'Mere',   'Tome',   '3',      'Peter Tome'),
               ('Honiara Primary School',   'Joseph', 'Kwaiga', '5',      'Ruth Kwaiga'),
               ('Malu''u Community School', 'Lily',   'Fono',   'Form 1', 'Anna Fono'),
               ('Buala Primary School',     'Ben',    'Riti',   'Nursery','Paul Riti')) AS v (school, first_name, last_name, grade, guardian)
  JOIN schools sc ON sc.school_name = v.school
 WHERE NOT EXISTS (SELECT 1 FROM students x WHERE x.school_id = sc.school_id
                      AND x.student_first_name = v.first_name AND x.student_last_name = v.last_name);

-- ---- Stories (written by a fictional staff editor; one is still a draft) --------------------------------------------
INSERT INTO stories (project_id, story_title, story_body, story_status, story_author, story_published_at)
SELECT p.project_id, s.title, s.body, s.status, u.user_id, s.published::timestamptz
  FROM (VALUES
    ('Honiara Fees and Uniforms',          'New students enrolled in Honiara',
     'Field officers registered children for the new term and paid their fees on registration day.', 'published', '2026-11-20'),
    ('Auki Water and Sanitation Stations', 'New wash station opens in Auki',
     'A new station with a tank, toilet, shower and sink now serves families near Auki.',            'published', '2026-11-18'),
    ('SR&C Farm and Gardens',              'First market day for the farm',
     'The farm crew sold vegetables and eggs at their first market day.',                             'draft',     NULL)
  ) AS s (project, title, body, status, published)
  JOIN projects p ON p.project_name = s.project
  JOIN users u ON u.user_email = 'ellen.ramo@example.org'
 WHERE NOT EXISTS (SELECT 1 FROM stories x WHERE x.story_title = s.title);
