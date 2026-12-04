// =====================================================================================================
// src/routes/field.js: the server side of the field app (the contract is docs/field-api.md).
//
//   GET  /api/field/lookups                                        the project and business lists, and the CSRF token
//   POST /api/field/entries                                        save one entry (safe to send twice)
//   POST /api/field/projects                                       add a project or business that is not in the list yet (safe to send twice)
//   PUT  /api/field/entries/:client_id/photos/:client_photo_id     save one photo for an entry (safe to send twice)
//
// The most important rule: NOTHING IS EVER LOST OR DOUBLED. Every entry and photo carries an id made on the phone. If the signal drops after we
// saved it but before the phone heard "ok", the phone sends it again; we recognise the id, create nothing new, and answer "already have it".
// The database enforces that too (a UNIQUE column plus ON CONFLICT DO NOTHING), so two servers receiving the same entry at the same moment still
// make exactly one row.
//
// These routes talk JSON, not web pages, so they answer errors as JSON ({ "error": "..." }) and never redirect to the sign-in page.
// =====================================================================================================
const crypto = require('node:crypto');
const express = require('express');
const { audit } = require('../lib/audit');
const { validateEntry, validateNewProject, checkPhoto, UUID, MAX_PHOTOS_PER_ENTRY } = require('../lib/field-entry');

const WRITERS = ['admin', 'editor'];       // viewers can look at the admin area but cannot record field entries
const FOREIGN_KEY_VIOLATION = '23503';

function fieldRoutes(pool, { photoStore }) {
  const router = express.Router();
  const fail = (res, status, error) => res.status(status).json({ error });
  router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });   // never let a browser or proxy reuse an answer

  // 1) Who is this? Check the role in the database on every request (a demoted or deleted person loses access at once).
  router.use(async (req, res, next) => {
    const signedIn = req.session.user;
    if (!signedIn) return fail(res, 401, 'Sign in first.');
    const { rows: [row] } = await pool.query('SELECT user_role FROM users WHERE user_id = $1', [signedIn.id]);
    if (!row) return fail(res, 401, 'Sign in first.');
    if (!WRITERS.includes(row.user_role)) return fail(res, 403, 'Your role cannot record field entries. Ask an admin.');
    req.fieldUser = { id: signedIn.id, role: row.user_role };
    next();
  });

  // 2) Anything that changes data must carry the token we handed out in /lookups (header X-CSRF-Token).
  router.use((req, res, next) => {
    if (req.method === 'GET') return next();
    const expected = req.session.csrf || '';
    const sent = String(req.get('x-csrf-token') || '');
    const ok = expected && sent.length === expected.length && crypto.timingSafeEqual(Buffer.from(sent), Buffer.from(expected));
    return ok ? next() : fail(res, 403, 'Your session token is missing or old. Open the app while online to refresh it.');
  });

  router.get('/lookups', async (req, res) => {
    const { rows } = await pool.query(
      `SELECT project_id AS id, project_name AS name, pillar_code FROM projects WHERE project_status IN ('planned', 'active', 'paused') ORDER BY project_name`);
    req.session.csrf ||= crypto.randomBytes(24).toString('hex');
    // SR&C's own businesses (the café, the farm) are projects in the job_creation pillar; the phone lists them separately.
    res.json({
      // Each project carries its pillar so the phone need not ask for it (a project belongs to exactly one pillar).
      projects: rows.filter((r) => r.pillar_code !== 'job_creation').map(({ id, name, pillar_code: pillar }) => ({ id, name, pillar })),
      businesses: rows.filter((r) => r.pillar_code === 'job_creation').map(({ id, name }) => ({ id, name })),
      csrf: req.session.csrf,
    });
  });

  // A project or business that field staff add from the phone. It is idempotent BY NAME (ignoring capital letters): if one with that name
  // already exists, even one made a moment ago by another phone or the office, that one is returned and nothing is created. New ones are
  // always "planned" with no map position, so nothing appears on the public map until office staff open the Projects screen and review it.
  router.post('/projects', express.json({ limit: '10kb' }), async (req, res) => {
    const checked = validateNewProject(req.body);
    if (!checked.ok) return fail(res, 422, checked.error);
    const p = checked.value;
    const kindOf = (pillar) => (pillar === 'job_creation' ? 'business' : 'project');
    const existing = async (db) => (await db.query('SELECT project_id AS id, project_name AS name, pillar_code FROM projects WHERE lower(project_name) = lower($1) ORDER BY project_id LIMIT 1', [p.name])).rows[0];
    const answer = (row, created) => ({ id: row.id, name: row.name, kind: kindOf(row.pillar_code), created });

    const found = await existing(pool);
    if (found) return res.status(200).json(answer(found, false));
    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      let locationId = null;
      if (p.place) {                                     // reuse the place if it exists; never change a position that is already saved
        locationId = (await db.query(
          `INSERT INTO locations (location_town, location_province) VALUES ($1, $2)
           ON CONFLICT (location_town, location_province) DO UPDATE SET location_town = locations.location_town RETURNING location_id`, [p.place.town, p.place.province])).rows[0].location_id;
      }
      const { rows: [created] } = await db.query(
        `INSERT INTO projects (pillar_code, location_id, project_name, project_status) VALUES ($1, $2, $3, 'planned') RETURNING project_id AS id, project_name AS name, pillar_code`, [p.pillar, locationId, p.name]);
      await db.query('COMMIT');
      await audit(pool, req, 'project_added_from_field', `${created.name} (id ${created.id}, ${created.pillar_code}, planned)`);
      return res.status(201).json(answer(created, true));
    } catch (err) {
      await db.query('ROLLBACK').catch(() => {});
      if (err.code === '23505') { const raced = await existing(pool); if (raced) return res.status(200).json(answer(raced, false)); }   // another phone added it at the same moment
      throw err;
    } finally {
      db.release();
    }
  });

  // Save one field entry. The steps: (1) check the fields, (2) insert the entry, and ON CONFLICT on the phone-made id means a retry inserts nothing,
  // (3) if it was new, save its numbers in the same transaction so an entry never exists without them, (4) answer 201 for new and 200 for "already had it".
  router.post('/entries', express.json({ limit: '100kb' }), async (req, res) => {
    const checked = validateEntry(req.body);
    if (!checked.ok) return fail(res, 422, checked.error);
    const e = checked.value;

    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      // "Who recorded it" is the signed-in person. The place comes from the project (the phone's GPS is stored too, separately).
      const inserted = await db.query(
        `INSERT INTO field_entries (field_entry_client_id, project_id, location_id, field_entry_type, field_entry_date, field_entry_latitude, field_entry_longitude,
           field_entry_gps_accuracy_m, field_entry_notes, field_entry_consent_recorded, field_entry_consent_names, field_entry_includes_child,
           field_entry_guardian_consent, field_entry_recorded_by, field_entry_captured_at)
         VALUES ($1, $2, (SELECT location_id FROM projects WHERE project_id = $2), $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
         ON CONFLICT (field_entry_client_id) DO NOTHING
         RETURNING field_entry_id`,
        [e.clientId, e.projectId, e.type, e.entryDate, e.location?.lat ?? null, e.location?.lng ?? null, e.location?.accuracy ?? null, e.note || null,
          e.consent.recorded, e.consent.names, e.consent.includesChild, e.consent.guardian, req.fieldUser.id, e.capturedAt]);

      if (inserted.rowCount === 1) {
        const id = inserted.rows[0].field_entry_id;
        for (const [metric, value] of Object.entries(e.metrics)) {
          await db.query('INSERT INTO field_entry_metrics (field_entry_id, metric_type, metric_value) VALUES ($1, $2, $3)', [id, metric, value]);
        }
        await db.query('COMMIT');
        await audit(pool, req, 'field_entry_create', `entry ${id}, project ${e.projectId}, ${e.type}`);
        return res.status(201).json({ server_id: id });
      }

      // We already have this entry (the phone is retrying). Say so, and create nothing. It must be the same person's entry.
      const { rows: [existing] } = await db.query('SELECT field_entry_id, field_entry_recorded_by FROM field_entries WHERE field_entry_client_id = $1', [e.clientId]);
      await db.query('COMMIT');
      if (existing.field_entry_recorded_by !== req.fieldUser.id && req.fieldUser.role !== 'admin') return fail(res, 409, 'That entry id belongs to someone else.');
      return res.status(200).json({ server_id: existing.field_entry_id });
    } catch (err) {
      await db.query('ROLLBACK').catch(() => {});
      if (err.code === FOREIGN_KEY_VIOLATION) return fail(res, 422, 'That project or business no longer exists. Refresh the lists while online.');
      throw err;
    } finally {
      db.release();
    }
  });

  // Save one photo for an entry. The checks run cheapest and most important first: valid ids, then a real JPEG under the size limit (checkPhoto), then the entry
  // must exist and belong to this person (or an admin), and must have recorded consent. Only after all of that is the file written to S3 and its row saved.
  router.put('/entries/:clientId/photos/:photoId', express.raw({ type: 'image/jpeg', limit: '1mb' }), async (req, res) => {
    const { clientId, photoId } = req.params;
    if (!UUID.test(clientId) || !UUID.test(photoId)) return fail(res, 400, 'The entry or photo id is not valid.');
    const problem = checkPhoto(req.body);
    if (problem) return fail(res, problem.status, problem.error);

    const { rows: [entry] } = await pool.query(
      `SELECT field_entry_id, field_entry_recorded_by, field_entry_consent_recorded FROM field_entries WHERE field_entry_client_id = $1`, [clientId.toLowerCase()]);
    if (!entry) return fail(res, 404, 'That entry has not reached the server yet.');           // the phone will try the entry again, then this photo
    if (entry.field_entry_recorded_by !== req.fieldUser.id && req.fieldUser.role !== 'admin') return fail(res, 403, 'That entry belongs to someone else.');
    if (!entry.field_entry_consent_recorded) return fail(res, 422, 'This entry has no recorded consent, so a photo cannot be saved with it.');

    const { rowCount: already } = await pool.query('SELECT 1 FROM field_entry_photos WHERE client_photo_id = $1', [photoId.toLowerCase()]);
    if (already) return res.status(200).json({ ok: true });
    const { rows: [{ n }] } = await pool.query('SELECT count(*)::int AS n FROM field_entry_photos WHERE field_entry_id = $1', [entry.field_entry_id]);
    if (n >= MAX_PHOTOS_PER_ENTRY) return fail(res, 422, `An entry can have at most ${MAX_PHOTOS_PER_ENTRY} photos.`);

    // The stored name is random (never the phone's file name), and it is always in the photos/ folder: that is all the server's role may touch.
    const key = `photos/${crypto.randomUUID()}.jpg`;
    await photoStore.put(key, req.body);
    const saved = await pool.query(
      `INSERT INTO field_entry_photos (field_entry_id, client_photo_id, photo_s3_key, photo_bytes) VALUES ($1, $2, $3, $4)
       ON CONFLICT (client_photo_id) DO NOTHING RETURNING photo_id`, [entry.field_entry_id, photoId.toLowerCase(), key, req.body.length]);
    if (saved.rowCount === 0) {                                  // another request saved this photo a moment ago; drop our extra copy
      await photoStore.remove(key).catch(() => {});
      return res.status(200).json({ ok: true });
    }
    await audit(pool, req, 'field_photo_upload', `entry ${entry.field_entry_id}, photo ${saved.rows[0].photo_id}`);
    return res.status(201).json({ ok: true });
  });

  // Errors from this router (a body that is too big, broken JSON, or a crash) are answered as JSON, which is what the phone expects.
  // eslint-disable-next-line no-unused-vars
  router.use((err, req, res, next) => {
    const status = err.status && err.status >= 400 && err.status < 600 ? err.status : 500;
    if (status >= 500) console.error(err);
    const messages = { 400: 'The request was not valid JSON.', 413: 'That is larger than we accept.', 415: 'Wrong content type.' };
    res.status(status).json({ error: status < 500 ? (err.type === 'entity.parse.failed' ? messages[400] : (messages[status] || err.message)) : 'Something went wrong on our side. The app will try again later.' });
  });

  return router;
}

module.exports = { fieldRoutes };
