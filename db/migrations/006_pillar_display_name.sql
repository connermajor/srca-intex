-- db/migrations/006_pillar_display_name.sql: the second pillar's name, as people read it on the admin pages.
--
-- NEEDS THE SCHEMA OWNER'S REVIEW (IS 402 lead). It changes one row's display text only; no table, column, code or slug changes.
--
-- Why: the site calls the pillar "Clean Water & Shelter" everywhere (public pages, field app, forms). 002 first stored it as
-- "Clean Water and Shelter", and the admin's Insights charts read pillar_name, so they showed the old wording. A fresh database
-- now gets the new name from 002; this brings an existing one in line. pillar_code ('basic_human_needs') and pillar_slug
-- ('clean-water-and-shelter') are what code uses, and they stay as they are.
--
-- Same rule as every file in this folder: SAFE TO RUN MORE THAN ONCE (the WHERE matches nothing the second time).
UPDATE pillars SET pillar_name = 'Clean Water & Shelter'
 WHERE pillar_code = 'basic_human_needs' AND pillar_name = 'Clean Water and Shelter';
