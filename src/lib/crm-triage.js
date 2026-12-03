// =====================================================================================================
// src/lib/crm-triage.js: the CRM side of AI triage. src/lib/triage.js (Conner's) SUGGESTS; this file decides what is sent to it,
// checks what comes back, stores the suggestion, and records what a person chose. The screen is views/admin/crm/triage-panel.ejs.
//
// The rules this file keeps (from the brief and docs/ai/ai-services.md):
//   * Human approval. A suggestion is only ever stored next to the inquiry. The inquiry's own type, pillars and priority change only when
//     an editor or admin presses Accept or Save My Choices, and that decision is written to inquiry_triage AND the audit log.
//   * Privacy. Only the visitor's OWN words (not the form-answer block, which can hold an organization name, website or role) and three
//     short codes (how they want to help, giving range, organization type) go to the helper. Their first name goes too, but triage.js
//     uses it only for the greeting it adds AFTER the model answers; it never reaches the model. Nothing about field entries,
//     beneficiaries or photos is ever read here. The audit detail holds codes and ids only, never a name, email or message text.
//   * AI output is untrusted. Every suggested value is checked again against our fixed lists before it is stored (triage.js already
//     does this; checking twice costs nothing and protects us if that file changes). A bad value rejects the whole suggestion and the
//     keyword rules answer instead. The draft and the reason are plain text and are escaped on the page.
//   * Down means degraded. If the helper throws or returns nonsense, the keyword rules answer; if even storing fails, the page says
//     "no suggestion right now" and the rest of the CRM works as before.
// =====================================================================================================
const { INQUIRY_TYPES, PILLARS, INVOLVEMENT_TYPES, ORG_TYPES, GIVING_RANGES, codes, splitAnswers } = require('./inquiry');
const { rulesTriage, OWNERS, PRIORITIES } = require('./triage');

// [code, label] lists for the panel's dropdowns. The codes are triage.js's; only the words people read are added here.
const OWNER_TEAMS = [['fundraising', 'Fundraising'], ['partnerships', 'Partnerships'], ['volunteers', 'Volunteers'], ['general', 'General Inbox']];
const PRIORITY_LEVELS = [['high', 'High'], ['medium', 'Medium'], ['low', 'Low']];
const SOURCES = { ai: 'Amazon Bedrock (AI model)', rules: 'Keyword rules (the AI is off or did not answer)' };
const FIELDS = ['type', 'pillar', 'owner', 'priority'];
const MAX_DRAFT = 4000;
/** How many inquiries one page view may send for a suggestion at once (a contact with a long history should not cost a burst of calls). */
const MAX_PER_VIEW = 5;
/**
 * Suggest Again waits this long after the last AI suggestion for the same inquiry. Each AI call costs money, and pressing the button
 * twice in a row cannot give a better answer (temperature 0). A suggestion from the keyword rules (the AI was off or down) can be
 * asked again at once: the rules cost nothing, and that is exactly when staff want to retry.
 */
const REFRESH_COOLDOWN_SECONDS = 60;

// The two lists must agree with triage.js, or a valid suggestion could never be chosen in the dropdown. Fail at start-up, not in front of staff.
if (OWNER_TEAMS.map(([c]) => c).join() !== OWNERS.join() || [...PRIORITIES].sort().join() !== codes(PRIORITY_LEVELS).sort().join()) {
  throw new Error('crm-triage.js lists are out of step with triage.js (OWNERS / PRIORITIES)');
}
const TYPE_CODES = codes(INQUIRY_TYPES);
const PILLAR_CODES = codes(PILLARS);
const OWNER_CODES = codes(OWNER_TEAMS);
const PRIORITY_CODES = codes(PRIORITY_LEVELS);

const codeForLabel = (list, label) => (list.find(([, l]) => l === label) || [''])[0];

/**
 * What is handed to triageInquiry for one inquiry: the visitor's own words and three codes, nothing else (see the top of this file).
 * `inquiry` is an inquiries row; `contact` is its contacts row.
 */
function triageInput(inquiry, contact) {
  const { message, answers } = splitAnswers(inquiry.inquiry_message);
  const answer = (label) => (answers.find(([l]) => l === label) || [])[1] || '';
  return {
    message,
    name: contact.contact_first_name || '',                                  // greeting only; triage.js never sends it to the model
    involvement: codeForLabel(INVOLVEMENT_TYPES, answer('Getting involved by')),
    giving_range: codes(GIVING_RANGES).includes(inquiry.inquiry_giving_range) ? inquiry.inquiry_giving_range : '',
    org_type: codeForLabel(ORG_TYPES, answer('Kind of organization')),
  };
}

const plain = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/[<>]/g, '').trim().slice(0, max) : '');

/**
 * Check a suggestion from triage.js field by field. Returns the clean suggestion, or null if ANY choice is not exactly one of ours
 * (the whole answer is then rejected, the same rule triage.js uses for the model).
 */
function cleanSuggestion(s) {
  if (!s || typeof s !== 'object') return null;
  const pillar = s.pillar === null || s.pillar === undefined || s.pillar === '' ? null : s.pillar;
  if (!TYPE_CODES.includes(s.inquiry_type) || (pillar !== null && !PILLAR_CODES.includes(pillar)) || !OWNER_CODES.includes(s.owner)
    || !PRIORITY_CODES.includes(s.priority) || !['ai', 'rules'].includes(s.source)) return null;
  return {
    type: s.inquiry_type, pillar, owner: s.owner, priority: s.priority,
    reasoning: plain(s.reasoning, 300), source: s.source, model: s.source === 'ai' ? plain(s.model, 200) || null : null,
    draft: typeof s.draft_reply === 'string' ? s.draft_reply.replace(/\r\n?/g, '\n').replace(/[<>]/g, '').slice(0, MAX_DRAFT) : null,
  };
}

/**
 * Ask for a suggestion and never fail: the injected helper first (Bedrock or rules, per TRIAGE_MODEL_ID); if it throws or returns
 * something we cannot use, the keyword rules directly. Returns a clean suggestion.
 */
async function suggest(triage, input, log = console) {
  try {
    const clean = cleanSuggestion(await triage(input));
    if (clean) return clean;
    log.warn('[triage] the suggestion was not in the expected shape; using keyword rules');
  } catch (err) {
    log.warn(`[triage] the helper failed; using keyword rules: ${err && err.name ? err.name : 'error'}`);   // never the message text
  }
  return cleanSuggestion(rulesTriage(input));
}

/**
 * Store (or replace) the suggestion for one inquiry.
 * A replacement keeps a decision already made ONLY if the new suggestion has the same type, pillar, team and priority. If any of them
 * changed, the old "Accepted" would now describe values nobody accepted, so the decision is cleared and the inquiry needs a fresh review.
 * (What the person applied to the inquiry itself stays as it was until they decide again.)
 * Returns { stored, decision }: stored = a row was written; decision = the decision on the row afterwards (null = needs a review).
 */
async function storeSuggestion(db, inquiryId, s, { replace = false } = {}) {
  const same = `(inquiry_triage.suggested_type, inquiry_triage.suggested_pillar, inquiry_triage.suggested_owner, inquiry_triage.suggested_priority)
    IS NOT DISTINCT FROM (EXCLUDED.suggested_type, EXCLUDED.suggested_pillar, EXCLUDED.suggested_owner, EXCLUDED.suggested_priority)`;
  // Inside DO UPDATE SET every inquiry_triage.* is the OLD row, so `same` compares the old suggestion with the new one.
  const keep = (col) => `${col} = CASE WHEN ${same} THEN inquiry_triage.${col} END`;
  const { rows } = await db.query(
    `INSERT INTO inquiry_triage (inquiry_id, suggested_type, suggested_pillar, suggested_owner, suggested_priority, suggested_reasoning, suggested_source, suggested_model)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (inquiry_id) DO ${replace ? `UPDATE SET
        ${['chosen_type', 'chosen_pillar', 'chosen_owner', 'chosen_priority', 'decision', 'decided_by', 'decided_at'].map(keep).join(',\n        ')},
        suggested_type = EXCLUDED.suggested_type, suggested_pillar = EXCLUDED.suggested_pillar,
        suggested_owner = EXCLUDED.suggested_owner, suggested_priority = EXCLUDED.suggested_priority, suggested_reasoning = EXCLUDED.suggested_reasoning,
        suggested_source = EXCLUDED.suggested_source, suggested_model = EXCLUDED.suggested_model, suggested_at = now()` : 'NOTHING'}
     RETURNING decision`,
    [inquiryId, s.type, s.pillar, s.owner, s.priority, s.reasoning || null, s.source, s.model]);
  // The AI-named columns 002 already has: the suggested priority, and the draft (only while nobody has edited and saved one).
  if (rows.length) {
    await db.query(
      `UPDATE inquiries SET inquiry_ai_priority = $2,
              inquiry_ai_draft_reply = CASE WHEN inquiry_ai_reviewed_by IS NULL THEN $3 ELSE inquiry_ai_draft_reply END
        WHERE inquiry_id = $1`, [inquiryId, s.priority, s.draft]);
  }
  return { stored: rows.length > 0, decision: rows.length ? rows[0].decision : null };
}

/**
 * Make sure each of these inquiries has a stored suggestion (at most MAX_PER_VIEW new ones per call, in parallel; each is bounded by
 * triage.js's 8-second timeout). Called when a CRM contact page is opened. Returns the ids it could not do, so the page can say so.
 */
async function ensureSuggestions(pool, triage, inquiries, contact, log = console) {
  const todo = inquiries.filter((q) => !q.triage_source).slice(0, MAX_PER_VIEW);
  const failed = [];
  await Promise.all(todo.map(async (q) => {
    try {
      await storeSuggestion(pool, q.inquiry_id, await suggest(triage, triageInput(q, contact), log));
    } catch (err) {
      failed.push(q.inquiry_id);
      log.error(`[triage] could not store a suggestion for inquiry ${q.inquiry_id}: ${err.message}`);
    }
  }));
  return failed;
}

/**
 * Suggest for ONE inquiry that was just sent from the website. The public form calls this WITHOUT waiting for it (the visitor never
 * waits on the AI), so the suggestion is usually ready before anyone opens the CRM, and the list can show its priority.
 * Same privacy rules as the contact page: triageInput() picks what goes to the helper. Does nothing if a suggestion already exists.
 * Returns the engine that answered ('ai' or 'rules'), or null if nothing was stored. Never throws.
 */
async function suggestForNewInquiry(pool, triage, inquiryId, log = console) {
  try {
    const { rows: [q] } = await pool.query(
      `SELECT q.*, c.contact_first_name, t.suggested_source AS triage_source
         FROM inquiries q JOIN contacts c ON c.contact_id = q.contact_id LEFT JOIN inquiry_triage t ON t.inquiry_id = q.inquiry_id
        WHERE q.inquiry_id = $1`, [inquiryId]);
    if (!q || q.triage_source) return null;
    const s = await suggest(triage, triageInput(q, q), log);
    return (await storeSuggestion(pool, q.inquiry_id, s)).stored ? s.source : null;
  } catch (err) {
    log.error(`[triage] could not suggest for new inquiry ${inquiryId}: ${err && err.message}`);   // the contact page will try again
    return null;
  }
}

/**
 * Numbers for the CRM list: how often the suggestion came from the AI vs the rules, and how often people accepted it as it was.
 * Counts and codes only. A suggestion replaced by Suggest Again counts once (one row per inquiry).
 */
async function triageStats(db) {
  const changed = (f) => `count(*) FILTER (WHERE decision IS NOT NULL AND suggested_${f} IS DISTINCT FROM chosen_${f})::int AS changed_${f}`;
  const { rows: [r] } = await db.query(
    `SELECT count(*)::int AS suggested,
            count(*) FILTER (WHERE suggested_source = 'ai')::int AS from_ai,
            count(decision)::int AS decided,
            count(*) FILTER (WHERE decision = 'accepted')::int AS accepted,
            count(*) FILTER (WHERE decision IS NOT NULL AND suggested_source = 'ai')::int AS decided_ai,
            count(*) FILTER (WHERE decision = 'accepted' AND suggested_source = 'ai')::int AS accepted_ai,
            count(*) FILTER (WHERE decision IS NOT NULL AND suggested_source = 'rules')::int AS decided_rules,
            count(*) FILTER (WHERE decision = 'accepted' AND suggested_source = 'rules')::int AS accepted_rules,
            ${FIELDS.map(changed).join(', ')}
       FROM inquiry_triage`);
  const pct = (n, of) => (of ? Math.round((100 * n) / of) : null);
  return {
    ...r,
    acceptedPct: pct(r.accepted, r.decided), acceptedAiPct: pct(r.accepted_ai, r.decided_ai), acceptedRulesPct: pct(r.accepted_rules, r.decided_rules),
    aiPct: pct(r.from_ai, r.suggested),
    changed: FIELDS.map((f) => [f, r[`changed_${f}`]]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]),
  };
}

/** Read the panel's form. Every value must be one of the fixed codes; pillar may be empty ("not about one pillar"). */
function validateChoice(body = {}, { staffIds = null } = {}) {
  const pick = (v) => (typeof v === 'string' ? v.trim() : '');
  const values = { type: pick(body.triage_type), pillar: pick(body.triage_pillar) || null, owner: pick(body.triage_owner), priority: pick(body.triage_priority) };
  const errors = {};
  if (!TYPE_CODES.includes(values.type)) errors.type = 'Choose an inquiry type from the list.';
  if (values.pillar !== null && !PILLAR_CODES.includes(values.pillar)) errors.pillar = 'Choose a pillar from the list, or "Not one pillar".';
  if (!OWNER_CODES.includes(values.owner)) errors.owner = 'Choose a team from the list.';
  if (!PRIORITY_CODES.includes(values.priority)) errors.priority = 'Choose a priority from the list.';
  // Who answers it (optional field): a staff member's id, or empty for "nobody yet". Only ids from the staff list are accepted.
  if (staffIds && body.triage_assigned_to !== undefined) {
    const a = typeof body.triage_assigned_to === 'string' ? body.triage_assigned_to.trim() : null;    // a repeated field (array) is refused
    if (a === '') values.assignedTo = null;
    else if (a === null) errors.assignedTo = 'Choose a staff member from the list, or "Nobody yet".';
    else if (/^\d{1,9}$/.test(a) && staffIds.has(Number(a))) values.assignedTo = Number(a);
    else errors.assignedTo = 'Choose a staff member from the list, or "Nobody yet".';
  }
  if (body.triage_draft !== undefined) {
    if (typeof body.triage_draft !== 'string') errors.draft = 'The draft reply must be text.';
    else if (body.triage_draft.length > MAX_DRAFT) errors.draft = `Keep the draft reply under ${MAX_DRAFT.toLocaleString('en-US')} characters.`;
    else values.draft = body.triage_draft.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim();
  }
  return { values, errors };
}

/** Which of the four choices differ from the suggestion. None = 'accepted'; any = 'overridden'. */
const changedFields = (suggested, chosen) => FIELDS.filter((f) => (suggested[f] ?? null) !== (chosen[f] ?? null));

/**
 * The audit line for a decision: ids and codes only (no name, email or message), suggested vs chosen for each field.
 *   "inquiry 12 (contact id 3), engine rules, overridden: type donor to funder, pillar none, owner fundraising, priority medium to high, draft edited"
 */
function auditDetail({ inquiryId, contactId, suggested, chosen, decision, draftEdited, assigned }) {
  const show = (v) => v ?? 'none';
  const parts = FIELDS.map((f) => (show(suggested[f]) === show(chosen[f]) ? `${f} ${show(chosen[f])}` : `${f} ${show(suggested[f])} to ${show(chosen[f])}`));
  // assigned = { from, to } user ids when the person changed who answers it (ids, never names).
  const who = assigned ? `, assigned user ${show(assigned.from)} to ${show(assigned.to)}` : '';
  return `inquiry ${inquiryId} (contact id ${contactId}), engine ${suggested.source}, ${decision}: ${parts.join(', ')}, draft ${draftEdited ? 'edited' : 'unchanged'}${who}`;
}

/** A stored inquiry_triage row (columns joined onto an inquiry as triage_*) as { suggested, chosen } for the page and the routes. */
function fromRow(r) {
  if (!r || !r.triage_source) return null;
  return {
    suggested: { type: r.triage_suggested_type, pillar: r.triage_suggested_pillar, owner: r.triage_suggested_owner, priority: r.triage_suggested_priority,
      reasoning: r.triage_reasoning, source: r.triage_source, model: r.triage_model, at: r.triage_suggested_at },
    chosen: r.triage_decision ? { type: r.triage_chosen_type, pillar: r.triage_chosen_pillar, owner: r.triage_chosen_owner, priority: r.triage_chosen_priority } : null,
    cooling: r.triage_cooling === true,     // an AI suggestion made in the last REFRESH_COOLDOWN_SECONDS: Suggest Again must wait
    decision: r.triage_decision || null, decidedAt: r.triage_decided_at || null, decidedBy: r.triage_decided_by_name || null,
  };
}

/** SQL to join onto `inquiries q` (with users for the decider's name), giving the triage_* columns fromRow() reads. */
const JOIN_SQL = `LEFT JOIN inquiry_triage t ON t.inquiry_id = q.inquiry_id
  LEFT JOIN users tu ON tu.user_id = t.decided_by`;
const SELECT_SQL = `t.suggested_type AS triage_suggested_type, t.suggested_pillar AS triage_suggested_pillar, t.suggested_owner AS triage_suggested_owner,
  t.suggested_priority AS triage_suggested_priority, t.suggested_reasoning AS triage_reasoning, t.suggested_source AS triage_source, t.suggested_model AS triage_model,
  t.suggested_at AS triage_suggested_at, (t.suggested_source = 'ai' AND t.suggested_at > now() - make_interval(secs => ${REFRESH_COOLDOWN_SECONDS})) AS triage_cooling,
  t.chosen_type AS triage_chosen_type, t.chosen_pillar AS triage_chosen_pillar, t.chosen_owner AS triage_chosen_owner,
  t.chosen_priority AS triage_chosen_priority, t.decision AS triage_decision, t.decided_at AS triage_decided_at,
  nullif(trim(coalesce(tu.user_first_name, '') || ' ' || coalesce(tu.user_last_name, '')), '') AS triage_decided_by_name`;

module.exports = {
  OWNER_TEAMS, PRIORITY_LEVELS, SOURCES, FIELDS, MAX_DRAFT, MAX_PER_VIEW, REFRESH_COOLDOWN_SECONDS,
  triageInput, cleanSuggestion, suggest, storeSuggestion, ensureSuggestions, suggestForNewInquiry, triageStats, validateChoice, changedFields, auditDetail, fromRow, JOIN_SQL, SELECT_SQL,
};
