// =====================================================================================================
// src/lib/crm-next-step.js: the CRM side of the "suggested next interaction" on a contact's page. src/lib/triage.js
// (suggestNextInteraction) SUGGESTS; this file decides what it is told, checks what comes back, and works out whether the person who
// saved an interaction used the suggestion as written, edited it, or wrote their own (that goes in the audit log).
//
// The rules (same as AI triage, docs/ai/ai-services.md):
//   * Human approval. The suggestion only PRE-FILLS the composer. Nothing is saved until an editor or admin presses Save, and they can
//     change every field first. Viewers never see the composer, so the helper is not even asked for them.
//   * Privacy. nextStepFacts() hands over codes and whole numbers only. No name, email, phone, organization, message text or interaction
//     summary, and nothing about field entries, beneficiaries or photos.
//   * AI output is untrusted. Every value is checked again here against our fixed lists; a bad answer becomes the keyword rules' answer.
//   * Cost. One answer is kept per contact and per day (in memory, per web server) until something on the contact changes.
// =====================================================================================================
const { INTERACTION_TYPES } = require('./crm');
const { rulesNextStep, NEXT_KINDS, MAX_NEXT_SUMMARY } = require('./triage');

const KIND_CODES = INTERACTION_TYPES.map(([c]) => c);
// Fail at start-up, not in front of staff, if the two lists drift apart.
if (KIND_CODES.join() !== NEXT_KINDS.join()) throw new Error('crm-next-step.js: INTERACTION_TYPES and triage.js NEXT_KINDS are out of step');

const DAY = 24 * 60 * 60 * 1000;
const dayOf = (d) => new Date(d).toISOString().slice(0, 10);
const daysBetween = (from, to) => Math.round((Date.parse(dayOf(to)) - Date.parse(dayOf(from))) / DAY);

/**
 * The facts the helper sees: codes and whole numbers only (see the top of this file).
 * @param contact       contacts row      @param interactions  its interactions, newest first
 * @param inquiries     its inquiries, newest first, with q.triage from crm-triage.fromRow
 * @param consent       the newest 'contact' consent row, or null
 */
function nextStepFacts({ contact, interactions = [], inquiries = [], consent = null, now = new Date() }) {
  const last = interactions[0] || null;
  const open = interactions.filter((i) => i.interaction_follow_up_date && !i.interaction_follow_up_done)
    .map((i) => daysBetween(now, i.interaction_follow_up_date)).sort((a, b) => a - b);
  const waiting = inquiries.find((q) => ['new', 'in_progress'].includes(q.inquiry_status)) || null;
  const t = waiting && waiting.triage ? (waiting.triage.chosen || waiting.triage.suggested) : null;
  return {
    contact_type: contact.contact_type,
    stage: contact.contact_stage,
    consent_contact: consent ? (consent.consent_given ? 'given' : 'withdrawn') : 'not_recorded',
    interactions: interactions.length,
    last_kind: last ? last.interaction_type : null,
    days_since_last: last ? Math.max(0, daysBetween(last.interaction_date, now)) : null,
    follow_up_due_in_days: open.length ? open[0] : null,
    open_inquiry: Boolean(waiting),
    open_inquiry_type: t ? t.type : null,
    open_inquiry_pillar: t ? t.pillar || null : null,
    open_inquiry_priority: t ? t.priority : null,
    open_inquiry_days_waiting: waiting ? Math.max(0, daysBetween(waiting.inquiry_submitted_at, now)) : null,
  };
}

const clean = (v, max) => (typeof v === 'string' ? v.replace(/[<>]/g, '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, max) : '');

/** Check a suggestion field by field. Returns the clean suggestion or null (the whole answer is then replaced by the rules). */
function cleanNextStep(s) {
  if (!s || typeof s !== 'object' || !KIND_CODES.includes(s.interaction_type) || !['ai', 'rules'].includes(s.source)) return null;
  const summary = clean(s.summary, MAX_NEXT_SUMMARY);
  if (!summary) return null;
  const days = s.follow_up_days === null || s.follow_up_days === undefined ? null : s.follow_up_days;
  if (days !== null && !(Number.isInteger(days) && days >= 1 && days <= 60)) return null;
  return { type: s.interaction_type, summary, followUpDays: days, reasoning: clean(s.reasoning, 300), source: s.source, model: s.source === 'ai' ? clean(s.model, 200) || null : null };
}

/** Ask the helper and never fail: a throw or a bad answer becomes the rules' answer. */
async function suggestNext(helper, facts, log = console) {
  try {
    const s = cleanNextStep(await helper(facts));
    if (s) return s;
    log.warn('[next-step] the suggestion was not in the expected shape; using rules');
  } catch (err) {
    log.warn(`[next-step] the helper failed; using rules: ${err && err.name ? err.name : 'error'}`);
  }
  return cleanNextStep(rulesNextStep(facts));
}

/**
 * A small per-server memory of answers, so opening the same contact twice does not ask the model twice. The key is the contact plus
 * its facts (which include the day), so any new interaction, inquiry, consent or stage change asks again.
 */
function createNextStepCache({ max = 500 } = {}) {
  const store = new Map();
  return {
    async get(contactId, facts, ask) {
      const key = `${contactId}:${JSON.stringify(facts)}:${dayOf(new Date())}`;
      if (store.has(key)) return store.get(key);
      const value = await ask();
      if (store.size >= max) store.delete(store.keys().next().value);       // forget the oldest
      store.set(key, value);
      return value;
    },
    clear: () => store.clear(),
  };
}

/** The follow-up date the composer starts on: today + the suggested number of days, as YYYY-MM-DD (or '' for none). */
function followUpDate(s, today) {
  if (!s || !s.followUpDays) return '';
  return new Date(Date.parse(today) + s.followUpDays * DAY).toISOString().slice(0, 10);
}

/**
 * What the person did with the suggestion, for the audit log (codes only, never the text):
 *   'none' (no suggestion was shown), 'accepted' (kind and summary saved as suggested), 'edited' (same kind, summary changed),
 *   'replaced' (a different kind of contact).
 */
function suggestionUse(shown, values) {
  if (!shown) return 'none';
  if (shown.type !== values.interaction_type) return 'replaced';
  const norm = (t) => String(t || '').replace(/\s+/g, ' ').trim();
  return norm(shown.summary) === norm(values.interaction_summary) ? 'accepted' : 'edited';
}

module.exports = { nextStepFacts, cleanNextStep, suggestNext, createNextStepCache, followUpDate, suggestionUse };
