// =====================================================================================================
// src/routes/projects.js: the Projects screen in the admin area. Mounted at /admin/projects by src/routes/admin.js, so every route
// here already has a signed-in user whose role was re-read from the database on this request.
//
//   GET  /admin/projects                  the list: each project, its pillar, its place, its status, and how many field entries it has
//   GET  /admin/projects/new              POST /admin/projects            add a project (editor, admin)
//   GET  /admin/projects/:id/edit         POST /admin/projects/:id        change one (editor, admin)
//   POST /admin/projects/:id/delete       remove one (admin only, and only when it has no field entries)
//
// WHY: the field app records visits against a project or business. The phone's pick-list (GET /api/field/lookups) is exactly the
// planned, active and paused projects, so without a way to add them nobody could record anything. The place a project is in (town,
// province, and an optional map position) also feeds the public "Where We Work" map.
//
// The place is typed as text. If a place with that town and province already exists it is reused (and given the map position if it had none
// or a new one is typed); otherwise it is created. Every change is written to the audit log.
// =====================================================================================================
const express = require('express');
const { PROJECT_ACCESS } = require('../lib/tables');
const { audit } = require('../lib/audit');
const { validateProject, PILLAR_OPTIONS, STATUS_OPTIONS } = require('../lib/project-form');

const UNIQUE_VIOLATION = '23505';
const FOREIGN_KEY_VIOLATION = '23503';
const notFound = () => Object.assign(new Error('That project could not be found.'), { status: 404 });
const forbidden = () => Object.assign(new Error('Your role does not allow that. Ask an admin if you need it.'), { status: 403 });
const labelOf = (list, code) => (list.find(([c]) => c === code) || [code, code])[1];

function projectRoutes(pool) {
  const router = express.Router();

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
    `SELECT p.project_id, p.project_name, p.pillar_code, p.project_status, p.project_start_date, p.project_budget_usd,
            l.location_town, l.location_province, l.location_latitude, l.location_longitude
       FROM projects p LEFT JOIN locations l ON l.location_id = p.location_id WHERE p.project_id = $1`, [id])).rows[0];

  /** The values shown in the form for a saved project (dates as plain year-month-day text). */
  const formValues = (row) => ({
    project_name: row.project_name, pillar_code: row.pillar_code, project_status: row.project_status,
    project_start_date: row.project_start_date ? new Date(row.project_start_date).toISOString().slice(0, 10) : '',
    project_budget_usd: row.project_budget_usd === null ? '' : row.project_budget_usd,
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

  async function save(req, res, mode, id) {
    const { values, errors } = validateProject(req.body);
    if (Object.keys(errors).length) return renderForm(res, mode, req.body, errors, id, 422);
    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      const locationId = await resolvePlace(db, values.place);
      const params = [values.pillar_code, locationId, values.project_name, values.project_status, values.project_start_date, values.project_budget_usd];
      let projectId = id;
      if (mode === 'new') {
        projectId = (await db.query(`INSERT INTO projects (pillar_code, location_id, project_name, project_status, project_start_date, project_budget_usd) VALUES ($1, $2, $3, $4, $5, $6) RETURNING project_id`, params)).rows[0].project_id;
      } else {
        const { rowCount } = await db.query(`UPDATE projects SET pillar_code = $1, location_id = $2, project_name = $3, project_status = $4, project_start_date = $5, project_budget_usd = $6 WHERE project_id = $7`, [...params, id]);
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

  router.get('/new', need('write'), (req, res) => renderForm(res, 'new', { project_status: 'active', pillar_code: '' }, {}));
  router.post('/', need('write'), (req, res) => save(req, res, 'new', null));

  router.get('/:id/edit', need('write'), async (req, res) => {
    const row = await find(req.params.id);
    if (!row) throw notFound();
    return renderForm(res, 'edit', formValues(row), {}, Number(req.params.id));
  });
  router.post('/:id', need('write'), (req, res) => save(req, res, 'edit', Number(req.params.id)));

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
