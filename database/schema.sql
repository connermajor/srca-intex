-- =====================================================================================================
-- SRCA INTEX: starter database schema (PostgreSQL)
--
-- Starter tables only. The real SRCA data model (IS 402: normalized to 3NF) is added by the team through
-- reviewed pull requests; see docs/is402. Tables here:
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

-- ---- row-level security -----------------------------------------------------------------------------------
-- Some hosts (Supabase) automatically publish every table in the "public" schema through a web API that anyone
-- holding a public key can call. Turning on row-level security with NO policies makes those API users see
-- nothing, so the users table (with its password hashes) can never be read that way. This app is not affected: it
-- connects as the table owner, and owners bypass row-level security. On any other host this is harmless.
ALTER TABLE users          ENABLE ROW LEVEL SECURITY;
ALTER TABLE session        ENABLE ROW LEVEL SECURITY;
