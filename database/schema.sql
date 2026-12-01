-- =====================================================================================================
-- SRCA INTEX: starter database schema (PostgreSQL)
--
-- Starter tables only. The SRCA data model (IS 402, normalized to 3NF) is in db/migrations/002_srca_data_model.sql;
-- see docs/is402/data-model.md. Tables here:
--   users    the staff who may sign in to the admin area
--   session  who is signed in (used by connect-pg-simple)
--
-- Every statement uses IF NOT EXISTS, so running this file again is always safe.
-- =====================================================================================================

-- ---- users -----------------------------------------------------------------------------------------
-- user_password never holds a real password: it holds a bcrypt hash (about 60 characters).
CREATE TABLE IF NOT EXISTS users (
  user_id          INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,  -- created by the database, never typed
  user_email       VARCHAR(254) NOT NULL UNIQUE,                       -- the login name; stored lowercase
  user_password    VARCHAR(100) NOT NULL,                              -- bcrypt hash
  user_first_name  VARCHAR(60)  NOT NULL,
  user_last_name   VARCHAR(60)  NOT NULL,
  created_at       TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- ---- session: who is signed in -----------------------------------------------------------------------
-- This is the table the "connect-pg-simple" library reads and writes (same column names). We create it here
-- ourselves, so it exists even on hosts that do not ship every file from node_modules.
CREATE TABLE IF NOT EXISTS session (
  sid     VARCHAR      NOT NULL PRIMARY KEY,   -- the random id stored in the browser's cookie
  sess    JSON         NOT NULL,               -- what the server remembers (who is signed in)
  expire  TIMESTAMP(6) NOT NULL                -- when this login stops being valid
);
CREATE INDEX IF NOT EXISTS session_expire_idx ON session (expire);

-- NOTE: no row-level security here on purpose. It was needed on Supabase, which publishes tables through a public
-- API. On AWS the database is private and the app connects as a least-privilege role that does NOT own the tables;
-- row-level security with no policies would block that role completely (login and sessions would stop working).
