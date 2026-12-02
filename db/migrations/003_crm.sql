-- db/migrations/003_crm.sql: the lite CRM (relationship tracking for supporters).
--
-- NEEDS THE SCHEMA OWNER'S REVIEW (IS 402 lead). Written with the CRM feature; it only ADDS to the 002 tables, it never renames
-- or drops anything.
--
-- What 002 already had, and is reused here instead of duplicated: contacts (one row per person, unique email), partner_orgs,
-- inquiries (with status and assigned staff), donations (per organization) and subscribers.
-- What the CRM card in docs/trello-backlog.md still needed, and where it lives now:
--   relationship type, stage (New, Contacted, In Conversation, Partner/Donor, Closed) and owner  -> new columns on contacts
--   tags                                                                                        -> contact_tags (one row per tag: 1NF)
--   notes, calls, emails, meetings and follow-up dates                                          -> interactions
--   "what consent, when, how recorded", with history                                            -> contact_consents
--
-- Same rule as every file in this folder: SAFE TO RUN MORE THAN ONCE (IF NOT EXISTS everywhere; the backfill checks NOT EXISTS).
-- Codes, not labels, are stored; src/lib/crm.js has the [code, label] lists, so the forms, filters and CSV export agree.

-- ---- contacts: relationship fields -----------------------------------------------------------------------------------
-- The type is the RELATIONSHIP to SR&C (what they are to us), not what one inquiry was about (inquiries.inquiry_type).
-- With IF NOT EXISTS the whole ADD COLUMN, including its CHECK, is skipped when the column is already there.
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS contact_type VARCHAR(12) NOT NULL DEFAULT 'other'
  CHECK (contact_type IN ('donor', 'partner', 'volunteer', 'other'));
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS contact_stage VARCHAR(16) NOT NULL DEFAULT 'new'
  CHECK (contact_stage IN ('new', 'contacted', 'in_conversation', 'partner_donor', 'closed'));
-- The staff member responsible. SET NULL so deleting a staff account never deletes a supporter.
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS contact_owner_id INTEGER REFERENCES users (user_id) ON DELETE SET NULL;
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS contact_updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
CREATE INDEX IF NOT EXISTS contacts_owner_idx ON contacts (contact_owner_id);
CREATE INDEX IF NOT EXISTS contacts_stage_idx ON contacts (contact_stage);

-- ---- contact_tags: free labels staff add ("board-referral", "gizo-pilot") ---------------------------------------------------
-- A separate table rather than a text[] column keeps the model in 1NF and makes "filter by tag" a plain indexed lookup.
CREATE TABLE IF NOT EXISTS contact_tags (
  contact_id  INTEGER     NOT NULL REFERENCES contacts (contact_id) ON DELETE CASCADE,
  tag         VARCHAR(40) NOT NULL CHECK (tag = lower(tag) AND tag <> ''),
  PRIMARY KEY (contact_id, tag)
);
CREATE INDEX IF NOT EXISTS contact_tags_tag_idx ON contact_tags (tag);

-- ---- interactions: the relationship timeline ----------------------------------------------------------------------------
-- One row per call, email, meeting, Messenger chat or note. A follow-up date puts it on the dashboard's "Follow-Ups Due" list
-- until someone marks it done. Messenger is its own type because faculty noted it is how many people actually talk
-- (docs/is401/faculty-notes-2026-11-30.md). Deleting a contact deletes their timeline (a privacy erase removes everything).
CREATE TABLE IF NOT EXISTS interactions (
  interaction_id              INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  contact_id                  INTEGER     NOT NULL REFERENCES contacts (contact_id) ON DELETE CASCADE,
  interaction_type            VARCHAR(10) NOT NULL CHECK (interaction_type IN ('call', 'email', 'meeting', 'messenger', 'note')),
  interaction_date            DATE        NOT NULL,
  interaction_staff_id        INTEGER     REFERENCES users (user_id) ON DELETE SET NULL,   -- who had the conversation
  interaction_summary         TEXT        NOT NULL CHECK (length(interaction_summary) BETWEEN 1 AND 4000),
  interaction_follow_up_date  DATE,
  interaction_follow_up_done  BOOLEAN     NOT NULL DEFAULT FALSE,
  created_at                  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS interactions_contact_idx ON interactions (contact_id, interaction_date DESC);
CREATE INDEX IF NOT EXISTS interactions_follow_up_idx ON interactions (interaction_follow_up_date)
  WHERE interaction_follow_up_date IS NOT NULL AND NOT interaction_follow_up_done;

-- ---- contact_consents: what the person agreed to, when, and how it was recorded ------------------------------------------
-- Append-only: a change of mind is a NEW row, never an edit, so we can always show when consent was given or withdrawn.
-- The current answer for a type is the newest row. recorded_by is NULL when the person gave it themselves on the web form.
CREATE TABLE IF NOT EXISTS contact_consents (
  consent_id           INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  contact_id           INTEGER      NOT NULL REFERENCES contacts (contact_id) ON DELETE CASCADE,
  consent_type         VARCHAR(12)  NOT NULL CHECK (consent_type IN ('contact', 'newsletter')),
  consent_given        BOOLEAN      NOT NULL,
  consent_method       VARCHAR(12)  NOT NULL CHECK (consent_method IN ('web_form', 'email', 'phone', 'in_person', 'messenger', 'other')),
  consent_note         VARCHAR(300),
  consent_recorded_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
  consent_recorded_by  INTEGER      REFERENCES users (user_id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS contact_consents_contact_idx ON contact_consents (contact_id, consent_type, consent_recorded_at DESC);

-- ---- backfill: consent people already gave on the inquiry form ------------------------------------------------------------
-- Every inquiry row carries consent to contact (002 makes it required), so a contact with an inquiry but no consent record gets
-- one, dated when that first inquiry arrived. NOT EXISTS makes this safe to run on every start.
INSERT INTO contact_consents (contact_id, consent_type, consent_given, consent_method, consent_note, consent_recorded_at)
SELECT q.contact_id, 'contact', TRUE, 'web_form', 'From the inquiry form', min(q.inquiry_submitted_at)
  FROM inquiries q
 WHERE q.inquiry_consent_to_contact
   AND NOT EXISTS (SELECT 1 FROM contact_consents k WHERE k.contact_id = q.contact_id AND k.consent_type = 'contact')
 GROUP BY q.contact_id;
