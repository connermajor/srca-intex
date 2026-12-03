-- db/migrations/004_inquiry_triage.sql: where the AI triage suggestion for an inquiry, and the person's decision about it, are kept.
--
-- NEEDS THE SCHEMA OWNER'S REVIEW (IS 402 lead). Written with the CRM triage panel; it only ADDS a table, it never changes 002 or 003.
--
-- Why a table of its own: 002 gave inquiries room for the AI's priority and draft reply (inquiry_ai_priority, inquiry_ai_draft_reply,
-- inquiry_ai_reviewed_by) but not for the suggested type, pillar or owner, and not for "what was suggested vs what a person chose".
-- The brief wants human approval to be visible, so both sides are kept side by side, one row per inquiry:
--   suggested_*  what src/lib/triage.js suggested (and which engine: the Bedrock model or the keyword rules)
--   chosen_*     what a staff member accepted or picked instead; NULL until someone decides
--   decision     'accepted' (chose exactly the suggestion) or 'overridden' (changed at least one field)
-- Every decision also writes an audit_log row (ai_triage_accepted / ai_triage_overridden) with the codes only, so earlier decisions
-- stay provable after a later one replaces this row's chosen_* values.
-- Deleting the inquiry (a privacy erase) deletes this row too. The draft reply itself stays in inquiries.inquiry_ai_draft_reply.
--
-- Same rule as every file in this folder: SAFE TO RUN MORE THAN ONCE (IF NOT EXISTS everywhere). The CHECK lists match
-- src/lib/inquiry.js (INQUIRY_TYPES, PILLARS) and src/lib/triage.js (OWNERS, PRIORITIES).
CREATE TABLE IF NOT EXISTS inquiry_triage (
  inquiry_id           INTEGER      PRIMARY KEY REFERENCES inquiries (inquiry_id) ON DELETE CASCADE,
  suggested_type       VARCHAR(20)  NOT NULL CHECK (suggested_type IN ('donor', 'funder', 'university', 'business', 'volunteer_mentor', 'other')),
  suggested_pillar     VARCHAR(20)  CHECK (suggested_pillar IN ('education', 'basic_human_needs', 'job_creation')),   -- NULL = not about one pillar
  suggested_owner      VARCHAR(12)  NOT NULL CHECK (suggested_owner IN ('fundraising', 'partnerships', 'volunteers', 'general')),
  suggested_priority   VARCHAR(6)   NOT NULL CHECK (suggested_priority IN ('low', 'medium', 'high')),
  suggested_reasoning  VARCHAR(300),
  suggested_source     VARCHAR(5)   NOT NULL CHECK (suggested_source IN ('ai', 'rules')),
  suggested_model      VARCHAR(200),
  suggested_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
  chosen_type          VARCHAR(20)  CHECK (chosen_type IN ('donor', 'funder', 'university', 'business', 'volunteer_mentor', 'other')),
  chosen_pillar        VARCHAR(20)  CHECK (chosen_pillar IN ('education', 'basic_human_needs', 'job_creation')),
  chosen_owner         VARCHAR(12)  CHECK (chosen_owner IN ('fundraising', 'partnerships', 'volunteers', 'general')),
  chosen_priority      VARCHAR(6)   CHECK (chosen_priority IN ('low', 'medium', 'high')),
  decision             VARCHAR(10)  CHECK (decision IN ('accepted', 'overridden')),
  decided_by           INTEGER      REFERENCES users (user_id) ON DELETE SET NULL,
  decided_at           TIMESTAMPTZ,
  -- A decision is all or nothing: either nobody has decided (all NULL) or the type, owner, priority, decision and time are all there.
  CHECK ((decision IS NULL AND decided_at IS NULL AND chosen_type IS NULL)
      OR (decision IS NOT NULL AND decided_at IS NOT NULL AND chosen_type IS NOT NULL AND chosen_owner IS NOT NULL AND chosen_priority IS NOT NULL))
);
-- "Needs triage" in the CRM list = an inquiry with no decision yet; this keeps that lookup cheap as the table grows.
CREATE INDEX IF NOT EXISTS inquiry_triage_undecided_idx ON inquiry_triage (inquiry_id) WHERE decision IS NULL;
