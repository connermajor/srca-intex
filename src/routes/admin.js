// =====================================================================================================
// src/routes/admin.js: the signed-in admin area, where Create / Read / Update / Delete happens.
//
//   GET  /admin                     the staff dashboard: what is waiting on you today, and this week's follow-ups
//   GET  /admin/insights            the headline metric (field entries waiting for review), trends, impact, supporters and field operations
//   GET  /admin/metrics             the page's old address: a permanent redirect to /admin/insights (keeps old links and bookmarks working)
//   GET  /admin/help                the how-to video for staff, with captions and a transcript (every role)
//   GET  /admin/:table              READ    a table of every row (with search)
//   GET  /admin/:table/new          a blank form to add a row
//   POST /admin/:table              CREATE  saves the new row
//   GET  /admin/:table/:id/edit     the form filled with a row's current values
//   POST /admin/:table/:id          UPDATE  saves the changes
//   POST /admin/:table/:id/delete   DELETE  removes the row
//   /admin/crm/...                  the lite CRM has its own screens (src/routes/crm.js), mounted before ":table"
//
// ":table" is any table described in tables.js. The same code serves every table. Most tables are numbered (":id" is a whole
// number); a table keyed by a code (pillars, roles) says what its codes look like with `pkPattern`, and ":id" is that code.
// Every route here requires a signed-in user, and every POST is protected by the CSRF check in server setup.
// =====================================================================================================
const express = require('express');
const bcrypt = require('bcryptjs');
const { TABLES, accessFor, RECORD_TABLES } = require('../lib/tables');
const { audit } = require('../lib/audit');
const { titleCase } = require('../lib/format');
const { getDashboardMetrics, getReviewBacklog, getWaitingBreakdown, getSyncHealth, getHistory, getInsights, HISTORY_WEEKS } = require('../lib/metrics');
const charts = require('../lib/charts');
const { getUsdToSbd } = require('../lib/fx');
const { validateForm, blankValues } = require('../lib/validate');
const { requireLogin } = require('../middleware');
const { BCRYPT_ROUNDS } = require('../initDb');
const { crmRoutes } = require('./crm');
const { reviewRoutes } = require('./review');
const { projectRoutes } = require('./projects');
const { crmSummary, followUpsDue, STAGES, CONTACT_TYPES } = require('../lib/crm');
const { SUPPORT_TYPES } = require('../lib/inquiry');
const helpVideo = require('../lib/help-video');

const notFound = () => Object.assign(new Error('That page could not be found.'), { status: 404 });
const forbidden = () => Object.assign(new Error('Your role does not allow that. Ask an admin if you need it.'), { status: 403 });
const UNIQUE_VIOLATION = '23505';   // the PostgreSQL error code for "this value must be unique"
const FK_VIOLATION = '23503';       // "other rows still point at this one" (on delete), or "the row you linked to is gone" (on save)
const CHECK_VIOLATION = '23514';    // a CHECK rule in the schema refused the values
/** The friendly message for a duplicate value, per table (users: email; organizations: name). */
const uniqueErrors = (cfg) => cfg.uniqueMessage || { user_email: 'Someone already uses that email.' };
/** The words that name one row in messages and the audit log: the table's own `rowLabel` (donations: amount and date), or one column. */
const labelOf = (cfg, row) => String(cfg.rowLabel ? cfg.rowLabel(row) : row[cfg.labelField] ?? '');
/** A DATE column as the YYYY-MM-DD a date box shows. pg reads a DATE as local midnight, so the local parts are the right day. */
const dayText = (v) => (v instanceof Date
  ? `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}` : (v ?? ''));

/** @param {{ getUsdToSbd?: () => Promise<object|null> }} [deps]  the exchange-rate lookup can be swapped for a fake in tests, so tests never touch the internet */
function adminRoutes(pool, deps = {}) {
  const lookupRate = deps.getUsdToSbd || getUsdToSbd;
  const router = express.Router();
  router.use(requireLogin);                         // nothing below works unless someone is signed in

  // Check the person's role in the DATABASE on every admin request, not just at sign in. That way a demoted or deleted
  // person loses access immediately instead of keeping an 8-hour session with their old role.
  router.use(async (req, res, next) => {
    const { rows: [row] } = await pool.query('SELECT user_role FROM users WHERE user_id = $1', [req.session.user.id]);
    if (!row) {                                     // the account was deleted while they were signed in
      req.session.destroy(() => res.redirect('/login'));
      return;
    }
    req.session.user.role = row.user_role;
    res.locals.user = req.session.user;
    // The "Records" tabs in the sidebar: only the tables this person's role may read (so a viewer never sees a Students link).
    res.locals.recordTabs = RECORD_TABLES.filter((key) => accessFor(TABLES[key]).read.includes(row.user_role))
      .map((key) => ({ href: TABLES[key].base, label: TABLES[key].title }));
    // How many field entries are waiting for a decision, for the "Field Review (3)" link in the sidebar. One cheap count per admin page.
    res.locals.pendingReview = (await pool.query(`SELECT count(*)::int AS n FROM field_entries WHERE field_entry_review_status = 'pending'`)).rows[0].n;
    next();
  });

  // Only an admin may continue (used by the audit log).
  const requireAdmin = (req, res, next) => (req.session.user.role === 'admin' ? next() : next(forbidden()));
  // Only a role that may WRITE this table may continue (used by every route that changes data).
  const requireWrite = (req, res, next) => (req.canWrite ? next() : next(forbidden()));
  // Only a role that may DELETE from this table (defaults to the writers; narrower for tables with people's data).
  const requireDelete = (req, res, next) => (req.canDelete ? next() : next(forbidden()));

  // Turn ":table" into its description (or a 404 for a table that does not exist).
  router.param('table', (req, res, next, key) => {
    if (!Object.hasOwn(TABLES, key)) return next(notFound());
    req.cfg = TABLES[key];
    const access = accessFor(req.cfg);
    if (!access.read.includes(req.session.user.role)) return next(forbidden());
    req.canWrite = access.write.includes(req.session.user.role);
    req.canDelete = access.delete.includes(req.session.user.role);
    res.locals.canWrite = req.canWrite;
    res.locals.canDelete = req.canDelete;
    return next();
  });
  // ":id" must be a plain whole number, or for a table keyed by a code, a code in that table's own shape (checked before any SQL runs).
  // Express runs the ":table" step first, so req.cfg is already known here.
  router.param('id', (req, res, next, id) => {
    const coded = req.cfg && req.cfg.pkPattern;
    if (!(coded || /^\d{1,9}$/).test(id)) return next(notFound());
    req.rowId = coded ? id : Number(id);
    return next();
  });

  // Which columns to SELECT (users never include the password hash).
  const selectList = (cfg) => (cfg.selectColumns || ['*']).join(', ');

  /** Find one row by id, or null. */
  async function findRow(cfg, id) {
    const { rows } = await pool.query(`SELECT ${selectList(cfg)} FROM ${cfg.table} WHERE ${cfg.pk} = $1`, [id]);
    return rows[0] || null;
  }

  /** The choices for every foreign-key dropdown on this table ({ column: [{ value, label }] }). Each query is a fixed string from
   *  tables.js (`refs`), so nothing from the request reaches the SQL. Values are text so they compare directly with what a form sends. */
  async function loadRefs(cfg) {
    const entries = Object.entries(cfg.refs || {});
    const results = await Promise.all(entries.map(([, sql]) => pool.query(sql)));
    return Object.fromEntries(entries.map(([col], i) => [col, results[i].rows.map((r) => ({ value: String(r.value), label: r.label }))]));
  }

  /** A row from the database as the form shows it: dates as YYYY-MM-DD, stamps as ticked or not, ids as text. */
  function formValues(cfg, row) {
    const values = { ...row };
    for (const f of cfg.fields) {
      if (f.type === 'date') values[f.name] = dayText(row[f.name]);
      else if (f.type === 'stamp') values[f.name] = Boolean(row[f.name]);
      else if (f.type === 'ref' || f.type === 'number') values[f.name] = row[f.name] == null ? '' : String(row[f.name]);
    }
    return values;
  }

  /**
   * Turn each "stamp" field (true or false from the form) into the timestamp the column stores. Ticking it records the time;
   * it keeps the ORIGINAL time if it was already set (so "unsubscribed on Nov 2" stays true proof of when consent was withdrawn).
   * A stamp that `follows` another field (a story's published time follows its status) is set when that field has the value;
   * when it moves on (archived), the original time is kept as history. A plain stamp that is unticked is cleared.
   */
  function applyStamps(cfg, values, existing) {
    for (const f of cfg.fields) {
      if (f.type !== 'stamp') continue;
      const before = existing ? existing[f.name] : null;
      const on = f.follows ? values[f.follows.field] === f.follows.value : values[f.name] === true;
      if (on) values[f.name] = before || new Date();
      else if (f.follows && existing) delete values[f.name];
      else values[f.name] = null;
    }
  }

  /** A database rule refused a save: show it on the form instead of an error page. Returns null for any other error. */
  function saveError(cfg, err) {
    if (err.code === UNIQUE_VIOLATION) return uniqueErrors(cfg);
    if (err.code === FK_VIOLATION) return { _form: 'Something you chose from a list no longer exists. Choose again.' };
    if (err.code === CHECK_VIOLATION) return { _form: cfg.checkMessage || 'Those values are not allowed together. Check the form and try again.' };
    return null;
  }

  // ---- dashboard: the first page after signing in -------------------------------------------------------------------
  // Top to bottom: "Needs You Today" (every count that means someone is waiting, each linking to where the work happens), then the
  // follow-ups due this week beside your last sign-in and the exchange rate. The totals live on /admin/insights and the sidebar links to
  // every section, so the dashboard repeats neither. Admin-only numbers are only fetched for admins (inside getDashboardMetrics).
  router.get('/', async (req, res) => {
    const now = new Date();
    // The exchange rate never stops the page: it has its own timeout and cache, and a failure just shows "Unavailable".
    const [metrics, fx, crm, followUps, backlog] = await Promise.all([
      getDashboardMetrics(pool, req.session.user), lookupRate().catch(() => null), crmSummary(pool, { now }), followUpsDue(pool),
      getReviewBacklog(pool, { now })]);
    res.render('admin/dashboard', { title: 'Dashboard', metrics, fx, crm, followUps, backlog, asOf: now });
  });

  // ---- insights: the headline metric, its trends, and what the work adds up to (docs/is401/staff-dashboard.md) ----------------------
  // Every role signed in may read it (a viewer sees the same numbers, with read-only wording). Everything on it is a count or a sum.
  // The account-security numbers and the newest audit lines are admin-only, so they live on the Audit Log page instead.
  router.get('/insights', async (req, res) => {
    // One `now` for every number on the page, so the "as of" time printed is true for all of them.
    const now = new Date();
    // The period is one of a fixed list (8, 12 or 26 weeks); anything else in the query string is ignored.
    const asked = Number.parseInt(req.query.weeks, 10);
    const weeks = HISTORY_WEEKS.includes(asked) ? asked : 12;
    const [crm, backlog, waiting, sync, history, insights] = await Promise.all([
      crmSummary(pool, { now }), getReviewBacklog(pool, { now }), getWaitingBreakdown(pool), getSyncHealth(pool, { now }),
      getHistory(pool, { now, weeks }), getInsights(pool, { now, weeks })]);
    res.render('admin/insights', { title: 'Insights', crm, backlog, waiting, sync, history, insights, charts, asOf: now,
      names: { stage: Object.fromEntries(STAGES), type: Object.fromEntries(CONTACT_TYPES), support: Object.fromEntries(SUPPORT_TYPES) } });
  });
  // The page was called Metrics until December 2026. Only the known range survives the redirect, so nothing from the request is echoed.
  router.get('/metrics', (req, res) => {
    const asked = Number.parseInt(req.query.weeks, 10);
    res.redirect(301, HISTORY_WEEKS.includes(asked) ? `/admin/insights?weeks=${asked}` : '/admin/insights');
  });

  // ---- the audit log (admins only, read only), with the account-security numbers at the top ----------------------------------
  router.get('/audit', requireAdmin, async (req, res) => {
    const [{ rows }, metrics] = await Promise.all([
      pool.query('SELECT audit_id, created_at, actor_email, action, detail, ip FROM audit_log ORDER BY audit_id DESC LIMIT 300'),
      getDashboardMetrics(pool, req.session.user)]);
    res.render('admin/audit', { title: 'Audit Log', rows, security: metrics.admin });
  });

  // ---- Help: the narrated how-to video and its transcript (src/lib/help-video.js). Every signed-in role may watch it. ---------------
  // Registered before ":table" so "help" is never looked up as a table.
  router.get('/help', (req, res) => {
    res.render('admin/help', { title: 'Help', video: helpVideo.VIDEO, chapters: helpVideo.transcript(), clock: helpVideo.clock });
  });

  // ---- the lite CRM (its own screens; registered before ":table" so "crm" is never looked up as a table) ----------------
  // Organizations live inside the CRM (/admin/crm/organizations) but are still served by the generic table screens below. A
  // path-less step rewrites the URL to /partner_orgs so ":table" handles it (a rewrite inside one router is not undone, unlike a mount path).
  // Old links and bookmarks to /admin/partner_orgs... redirect to the new address (GET only; a form posted from an old page still saves).
  router.use((req, res, next) => {
    const query = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
    const old = /^\/partner_orgs(\/.*)?$/.exec(req.path);
    if (old && req.method === 'GET') return res.redirect(301, `${TABLES.partner_orgs.base}${old[1] || ''}${query}`);
    const moved = /^\/crm\/organizations(\/.*)?$/.exec(req.path);
    if (moved) req.url = `/partner_orgs${moved[1] || ''}${query}`;
    return next();
  });
  router.use('/crm', crmRoutes(pool, { triage: deps.triage, nextStep: deps.nextStep, mailer: deps.mailer, siteUrl: deps.siteUrl }));
  // ---- the field review queue: approve or reject what the field app sent (also before ":table") ------------------------------
  router.use('/review', reviewRoutes(pool, { photoStore: deps.photoStore }));
  // ---- the projects the field app records against, and their places (also before ":table") ---------------------------------------
  router.use('/projects', projectRoutes(pool, { geocode: deps.geocode }));

  // ---- READ: the list -------------------------------------------------------------------------------
  router.get('/:table', async (req, res) => {
    const cfg = req.cfg;
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 80) : '';
    const params = [];
    let where = '';
    if (q) {
      params.push(`%${q.replace(/[\\%_]/g, '\\$&')}%`);
      // ::text lets the same search box find numbers and dates too (a donation by amount, a receipt by vendor or amount).
      where = `WHERE ${cfg.search.map((c) => `${c}::text ILIKE $1`).join(' OR ')}`;
    }
    const [{ rows }, refs] = await Promise.all([
      pool.query(`SELECT ${selectList(cfg)} FROM ${cfg.table} ${where} ORDER BY ${cfg.orderBy}`, params), loadRefs(cfg)]);
    res.render('admin/list', { title: `Maintain ${cfg.title}`, cfg, rows, q, refs, labelOf });
  });

  // ---- CREATE: blank form, then save ----------------------------------------------------------------
  router.get('/:table/new', requireWrite, async (req, res) => {
    res.render('admin/form', { title: `Add a ${titleCase(req.cfg.singular)}`, cfg: req.cfg, mode: 'new', values: blankValues(req.cfg.fields), errors: {}, rowId: null,
      refs: await loadRefs(req.cfg) });
  });

  router.post('/:table', requireWrite, async (req, res) => {
    const cfg = req.cfg;
    const refs = await loadRefs(cfg);
    const { values, errors } = validateForm(cfg.fields, req.body, false, refs);
    if (Object.keys(errors).length) return renderForm(res, cfg, 'new', req.body, errors, null, 422, { refs });

    const toSave = { ...values };
    if (cfg.key === 'users') toSave.user_password = await bcrypt.hash(values.user_password, BCRYPT_ROUNDS);   // never store the plain password
    applyStamps(cfg, toSave, null);
    // Who wrote it comes from the session, never from the form (a story's author).
    if (cfg.createdBy) toSave[cfg.createdBy] = req.session.user.id;

    const cols = Object.keys(toSave);
    try {
      await pool.query(
        `INSERT INTO ${cfg.table} (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')})`,
        cols.map((c) => toSave[c]));
    } catch (err) {
      const shown = saveError(cfg, err);
      if (shown) return renderForm(res, cfg, 'new', req.body, shown, null, 422, { refs });
      throw err;
    }
    await audit(pool, req, `${cfg.key}_created`, `${labelOf(cfg, values)}${cfg.key === 'users' ? ` (role ${values.user_role})` : ''}`);
    req.flash('success', `Added the ${cfg.singular} "${labelOf(cfg, values)}".`);
    return res.redirect(cfg.base);
  });

  // ---- UPDATE: form filled with the current values, then save ---------------------------------------
  router.get('/:table/:id/edit', requireWrite, async (req, res) => {
    const [row, refs] = await Promise.all([findRow(req.cfg, req.rowId), loadRefs(req.cfg)]);
    if (!row) throw notFound();
    res.render('admin/form', { title: `Edit ${titleCase(req.cfg.singular)}`, cfg: req.cfg, mode: 'edit', values: formValues(req.cfg, row), errors: {}, rowId: req.rowId, refs });
  });

  router.post('/:table/:id', requireWrite, async (req, res) => {
    const cfg = req.cfg;
    const existing = await findRow(cfg, req.rowId);
    if (!existing) throw notFound();

    const refs = await loadRefs(cfg);
    const more = { refs, existing: formValues(cfg, existing) };
    const { values, errors } = validateForm(cfg.fields, req.body, true, refs);
    if (Object.keys(errors).length) return renderForm(res, cfg, 'edit', req.body, errors, req.rowId, 422, more);

    if (cfg.key === 'users' && existing.user_role === 'admin' && values.user_role !== 'admin') {
      const { rows: [{ n }] } = await pool.query("SELECT count(*)::int AS n FROM users WHERE user_role = 'admin'");
      if (n <= 1) return renderForm(res, cfg, 'edit', req.body, { user_role: 'You cannot remove the last admin. Make someone else an admin first.' }, req.rowId, 422, more);
    }

    const toSave = { ...values };
    if (cfg.key === 'users' && values.user_password) toSave.user_password = await bcrypt.hash(values.user_password, BCRYPT_ROUNDS);
    applyStamps(cfg, toSave, existing);

    const cols = Object.keys(toSave);
    const sets = cols.map((c, i) => `${c} = $${i + 1}`);
    if (cfg.touch) sets.push(`${cfg.touch} = now()`);               // e.g. updated_at
    try {
      await pool.query(`UPDATE ${cfg.table} SET ${sets.join(', ')} WHERE ${cfg.pk} = $${cols.length + 1}`, [...cols.map((c) => toSave[c]), req.rowId]);
    } catch (err) {
      const shown = saveError(cfg, err);
      if (shown) return renderForm(res, cfg, 'edit', req.body, shown, req.rowId, 422, more);
      throw err;
    }
    // If you edited your own account, keep the name/email shown in the page header up to date.
    if (cfg.key === 'users' && req.rowId === req.session.user.id) {
      req.session.user = { ...req.session.user, email: values.user_email, name: `${values.user_first_name} ${values.user_last_name}`, role: values.user_role };
    }
    const roleNote = cfg.key === 'users' && existing.user_role !== values.user_role ? `, role ${existing.user_role} to ${values.user_role}` : '';
    // A locked field (a pillar's code) is not in `values`, so the label falls back to the row as it was.
    const label = labelOf(cfg, { ...existing, ...values });
    await audit(pool, req, `${cfg.key}_updated`, `${label} (id ${req.rowId})${roleNote}`);
    req.flash('success', `Saved the ${cfg.singular} "${label}".`);
    return res.redirect(cfg.base);
  });

  // ---- reset someone's two-step verification (lost phone and no recovery codes) ---------------------------------
  router.post('/users/:id/reset-mfa', requireAdmin, async (req, res) => {
    const { rowCount } = await pool.query(
      "UPDATE users SET mfa_enabled = FALSE, mfa_secret_enc = NULL, mfa_last_step = 0, mfa_recovery_hashes = '[]' WHERE user_id = $1", [req.rowId]);
    if (!rowCount) throw notFound();
    await audit(pool, req, 'mfa_reset', `user id ${req.rowId}`);
    req.flash('success', 'Two-step verification was reset. They will set it up again at their next sign in.');
    return res.redirect('/admin/users');
  });

  // ---- DELETE ---------------------------------------------------------------------------------------
  router.post('/:table/:id/delete', requireDelete, async (req, res) => {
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
      if (existing.user_role === 'admin') {
        const { rows: [{ n: admins }] } = await pool.query("SELECT count(*)::int AS n FROM users WHERE user_role = 'admin'");
        if (admins <= 1) {
          req.flash('error', 'You cannot delete the last admin.');
          return res.redirect('/admin/users');
        }
      }
    }
    // Rows the site's own code depends on (the three pillars the public pages and the field app are built around) are never deleted,
    // even when nothing in the database points at them yet.
    if (cfg.protectedKeys && cfg.protectedKeys.includes(req.rowId)) {
      req.flash('error', cfg.protectedMessage || `The ${cfg.singular} "${labelOf(cfg, existing)}" is built into the site, so it cannot be deleted.`);
      return res.redirect(cfg.base);
    }
    try {
      await pool.query(`DELETE FROM ${cfg.table} WHERE ${cfg.pk} = $1`, [req.rowId]);
    } catch (err) {
      // e.g. an organization that still has donations, or a town a project is in: the database refuses (a foreign key), and we say
      // so instead of showing an error page. Nothing is deleted, so no history is lost by accident.
      if (err.code !== FK_VIOLATION) throw err;
      req.flash('error', `The ${cfg.singular} "${labelOf(cfg, existing)}" ${cfg.inUseMessage || 'still has records linked to it (for example donations)'}, so it was not deleted.`);
      return res.redirect(cfg.base);
    }
    await audit(pool, req, `${cfg.key}_deleted`, `${labelOf(cfg, existing)} (id ${req.rowId})`);
    req.flash('success', `Deleted the ${cfg.singular} "${labelOf(cfg, existing)}".`);
    return res.redirect(cfg.base);
  });

  return router;
}

/**
 * Show the form again with error messages, keeping what the person typed.
 * (The password is never sent back to the page.) `refs` are the dropdown choices; `existing` is the row as saved, for the fields
 * the form shows but never sends (a locked code, a stamp that follows the status).
 */
function renderForm(res, cfg, mode, submitted, errors, rowId, status, { refs = {}, existing = {} } = {}) {
  const values = {};
  for (const f of cfg.fields) {
    values[f.name] = (f.lockOnEdit && mode === 'edit') || (f.type === 'stamp' && f.follows) ? existing[f.name]
      : f.type === 'checkbox' || f.type === 'stamp' ? (submitted[f.name] === 'on' || submitted[f.name] === 'true')
        : f.type === 'password' ? '' : (typeof submitted[f.name] === 'string' ? submitted[f.name] : '');
  }
  return res.status(status).render('admin/form', { title: mode === 'new' ? `Add a ${titleCase(cfg.singular)}` : `Edit ${titleCase(cfg.singular)}`, cfg, mode, values, errors, rowId, refs });
}

module.exports = { adminRoutes };
