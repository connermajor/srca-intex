// =====================================================================================================
// src/routes/review.js: the field review queue in the admin area ("Field Review"). Mounted at /admin/review by src/routes/admin.js, so
// every route here already has a signed-in user whose role was re-read from the database on this request.
//
//   GET  /admin/review                    the queue: entries from the field app, filtered by status (default: pending, oldest first)
//   GET  /admin/review/:id                one entry: the numbers, the note, consent, place, and its photos
//   GET  /admin/review/photos/:photoId    one photo's bytes (editors and admins only; the photo's entry must have recorded consent)
//   POST /admin/review/:id/approve        pending  -> approved   (editor, admin)
//   POST /admin/review/:id/reject         pending  -> rejected   (editor, admin)
//   POST /admin/review/:id/reopen         approved or rejected -> pending again, to fix a mistake (editor, admin)
//
// WHY THIS PAGE EXISTS: the brief says public results are calculated ONLY from approved field entries. Everything the field app sends starts
// as "pending", and only a person here can approve it. The public map and numbers read the "approved" ones and nothing else.
//
// A decision only applies if the entry is still in the state the person was looking at (the UPDATE names the state it expects). So when two
// people open the same entry, the second to click gets a friendly "already decided" message instead of silently overwriting the first.
// Every decision is written to the audit log with who made it. Who may do what comes from REVIEW_ACCESS in src/lib/tables.js.
// =====================================================================================================
const express = require('express');
const { REVIEW_ACCESS } = require('../lib/tables');
const { audit } = require('../lib/audit');
const { isJpeg } = require('../lib/photo-store');

const STATUSES = ['pending', 'approved', 'rejected'];
const ENTRY_TYPES = { visit: 'Visit', people_served: 'People Served', business_metrics: 'Business Metrics', story: 'Story' };
const METRIC_LABELS = { people_served: 'People Served', employees: 'Employees', hours: 'Hours', monthly_revenue: 'Monthly Revenue (SBD)' };
const notFound = () => Object.assign(new Error('That entry could not be found.'), { status: 404 });
const forbidden = () => Object.assign(new Error('Your role does not allow that. Ask an admin if you need it.'), { status: 403 });

function reviewRoutes(pool, { photoStore }) {
  const router = express.Router();

  router.use((req, res, next) => {
    const role = req.session.user.role;
    if (!REVIEW_ACCESS.read.includes(role)) return next(forbidden());
    req.review = { write: REVIEW_ACCESS.write.includes(role), photos: REVIEW_ACCESS.photos.includes(role) };
    res.locals.can = req.review;
    res.locals.ENTRY_TYPES = ENTRY_TYPES; res.locals.METRIC_LABELS = METRIC_LABELS;
    return next();
  });
  const need = (permission) => (req, res, next) => (req.review[permission] ? next() : next(forbidden()));
  for (const name of ['id', 'photoId']) router.param(name, (req, res, next, value) => (/^\d{1,9}$/.test(value) ? next() : next(notFound())));

  // ---- the queue ---------------------------------------------------------------------------------------------------------------------
  router.get('/', async (req, res) => {
    const status = STATUSES.includes(req.query.status) || req.query.status === 'all' ? req.query.status : 'pending';
    const { rows: countRows } = await pool.query('SELECT field_entry_review_status AS status, count(*)::int AS n FROM field_entries GROUP BY 1');
    const counts = Object.fromEntries(STATUSES.map((s) => [s, 0])); for (const r of countRows) if (r.status in counts) counts[r.status] = r.n;
    const where = status === 'all' ? '' : 'WHERE e.field_entry_review_status = $1';
    // Pending: oldest first (first in, first reviewed). Everything else: newest first.
    const order = status === 'pending' ? 'e.field_entry_synced_at ASC' : 'e.field_entry_synced_at DESC';
    const { rows } = await pool.query(
      `SELECT e.field_entry_id AS id, e.field_entry_date AS entry_date, e.field_entry_type AS type, e.field_entry_review_status AS status,
              e.field_entry_consent_recorded AS consent, e.field_entry_includes_child AS child, p.project_name, l.location_town AS town,
              nullif(trim(u.user_first_name || ' ' || u.user_last_name), '') AS recorder,
              (SELECT count(*)::int FROM field_entry_photos ph WHERE ph.field_entry_id = e.field_entry_id) AS photos
         FROM field_entries e JOIN projects p ON p.project_id = e.project_id LEFT JOIN locations l ON l.location_id = e.location_id
         LEFT JOIN users u ON u.user_id = e.field_entry_recorded_by ${where} ORDER BY ${order} LIMIT 200`,
      status === 'all' ? [] : [status]);
    res.render('admin/review/list', { title: 'Field Review', rows, counts, status, statuses: STATUSES });
  });

  // ---- a photo (registered before "/:id" so "photos" is never read as an entry number) -----------------------------------------
  router.get('/photos/:photoId', need('photos'), async (req, res) => {
    const { rows: [photo] } = await pool.query(
      `SELECT ph.photo_s3_key AS key FROM field_entry_photos ph JOIN field_entries e ON e.field_entry_id = ph.field_entry_id
        WHERE ph.photo_id = $1 AND e.field_entry_consent_recorded`, [req.params.photoId]);   // no recorded consent, no photo, whatever the role
    const bytes = photo ? await photoStore.get(photo.key) : null;
    if (!bytes || !isJpeg(bytes)) throw notFound();                                           // only ever send real JPEG bytes
    res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, no-store', 'Content-Disposition': 'inline' }).send(bytes);
  });

  // ---- one entry ---------------------------------------------------------------------------------------------------------------------
  router.get('/:id', async (req, res) => {
    const { rows: [entry] } = await pool.query(
      `SELECT e.*, p.project_name, p.pillar_code, l.location_town AS town, l.location_province AS province,
              nullif(trim(u.user_first_name || ' ' || u.user_last_name), '') AS recorder,
              nullif(trim(r.user_first_name || ' ' || r.user_last_name), '') AS reviewer
         FROM field_entries e JOIN projects p ON p.project_id = e.project_id LEFT JOIN locations l ON l.location_id = e.location_id
         LEFT JOIN users u ON u.user_id = e.field_entry_recorded_by LEFT JOIN users r ON r.user_id = e.field_entry_reviewed_by
        WHERE e.field_entry_id = $1`, [req.params.id]);
    if (!entry) throw notFound();
    const { rows: metrics } = await pool.query('SELECT metric_type, metric_value FROM field_entry_metrics WHERE field_entry_id = $1 ORDER BY metric_type', [entry.field_entry_id]);
    const { rows: photos } = await pool.query('SELECT photo_id, photo_bytes FROM field_entry_photos WHERE field_entry_id = $1 ORDER BY photo_id', [entry.field_entry_id]);
    // The next entry waiting, so staff can keep going without going back to the list.
    const { rows: [next] } = await pool.query(
      `SELECT field_entry_id AS id FROM field_entries WHERE field_entry_review_status = 'pending' AND field_entry_id <> $1 ORDER BY field_entry_synced_at ASC LIMIT 1`, [entry.field_entry_id]);
    res.render('admin/review/show', { title: `Entry ${entry.field_entry_id}`, entry, metrics, photos, nextId: next ? next.id : null });
  });

  // ---- decisions ---------------------------------------------------------------------------------------------------------------------
  // name: the URL word; from: the states the entry may be in; to: the state it moves to; verb: for the message and the audit log
  const DECISIONS = {
    approve: { from: ['pending'], to: 'approved', verb: 'approved' },
    reject: { from: ['pending'], to: 'rejected', verb: 'rejected' },
    reopen: { from: ['approved', 'rejected'], to: 'pending', verb: 'sent back to pending' },
  };
  for (const [name, d] of Object.entries(DECISIONS)) {
    router.post(`/:id/${name}`, need('write'), async (req, res) => {
      const reason = typeof req.body.reason === 'string' ? req.body.reason.trim().slice(0, 200) : '';
      const reopening = d.to === 'pending';
      const { rowCount } = await pool.query(
        `UPDATE field_entries SET field_entry_review_status = $2, field_entry_reviewed_by = $3, field_entry_reviewed_at = $4
          WHERE field_entry_id = $1 AND field_entry_review_status = ANY($5)`,
        [req.params.id, d.to, reopening ? null : req.session.user.id, reopening ? null : new Date(), d.from]);
      if (rowCount === 0) {
        const { rowCount: exists } = await pool.query('SELECT 1 FROM field_entries WHERE field_entry_id = $1', [req.params.id]);
        if (!exists) throw notFound();
        req.flash('error', `Entry ${req.params.id} was already decided by someone else, or has changed. Its current state is shown below.`);
        return res.redirect(`/admin/review/${req.params.id}`);
      }
      await audit(pool, req, `field_entry_${name}`, `entry ${req.params.id}${reason ? `: ${reason}` : ''}`);
      req.flash('success', `Entry ${req.params.id} ${d.verb}.`);
      // After a decision, go straight to the next entry waiting (or the queue when there is none), so reviewing is one click per entry.
      if (!reopening) {
        const { rows: [next] } = await pool.query(`SELECT field_entry_id AS id FROM field_entries WHERE field_entry_review_status = 'pending' ORDER BY field_entry_synced_at ASC LIMIT 1`);
        return res.redirect(next ? `/admin/review/${next.id}` : '/admin/review');
      }
      return res.redirect(`/admin/review/${req.params.id}`);
    });
  }

  return router;
}

module.exports = { reviewRoutes, STATUSES };
