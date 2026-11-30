// =====================================================================================================
// src/routes/admin.js: the signed-in admin area, where Create / Read / Update / Delete happens.
//
//   GET  /admin                     dashboard with the "Maintain ..." buttons
//   GET  /admin/:table              READ    a table of every row (with search)
//   GET  /admin/:table/new          a blank form to add a row
//   POST /admin/:table              CREATE  saves the new row
//   GET  /admin/:table/:id/edit     the form filled with a row's current values
//   POST /admin/:table/:id          UPDATE  saves the changes
//   POST /admin/:table/:id/delete   DELETE  removes the row
//
// ":table" is any table described in tables.js. The same code serves every table.
// Every route here requires a signed-in user, and every POST is protected by the CSRF check in server setup.
// =====================================================================================================
const express = require('express');
const bcrypt = require('bcryptjs');
const { TABLES } = require('../lib/tables');
const { validateForm, blankValues } = require('../lib/validate');
const { requireLogin } = require('../middleware');
const { BCRYPT_ROUNDS } = require('../initDb');

const notFound = () => Object.assign(new Error('That page could not be found.'), { status: 404 });
const UNIQUE_VIOLATION = '23505';   // the PostgreSQL error code for "this value must be unique"

function adminRoutes(pool) {
  const router = express.Router();
  router.use(requireLogin);                         // nothing below works unless someone is signed in

  // Turn ":table" into its description (or a 404 for a table that does not exist).
  router.param('table', (req, res, next, key) => {
    if (!Object.hasOwn(TABLES, key)) return next(notFound());
    req.cfg = TABLES[key];
    return next();
  });
  // ":id" must be a plain whole number.
  router.param('id', (req, res, next, id) => {
    if (!/^\d{1,9}$/.test(id)) return next(notFound());
    req.rowId = Number(id);
    return next();
  });

  // Which columns to SELECT (users never include the password hash).
  const selectList = (cfg) => (cfg.selectColumns || ['*']).join(', ');

  /** Find one row by id, or null. */
  async function findRow(cfg, id) {
    const { rows } = await pool.query(`SELECT ${selectList(cfg)} FROM ${cfg.table} WHERE ${cfg.pk} = $1`, [id]);
    return rows[0] || null;
  }

  // ---- dashboard ------------------------------------------------------------------------------------
  router.get('/', async (req, res) => {
    const counts = {};
    for (const cfg of Object.values(TABLES)) {
      const { rows: [{ n }] } = await pool.query(`SELECT count(*)::int AS n FROM ${cfg.table}`);
      counts[cfg.key] = n;
    }
    res.render('admin/dashboard', { title: 'Admin', tables: Object.values(TABLES), counts });
  });

  // ---- READ: the list -------------------------------------------------------------------------------
  router.get('/:table', async (req, res) => {
    const cfg = req.cfg;
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 80) : '';
    const params = [];
    let where = '';
    if (q) {
      params.push(`%${q.replace(/[\\%_]/g, '\\$&')}%`);
      where = `WHERE ${cfg.search.map((c) => `${c} ILIKE $1`).join(' OR ')}`;
    }
    const { rows } = await pool.query(`SELECT ${selectList(cfg)} FROM ${cfg.table} ${where} ORDER BY ${cfg.orderBy}`, params);
    res.render('admin/list', { title: `Maintain ${cfg.title}`, cfg, rows, q });
  });

  // ---- CREATE: blank form, then save ----------------------------------------------------------------
  router.get('/:table/new', (req, res) => {
    res.render('admin/form', { title: `Add a ${req.cfg.singular}`, cfg: req.cfg, mode: 'new', values: blankValues(req.cfg.fields), errors: {}, rowId: null });
  });

  router.post('/:table', async (req, res) => {
    const cfg = req.cfg;
    const { values, errors } = validateForm(cfg.fields, req.body, false);
    if (Object.keys(errors).length) return renderForm(res, cfg, 'new', req.body, errors, null, 422);

    const toSave = { ...values };
    if (cfg.key === 'users') toSave.user_password = await bcrypt.hash(values.user_password, BCRYPT_ROUNDS);   // never store the plain password

    const cols = Object.keys(toSave);
    try {
      await pool.query(
        `INSERT INTO ${cfg.table} (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')})`,
        cols.map((c) => toSave[c]));
    } catch (err) {
      if (err.code === UNIQUE_VIOLATION) return renderForm(res, cfg, 'new', req.body, { user_email: 'Someone already uses that email.' }, null, 422);
      throw err;
    }
    req.flash('success', `Added the ${cfg.singular} "${values[cfg.labelField]}".`);
    return res.redirect(`/admin/${cfg.key}`);
  });

  // ---- UPDATE: form filled with the current values, then save ---------------------------------------
  router.get('/:table/:id/edit', async (req, res) => {
    const row = await findRow(req.cfg, req.rowId);
    if (!row) throw notFound();
    res.render('admin/form', { title: `Edit ${req.cfg.singular}`, cfg: req.cfg, mode: 'edit', values: row, errors: {}, rowId: req.rowId });
  });

  router.post('/:table/:id', async (req, res) => {
    const cfg = req.cfg;
    const existing = await findRow(cfg, req.rowId);
    if (!existing) throw notFound();

    const { values, errors } = validateForm(cfg.fields, req.body, true);
    if (Object.keys(errors).length) return renderForm(res, cfg, 'edit', req.body, errors, req.rowId, 422);

    const toSave = { ...values };
    if (cfg.key === 'users' && values.user_password) toSave.user_password = await bcrypt.hash(values.user_password, BCRYPT_ROUNDS);

    const cols = Object.keys(toSave);
    const sets = cols.map((c, i) => `${c} = $${i + 1}`);
    if (cfg.touch) sets.push(`${cfg.touch} = now()`);               // e.g. updated_at
    try {
      await pool.query(`UPDATE ${cfg.table} SET ${sets.join(', ')} WHERE ${cfg.pk} = $${cols.length + 1}`, [...cols.map((c) => toSave[c]), req.rowId]);
    } catch (err) {
      if (err.code === UNIQUE_VIOLATION) return renderForm(res, cfg, 'edit', req.body, { user_email: 'Someone already uses that email.' }, req.rowId, 422);
      throw err;
    }
    // If you edited your own account, keep the name/email shown in the page header up to date.
    if (cfg.key === 'users' && req.rowId === req.session.user.id) {
      req.session.user = { ...req.session.user, email: values.user_email, name: `${values.user_first_name} ${values.user_last_name}` };
    }
    req.flash('success', `Saved the ${cfg.singular} "${values[cfg.labelField]}".`);
    return res.redirect(`/admin/${cfg.key}`);
  });

  // ---- DELETE ---------------------------------------------------------------------------------------
  router.post('/:table/:id/delete', async (req, res) => {
    const cfg = req.cfg;
    const existing = await findRow(cfg, req.rowId);
    if (!existing) throw notFound();

    if (cfg.key === 'users') {
      // Two safety rules so nobody locks themselves (or everyone) out of the site.
      if (req.rowId === req.session.user.id) {
        req.flash('error', 'You cannot delete the account you are signed in with.');
        return res.redirect('/admin/users');
      }
      const { rows: [{ n }] } = await pool.query('SELECT count(*)::int AS n FROM users');
      if (n <= 1) {
        req.flash('error', 'You cannot delete the last user.');
        return res.redirect('/admin/users');
      }
    }
    await pool.query(`DELETE FROM ${cfg.table} WHERE ${cfg.pk} = $1`, [req.rowId]);
    req.flash('success', `Deleted the ${cfg.singular} "${existing[cfg.labelField]}".`);
    return res.redirect(`/admin/${cfg.key}`);
  });

  return router;
}

/**
 * Show the form again with error messages, keeping what the person typed.
 * (The password is never sent back to the page.)
 */
function renderForm(res, cfg, mode, submitted, errors, rowId, status) {
  const values = {};
  for (const f of cfg.fields) {
    values[f.name] = f.type === 'checkbox' ? (submitted[f.name] === 'on' || submitted[f.name] === 'true')
      : f.type === 'password' ? '' : (typeof submitted[f.name] === 'string' ? submitted[f.name] : '');
  }
  return res.status(status).render('admin/form', { title: mode === 'new' ? `Add a ${cfg.singular}` : `Edit ${cfg.singular}`, cfg, mode, values, errors, rowId });
}

module.exports = { adminRoutes };
