-- db/migrations/004_page_versions.sql: editable page text with drafts, publishing and version history ("site management").
--
-- NEEDS THE SCHEMA OWNER'S REVIEW (IS 402 lead). It only ADDS one table; it never changes or drops anything.
--
-- WHAT IT IS FOR: staff edit the words of the three pillar pages (the one-line summary, the lead sentence, the body) in the admin area
-- without a developer. Until now those words lived in src/lib/content.js. The page TITLE and address stay in code on purpose: they are the
-- page's identity, not text to rewrite.
--
-- HOW IT WORKS (one row = one saved version of one page's text):
--   * a page has at most ONE draft (what staff are working on) and at most ONE published version (what visitors see);
--   * publishing turns the draft into the published version and marks the old published one 'replaced' (kept, never deleted: that is the history);
--   * restoring an old version copies it into the draft; it never edits history;
--   * a page with no published row shows its built-in text from code, so a new or empty database still renders every page.
-- Normal form: every non-key column depends on the version row only; the person columns are references to users (SET NULL, so removing a
-- staff account never deletes a page's history). page_key is a code ('pillar-education'), checked by the app against the pages it knows.
CREATE TABLE IF NOT EXISTS page_versions (
  page_version_id  INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  page_key         VARCHAR(40)  NOT NULL CHECK (page_key ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  version_number   INTEGER      NOT NULL CHECK (version_number >= 1),
  page_summary     VARCHAR(300) NOT NULL CHECK (page_summary <> ''),
  page_lead        VARCHAR(600) NOT NULL CHECK (page_lead <> ''),
  page_body        TEXT         NOT NULL CHECK (length(page_body) BETWEEN 1 AND 8000),
  version_status   VARCHAR(10)  NOT NULL DEFAULT 'draft' CHECK (version_status IN ('draft', 'published', 'replaced')),
  version_note     VARCHAR(200),                                            -- "what changed", written by the editor
  created_by       INTEGER REFERENCES users (user_id) ON DELETE SET NULL,
  created_at       TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ  NOT NULL DEFAULT now(),
  published_by     INTEGER REFERENCES users (user_id) ON DELETE SET NULL,
  published_at     TIMESTAMPTZ,
  CONSTRAINT page_versions_number_unique UNIQUE (page_key, version_number),
  CONSTRAINT page_versions_published_has_time CHECK (version_status = 'draft' OR published_at IS NOT NULL)
);
-- The two "at most one" rules, enforced by the database itself so two editors can never make a second draft or two live versions.
CREATE UNIQUE INDEX IF NOT EXISTS page_versions_one_draft     ON page_versions (page_key) WHERE version_status = 'draft';
CREATE UNIQUE INDEX IF NOT EXISTS page_versions_one_published ON page_versions (page_key) WHERE version_status = 'published';
