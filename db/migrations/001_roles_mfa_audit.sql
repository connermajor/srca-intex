-- db/migrations/001_roles_mfa_audit.sql: staff roles, two-step verification, and the audit log.
--
-- Rule for every file in this folder: it must be SAFE TO RUN MORE THAN ONCE (use IF NOT EXISTS). The app applies these
-- files in file-name order at startup (src/initDb.js). On AWS, where the app's database role cannot change tables,
-- an admin applies them once with psql (docs/is404/aws-setup-guide.md, section 9).

-- Roles: admin (everything), editor (edit content), viewer (look only).
ALTER TABLE users ADD COLUMN IF NOT EXISTS user_role VARCHAR(10) NOT NULL DEFAULT 'viewer'
  CHECK (user_role IN ('admin', 'editor', 'viewer'));

-- Two-step verification (authenticator app). The secret is stored ENCRYPTED (src/lib/secretbox.js).
ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_enabled         BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_secret_enc      TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_last_step       BIGINT  NOT NULL DEFAULT 0;      -- newest code step already used (blocks replays)
ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_recovery_hashes JSONB   NOT NULL DEFAULT '[]';   -- hashes of unused recovery codes

-- Never leave the site with no admin: if there are users but no admin, the earliest user becomes the admin.
UPDATE users SET user_role = 'admin'
 WHERE user_id = (SELECT min(user_id) FROM users)
   AND NOT EXISTS (SELECT 1 FROM users WHERE user_role = 'admin');

-- The audit log. actor_id has no foreign key on purpose: deleting a user must not delete the history of what they did.
CREATE TABLE IF NOT EXISTS audit_log (
  audit_id     BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at   TIMESTAMPTZ  NOT NULL DEFAULT now(),
  actor_id     INTEGER,
  actor_email  VARCHAR(254),
  action       VARCHAR(60)  NOT NULL,
  detail       VARCHAR(500) NOT NULL DEFAULT '',
  ip           VARCHAR(64)  NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS audit_log_created_idx ON audit_log (created_at DESC);
