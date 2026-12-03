// =====================================================================================================
// src/lib/site-pages.js: editable page text ("site management"): drafts, publishing, and version history.
//
// WHAT STAFF CAN EDIT: for each pillar page, the one-line summary, the lead sentence, and the body. The title and the page address stay in
// code (src/lib/content.js) because they are the page's identity. Numbers are never typed here: they come from approved field entries.
//
// THE RULES (the table that enforces them is db/migrations/004_page_versions.sql):
//   * A page has at most one DRAFT and at most one PUBLISHED version. Editing saves into the draft; nothing a visitor sees changes until Publish.
//   * Publishing makes the draft the live version and marks the old live version "replaced". Old versions are never deleted: they are the history.
//   * Restoring an old version copies it into the draft (replacing a draft that is there). History itself is never edited.
//   * A page with no published version shows its built-in text from code, so an empty database still renders every page. If the database
//     cannot be read at all, the public pages fall back to the built-in text rather than failing (see livePillars()).
//
// Text format for the body is the same as everywhere else (renderBody in format.js): "## " heading, "- " bullet, blank line = new paragraph.
// It is escaped before it reaches the page, so nothing an editor types can become a tag or a script.
// SQL safety: every value is a parameter; page keys are checked against the list of known pages before any query uses them.
// =====================================================================================================
const { PILLARS } = require('./content');

const LIMITS = { summary: 300, lead: 600, bodyMin: 1, bodyMax: 8000, note: 200 };

/** The pages that can be edited: key (used in the database and in the admin address), title, and the built-in text. */
const PAGES = PILLARS.map((p) => ({ key: `pillar-${p.slug}`, slug: p.slug, title: p.title, defaults: { summary: p.summary, lead: p.lead, body: p.body } }));
const pageByKey = (key) => PAGES.find((p) => p.key === key) || null;

// ---- cleaning what an editor typed ----------------------------------------------------------------------------------------
const oneLine = (v) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim() : '');
const multiLine = (v) => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim() : '');

/**
 * Check the edit form. Returns { values, errors } like every other form in the app. The server runs this whatever the browser checked.
 * @param {Record<string, unknown>} body  req.body
 */
function validatePageText(body = {}) {
  const errors = {};
  const values = { summary: oneLine(body.summary), lead: oneLine(body.lead), body: multiLine(body.body), note: oneLine(body.note) };
  if (!values.summary) errors.summary = 'Write a short summary (one sentence).';
  else if (values.summary.length > LIMITS.summary) errors.summary = `The summary can be at most ${LIMITS.summary} characters. It is ${values.summary.length}.`;
  if (!values.lead) errors.lead = 'Write the opening sentence for the page.';
  else if (values.lead.length > LIMITS.lead) errors.lead = `The opening can be at most ${LIMITS.lead} characters. It is ${values.lead.length}.`;
  if (!values.body) errors.body = 'The page text cannot be empty.';
  else if (values.body.length > LIMITS.bodyMax) errors.body = `The page text can be at most ${LIMITS.bodyMax} characters. It is ${values.body.length}.`;
  if (values.note.length > LIMITS.note) errors.note = `The note can be at most ${LIMITS.note} characters.`;
  return { values, errors };
}

const toText = (row) => ({ summary: row.page_summary, lead: row.page_lead, body: row.page_body });

// ---- reading ------------------------------------------------------------------------------------------------------------------
/** The live text of every page that has a published version: { 'pillar-education': { summary, lead, body, version }, ... }. */
async function getPublished(pool) {
  const { rows } = await pool.query(`SELECT page_key, version_number, page_summary, page_lead, page_body FROM page_versions WHERE version_status = 'published'`);
  return Object.fromEntries(rows.map((r) => [r.page_key, { ...toText(r), version: r.version_number }]));
}

/** The pillars with any published text laid over the built-in text. Anything not published keeps its built-in words. */
function mergePillars(pillars, published) {
  return pillars.map((p) => {
    const live = published[`pillar-${p.slug}`];
    return live ? { ...p, summary: live.summary, lead: live.lead, body: live.body } : p;
  });
}

/** What the public pages use. NEVER throws: if the database cannot be read the visitor still gets the built-in text. */
async function livePillars(pool, log = console) {
  try { return mergePillars(PILLARS, await getPublished(pool)); }
  catch (err) { log.error(`[page-text] could not read published text, using the built-in text: ${err.message}`); return PILLARS; }
}

/** One page's whole state for the admin screens: built-in text, the live version, the draft, and the history (newest first). */
async function getPageState(pool, key) {
  const page = pageByKey(key);
  if (!page) return null;
  const { rows } = await pool.query(
    `SELECT v.page_version_id, v.version_number, v.version_status, v.version_note, v.page_summary, v.page_lead, v.page_body,
            v.created_at, v.updated_at, v.published_at, c.user_email AS created_by_email, p.user_email AS published_by_email
       FROM page_versions v
       LEFT JOIN users c ON c.user_id = v.created_by
       LEFT JOIN users p ON p.user_id = v.published_by
      WHERE v.page_key = $1 ORDER BY v.version_number DESC`, [key]);
  return { page, versions: rows, draft: rows.find((r) => r.version_status === 'draft') || null, published: rows.find((r) => r.version_status === 'published') || null };
}

/** For the list screen: each page with whether it has a live version and whether a draft is waiting. */
async function listPages(pool) {
  const { rows } = await pool.query(`SELECT page_key, version_status, version_number, published_at, updated_at FROM page_versions WHERE version_status IN ('draft', 'published')`);
  return PAGES.map((page) => {
    const mine = rows.filter((r) => r.page_key === page.key);
    return { page, published: mine.find((r) => r.version_status === 'published') || null, draft: mine.find((r) => r.version_status === 'draft') || null };
  });
}

// ---- writing ------------------------------------------------------------------------------------------------------------------
/** Save the editor's text into the page's draft (making the draft if there is none). Returns the draft's version number. */
async function saveDraft(pool, key, values, userId) {
  if (!pageByKey(key)) throw Object.assign(new Error('Unknown page.'), { status: 404 });
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    // Lock this page's rows while we work out the next number, so two editors saving at once cannot pick the same one.
    await db.query('SELECT 1 FROM page_versions WHERE page_key = $1 FOR UPDATE', [key]);
    const updated = await db.query(
      `UPDATE page_versions SET page_summary = $2, page_lead = $3, page_body = $4, version_note = $5, updated_at = now()
        WHERE page_key = $1 AND version_status = 'draft' RETURNING version_number`, [key, values.summary, values.lead, values.body, values.note || null]);
    let number = updated.rows[0] && updated.rows[0].version_number;
    if (!number) {
      number = (await db.query(
        `INSERT INTO page_versions (page_key, version_number, page_summary, page_lead, page_body, version_note, created_by)
         VALUES ($1::text, (SELECT coalesce(max(version_number), 0) + 1 FROM page_versions WHERE page_key = $1::text), $2, $3, $4, $5, $6) RETURNING version_number`,
        [key, values.summary, values.lead, values.body, values.note || null, userId])).rows[0].version_number;
    }
    await db.query('COMMIT');
    return number;
  } catch (err) { await db.query('ROLLBACK').catch(() => {}); throw err; } finally { db.release(); }
}

/** Make the draft the live version. The old live version becomes "replaced" and stays in the history. Returns the new live version number, or null if there is no draft. */
async function publishDraft(pool, key, userId) {
  if (!pageByKey(key)) throw Object.assign(new Error('Unknown page.'), { status: 404 });
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    await db.query('SELECT 1 FROM page_versions WHERE page_key = $1 FOR UPDATE', [key]);
    const draft = (await db.query(`SELECT page_version_id, version_number FROM page_versions WHERE page_key = $1 AND version_status = 'draft'`, [key])).rows[0];
    if (!draft) { await db.query('ROLLBACK'); return null; }
    // Order matters: free the "one published" slot first, then take it.
    await db.query(`UPDATE page_versions SET version_status = 'replaced' WHERE page_key = $1 AND version_status = 'published'`, [key]);
    await db.query(`UPDATE page_versions SET version_status = 'published', published_by = $2, published_at = now() WHERE page_version_id = $1`, [draft.page_version_id, userId]);
    await db.query('COMMIT');
    return draft.version_number;
  } catch (err) { await db.query('ROLLBACK').catch(() => {}); throw err; } finally { db.release(); }
}

/** Throw away the draft (the live version and the history are untouched). Returns true if there was one. */
async function discardDraft(pool, key) {
  if (!pageByKey(key)) throw Object.assign(new Error('Unknown page.'), { status: 404 });
  const { rowCount } = await pool.query(`DELETE FROM page_versions WHERE page_key = $1 AND version_status = 'draft'`, [key]);
  return rowCount > 0;
}

/** Copy an older version into the draft (replacing the draft that is there). Returns the draft's number, or null if that version is not this page's. */
async function restoreVersion(pool, key, versionId, userId) {
  if (!pageByKey(key)) throw Object.assign(new Error('Unknown page.'), { status: 404 });
  const old = (await pool.query(`SELECT version_number, page_summary, page_lead, page_body FROM page_versions WHERE page_version_id = $1 AND page_key = $2`, [versionId, key])).rows[0];
  if (!old) return null;
  return saveDraft(pool, key, { summary: old.page_summary, lead: old.page_lead, body: old.page_body, note: `Restored from version ${old.version_number}` }, userId);
}

module.exports = { PAGES, pageByKey, LIMITS, validatePageText, getPublished, mergePillars, livePillars, getPageState, listPages, saveDraft, publishDraft, discardDraft, restoreVersion };
