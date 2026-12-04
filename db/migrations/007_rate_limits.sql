-- db/migrations/007_rate_limits.sql: request counts for the rate limits, shared by every app instance (src/lib/rate-limit.js).
--
-- NEEDS THE SCHEMA OWNER'S REVIEW (IS 402 lead). One new table; nothing else changes.
--
-- Why a table: production runs more than one instance behind the load balancer, so a limit kept in memory would give an attacker a
-- fresh allowance on every instance and be wiped by every deploy. One row per limited key, updated with a single upsert.
--
-- What is in it: rl_key is an HMAC of "which limit + which address or user" made with SESSION_SECRET. It is NOT an IP address and cannot
-- be turned back into one (the privacy policy promises we do not keep visitors' addresses). Rows are deleted by the app after
-- their window ends. This table is housekeeping, not business data, so it is not part of the 3NF data model and has no foreign keys.
--
-- Permissions: the website's account (srca_app_role) gets SELECT, INSERT, UPDATE, DELETE through the ALTER DEFAULT PRIVILEGES and
-- GRANT ... ON ALL TABLES lines in the database bundle (scripts/build-db-bundle.js), like every other table.
--
-- Same rule as every file in this folder: SAFE TO RUN MORE THAN ONCE.
CREATE TABLE IF NOT EXISTS rate_limits (
  rl_key       VARCHAR(64)  PRIMARY KEY,
  rl_hits      INTEGER      NOT NULL CHECK (rl_hits >= 0),
  rl_reset_at  TIMESTAMPTZ  NOT NULL
);

-- The clean-up deletes by end time.
CREATE INDEX IF NOT EXISTS rate_limits_reset_idx ON rate_limits (rl_reset_at);
