-- db/migrations/005_project_description.sql: a short PUBLIC description of a project, for its card on the Where We Work map.
--
-- NEEDS THE SCHEMA OWNER'S REVIEW (IS 402 lead). Written with the Where We Work project cards; it only ADDS one nullable column to projects.
--
-- Why: the map shows one card per project that has approved field work: a photo from one of its approved entries (with consent), the numbers
-- added up from those entries, and a sentence or two about what the project is. Staff write that sentence on the Projects form. It describes the
-- project, never results (those are always calculated from approved entries) and never people. NULL means none yet: the card shows no description.
--
-- Same rule as every file in this folder: SAFE TO RUN MORE THAN ONCE.
ALTER TABLE projects ADD COLUMN IF NOT EXISTS project_public_description VARCHAR(400);
