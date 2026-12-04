// =====================================================================================================
// src/routes/projects.js: the Projects screen in the admin area. Mounted at /admin/projects by src/routes/admin.js, so every route
// here already has a signed-in user whose role was re-read from the database on this request.
//
//   GET  /admin/projects                  the list: each project, its pillar, its place, its status, and how many field entries it has
//   GET  /admin/projects/new              POST /admin/projects            add a project (editor, admin)
//   GET  /admin/projects/:id/edit         POST /admin/projects/:id        change one (editor, admin)
//   POST /admin/projects/:id/delete       remove one (admin only, and only when it has no field entries)
//   GET  /admin/projects/places/suggest?q=  as-you-type suggestions from OUR data only: saved places and each province's main town
//                                           (editor, admin; JSON). With no q it lists the main towns, shown when the search box is focused.
//   GET  /admin/projects/places/search?q=   find a town: saved places first, then OpenStreetMap (editor, admin; JSON for the place picker)
//   GET  /admin/projects/places/reverse?lat=&lng=   name the town at a pin dropped on the map (editor, admin; JSON)
//
// WHY: the field app records visits against a project or business. The phone's pick-list (GET /api/field/lookups) is exactly the
// planned, active and paused projects, so without a way to add them nobody could record anything. The place a project is in (town,
// province, and an optional map position) also feeds the public "Our Work" map.
//
// The place is chosen with the place picker (search or a pin on a map: src/lib/geocode.js, public/js/place-picker.js), which fills the same
// town, province, latitude and longitude boxes that can also be typed by hand. If a place with that town and province already exists it is reused (and given the map position if it had none
// or a new one is typed); otherwise it is created. Every change is written to the audit log.
// =====================================================================================================
const express = require('express');
const { PROJECT_ACCESS } = require('../lib/tables');
const { audit } = require('../lib/audit');
const { validateProject, PILLAR_OPTIONS, STATUS_OPTIONS } = require('../lib/project-form');
const { createGeocoder, inBox, MAIN_PLACES } = require('../lib/geocode');

const UNIQUE_VIOLATION = '23505';
const FOREIGN_KEY_VIOLATION = '23503';
const notFound = () => Object.assign(new Error('That project could not be found.'), { status: 404 });
const forbidden = () => Object.assign(new Error('Your role does not allow that. Ask an admin if you need it.'), { status: 403 });
const labelOf = (list, code) => (list.find(([c]) => c === code) || [code, code])[1];

/** @param {{ geocode?: ReturnType<typeof createGeocoder> }} [deps] */
function projectRoutes(pool, deps = {}) {
  const router = express.Router();
  const geocode = deps.geocode || createGeocoder();

  router.use((req, res, next) => {
    const role = req.session.user.role;
    if (!PROJECT_ACCESS.read.includes(role)) return next(forbidden());
    req.can = Object.fromEntries(['write', 'delete'].map((k) => [k, PROJECT_ACCESS[k].includes(role)]));
    Object.assign(res.locals, { can: req.can, PILLAR_OPTIONS, STATUS_OPTIONS, labelOf });
    return next();
  });
  const need = (permission) => (req, res, next) => (req.can[permission] ? next() : next(forbidden()));
  router.param('id', (req, res, next, value) => (/^\d{1,9}$/.test(value) ? next() : next(notFound())));

  const placeNames = async () => (await pool.query('SELECT DISTINCT location_town AS town, location_province AS province FROM locations ORDER BY 2, 1')).rows;

  const find = async (id) => (await pool.query(
    `SELECT p.project_id, p.project_name, p.pillar_code, p.project_status, p.project_start_date, p.project_budget_usd, p.project_public_description,
            l.location_town, l.location_province, l.location_latitude, l.location_longitude
       FROM projects p LEFT JOIN locations l ON l.location_id = p.location_id WHERE p.project_id = $1`, [id])).rows[0];

  /** The values shown in the form for a saved project (dates as plain year-month-day text). */
  const formValues = (row) => ({
    project_name: row.project_name, pillar_code: row.pillar_code, project_status: row.project_status,
    project_start_date: row.project_start_date ? new Date(row.project_start_date).toISOString().slice(0, 10) : '',
    project_budget_usd: row.project_budget_usd === null ? '' : row.project_budget_usd,
    project_public_description: row.project_public_description || '',
    location_town: row.location_town || '', location_province: row.location_province || '',
    location_latitude: row.location_latitude === null ? '' : row.location_latitude, location_longitude: row.location_longitude === null ? '' : row.location_longitude,
  });

  const renderForm = async (res, mode, values, errors, id = null, status = 200) => {
    res.status(status).render('admin/projects/form', { title: mode === 'new' ? 'Add a Project' : 'Edit Project', mode, values, errors, id, places: await placeNames() });
  };

  // Find the place with this town and province, or make it. A typed map position replaces a missing or old one; a blank one never erases.
  async function resolvePlace(db, place) {
    if (!place) return null;
    const { rows: [row] } = await db.query(
      `INSERT INTO locations (location_town, location_province, location_latitude, location_longitude) VALUES ($1, $2, $3, $4)
       ON CONFLICT (location_town, location_province) DO UPDATE SET
         location_latitude = coalesce(EXCLUDED.location_latitude, locations.location_latitude),
         location_longitude = coalesce(EXCLUDED.location_longitude, locations.location_longitude)
       RETURNING location_id`, [place.town, place.province, place.latitude, place.longitude]);
    return row.location_id;
  }

  // Create or update a project (one function for both, so they follow the same rules). The checks run on the server whatever the browser did; the place and the project are saved in ONE transaction, so a project can never be left pointing at a place that failed to save. A duplicate name is reported as a form error, not a crash, and every change is written to the audit log.
  async function save(req, res, mode, id) {
    const { values, errors } = validateProject(req.body);
    if (Object.keys(errors).length) return renderForm(res, mode, req.body, errors, id, 422);
    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      const locationId = await resolvePlace(db, values.place);
      const params = [values.pillar_code, locationId, values.project_name, values.project_status, values.project_start_date, values.project_budget_usd, values.project_public_description];
      let projectId = id;
      if (mode === 'new') {
        projectId = (await db.query(`INSERT INTO projects (pillar_code, location_id, project_name, project_status, project_start_date, project_budget_usd, project_public_description) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING project_id`, params)).rows[0].project_id;
      } else {
        const { rowCount } = await db.query(`UPDATE projects SET pillar_code = $1, location_id = $2, project_name = $3, project_status = $4, project_start_date = $5, project_budget_usd = $6, project_public_description = $7 WHERE project_id = $8`, [...params, id]);
        if (!rowCount) { await db.query('ROLLBACK'); throw notFound(); }
      }
      await db.query('COMMIT');
      await audit(pool, req, `project_${mode === 'new' ? 'created' : 'updated'}`, `${values.project_name} (id ${projectId}, ${values.pillar_code}, ${values.project_status})`);
      req.flash('success', `${mode === 'new' ? 'Added' : 'Saved'} the project "${values.project_name}".`);
      return res.redirect('/admin/projects');
    } catch (err) {
      await db.query('ROLLBACK').catch(() => {});
      if (err.code === UNIQUE_VIOLATION) return renderForm(res, mode, req.body, { project_name: 'A project with this name already exists. Choose a different name.' }, id, 422);
      throw err;
    } finally { db.release(); }
  }

  router.get('/', async (req, res) => {
    const { rows } = await pool.query(
      `SELECT p.project_id, p.project_name, p.pillar_code, p.project_status, l.location_town, l.location_province, (l.location_latitude IS NOT NULL) AS on_map,
              (SELECT count(*)::int FROM field_entries e WHERE e.project_id = p.project_id) AS entries
         FROM projects p LEFT JOIN locations l ON l.location_id = p.location_id ORDER BY p.project_name`);
    res.render('admin/projects/list', { title: 'Projects', rows });
  });

  // ---- the place picker (views/admin/projects/form.ejs + public/js/place-picker.js) ------------------------------------------------
  // Both answer JSON: { places: [{ town, province, lat, lng, label, saved }], lookup: 'ok' | 'unavailable' }. A place we already have
  // keeps OUR spelling of its province, so picking it reuses that place instead of making a near-duplicate ("Western" vs "Western Province").
  const savedByTown = async (towns) => (towns.length ? (await pool.query(
    `SELECT DISTINCT ON (lower(location_town)) location_town AS town, location_province AS province, location_latitude::float8 AS lat, location_longitude::float8 AS lng
       FROM locations WHERE lower(location_town) = ANY($1) ORDER BY lower(location_town), location_id`, [towns.map((t) => t.toLowerCase())])).rows : []);
  const useSaved = (found, saved) => found.map((p) => {
    const s = saved.find((x) => x.town.toLowerCase() === p.town.toLowerCase());
    return s ? { ...p, town: s.town, province: s.province, label: `${s.town}, ${s.province}`, saved: true } : { ...p, saved: false };
  });

  // As-you-type suggestions. This NEVER calls OpenStreetMap: Nominatim's usage policy forbids autocomplete against its free service,
  // so typing only searches our own saved places and the fixed list of main towns (src/lib/geocode.js MAIN_PLACES). OpenStreetMap is
  // asked only when the person presses Search (/places/search above), at most once a second and cached.
  router.get('/places/suggest', need('write'), async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 80) : '';
    const words = q.toLowerCase();
    const mainHits = MAIN_PLACES.filter((p) => !words || p.town.toLowerCase().includes(words) || p.province.toLowerCase().includes(words));
    const { rows: mine } = words ? await pool.query(
      `SELECT DISTINCT ON (lower(location_town), lower(location_province)) location_town AS town, location_province AS province,
              location_latitude::float8 AS lat, location_longitude::float8 AS lng
         FROM locations WHERE location_town ILIKE $1 OR location_province ILIKE $1
        ORDER BY lower(location_town), lower(location_province), location_id LIMIT 8`, [`%${q.replace(/[\\%_]/g, '\\$&')}%`]) : { rows: [] };
    // A main town we already use keeps our spelling and our position (so choosing it reuses that place).
    const saved = useSaved(mainHits, await savedByTown(mainHits.map((p) => p.town)));
    const places = [];
    const add = (p) => { if (!places.some((x) => x.label.toLowerCase() === p.label.toLowerCase())) places.push(p); };
    mine.forEach((m) => add({ town: m.town, province: m.province, lat: m.lat, lng: m.lng, label: `${m.town}, ${m.province}`, saved: true }));
    saved.forEach((p) => {
      const ours = p.saved && mine.find((m) => m.town.toLowerCase() === p.town.toLowerCase());
      add(ours ? { ...p, lat: ours.lat ?? p.lat, lng: ours.lng ?? p.lng } : p);
    });
    res.json({ places: places.slice(0, 10), main: !words });
  });

  // Place search for the project form: places SR&C already uses come first (with their saved position), then new ones from OpenStreetMap through our server. If the map service is down, the answer says so and the saved places still work.
  router.get('/places/search', need('write'), async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 80) : '';
    if (q.length < 2) return res.status(400).json({ error: 'Type at least two letters.' });
    const pattern = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
    const { rows: mine } = await pool.query(
      `SELECT location_town AS town, location_province AS province, location_latitude::float8 AS lat, location_longitude::float8 AS lng
         FROM locations WHERE location_town ILIKE $1 ORDER BY location_town LIMIT 5`, [pattern]);
    const looked = await geocode.search(q);
    const found = useSaved(looked.places, await savedByTown(looked.places.map((p) => p.town)));
    // Saved places first (with OpenStreetMap's position when we have none of our own), then new ones from the map service.
    const places = mine.map((m) => {
      const osm = found.find((p) => p.saved && p.town === m.town);
      const pos = m.lat !== null && m.lng !== null ? { lat: m.lat, lng: m.lng } : osm ? { lat: osm.lat, lng: osm.lng } : { lat: null, lng: null };
      return { town: m.town, province: m.province, ...pos, label: `${m.town}, ${m.province}`, saved: true };
    });
    for (const p of found) if (!places.some((x) => x.label === p.label)) places.push(p);
    res.json({ places: places.slice(0, 10), lookup: looked.ok ? 'ok' : 'unavailable' });
  });

  // Name the spot where staff dropped a pin. Refuses a position outside the Solomon Islands before asking the outside service anything.
  router.get('/places/reverse', need('write'), async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!inBox(lat, lng)) return res.status(400).json({ error: 'That spot is outside the Solomon Islands.' });
    const looked = await geocode.reverse(lat, lng);
    const places = useSaved(looked.places, await savedByTown(looked.places.map((p) => p.town)));
    res.json({ places: places.slice(0, 1), lookup: looked.ok ? 'ok' : 'unavailable' });
  });

  router.get('/new', need('write'),(req, res) => renderForm(res, 'new', { project_status: 'active', pillar_code: '' }, {}));
  router.post('/', need('write'), (req, res) => save(req, res, 'new', null));

  router.get('/:id/edit', need('write'), async (req, res) => {
    const row = await find(req.params.id);
    if (!row) throw notFound();
    return renderForm(res, 'edit', formValues(row), {}, Number(req.params.id));
  });
  router.post('/:id', need('write'), (req, res) => save(req, res, 'edit', Number(req.params.id)));

  // Delete a project, admins only. The database refuses if field entries point at it (nothing is ever orphaned), and the screen then tells staff to set the status to Completed instead.
  router.post('/:id/delete', need('delete'), async (req, res) => {
    const row = await find(req.params.id);
    if (!row) throw notFound();
    try {
      await pool.query('DELETE FROM projects WHERE project_id = $1', [req.params.id]);
    } catch (err) {
      if (err.code === FOREIGN_KEY_VIOLATION) {
        req.flash('error', `"${row.project_name}" has field entries recorded against it, so it cannot be deleted. Set its status to Completed instead.`);
        return res.redirect('/admin/projects');
      }
      throw err;
    }
    await audit(pool, req, 'project_deleted', `${row.project_name} (id ${row.project_id})`);
    req.flash('success', `Deleted the project "${row.project_name}".`);
    return res.redirect('/admin/projects');
  });

  return router;
}

module.exports = { projectRoutes };
