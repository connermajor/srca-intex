// tests/projects.test.js: the Projects screen (/admin/projects) and its form rules, against a real PostgreSQL.
// What matters: staff can create the projects the field app records against (without them the phone's list is empty), the place a project is in is
// reused rather than duplicated, only the right roles may change or delete, a project with field entries can never be deleted, and every change is audited.
// Needs TEST_DATABASE_URL (this test wipes that database). Skipped otherwise.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const { startApp, browser } = require('./helpers');
const { validateProject } = require('../src/lib/project-form');

const skip = process.env.TEST_DATABASE_URL ? false : 'TEST_DATABASE_URL is not set';
let app, admin, editor, viewer;
const q = (sql, params) => app.pool.query(sql, params);
const good = (extra = {}) => ({ project_name: 'Tetere School Fees', pillar_code: 'education', project_status: 'active', project_start_date: '2026-11-01', project_budget_usd: '2500.50',
  location_town: 'Tetere', location_province: 'Guadalcanal', location_latitude: '-9.4167', location_longitude: '160.2333', ...extra });
const create = (who, fields) => who.submit('/admin/projects/new', '/admin/projects', fields);
const idOf = async (name) => (await q('SELECT project_id AS id FROM projects WHERE project_name = $1', [name])).rows[0]?.id;
const lookups = async (who) => { const h = { cookie: [...who.jar].map(([k, v]) => `${k}=${v}`).join('; ') }; return (await fetch(`${app.base}/api/field/lookups`, { headers: h })).json(); };

// ------------------------------------------------------------------------------------------------------------------ the rules on their own
test('validateProject: a good project passes and values are cleaned', () => {
  const { values, errors } = validateProject(good({ project_name: '  Tetere   School Fees  ', project_budget_usd: '$2500.505' }));
  assert.deepEqual(errors, {}); assert.equal(values.project_name, 'Tetere School Fees');
  assert.equal(values.project_budget_usd, 2500.51, 'rounded to cents'); assert.deepEqual(values.place, { town: 'Tetere', province: 'Guadalcanal', latitude: -9.4167, longitude: 160.2333 });
});

test('validateProject: optional things really are optional, and a project can have no place', () => {
  const { values, errors } = validateProject({ project_name: 'No Place Yet', pillar_code: 'job_creation', project_status: 'planned' });
  assert.deepEqual(errors, {}); assert.equal(values.place, null); assert.equal(values.project_start_date, null); assert.equal(values.project_budget_usd, null);
  assert.deepEqual(validateProject(good({ location_latitude: '', location_longitude: '' })).values.place, { town: 'Tetere', province: 'Guadalcanal', latitude: null, longitude: null }, 'a place without a map position');
});

test('validateProject: every kind of mistake is named', () => {
  const cases = [
    ['no name', { project_name: '  ' }, 'project_name', /required/], ['long name', { project_name: 'x'.repeat(161) }, 'project_name', /160/],
    ['bad pillar', { pillar_code: 'fun' }, 'pillar_code', /pillar/], ['bad status', { project_status: 'nope' }, 'project_status', /status/],
    ['impossible date', { project_start_date: '2026-02-31' }, 'project_start_date', /year-month-day/], ['negative budget', { project_budget_usd: '-5' }, 'project_budget_usd', /plain number/],
    ['text budget', { project_budget_usd: '1,000' }, 'project_budget_usd', /plain number/], ['town without province', { location_province: '' }, 'location_province', /province/],
    ['province without town', { location_town: '' }, 'location_town', /town/], ['latitude without longitude', { location_longitude: '' }, 'location_longitude', /both/],
    ['latitude out of range', { location_latitude: '95' }, 'location_latitude', /-90 to 90/], ['longitude out of range', { location_longitude: '200' }, 'location_longitude', /-180 to 180/],
    ['latitude as words', { location_latitude: 'nine south' }, 'location_latitude', /number/],
  ];
  for (const [name, change, field, pattern] of cases) { const { errors } = validateProject(good(change)); assert.match(errors[field] || '', pattern, name); }
});

// ------------------------------------------------------------------------------------------------------------------ through the real app
before(async () => {
  if (skip) return;
  app = await startApp();
  for (const [email, role] of [['editor@srca.test', 'editor'], ['viewer@srca.test', 'viewer']]) {
    await q(`INSERT INTO users (user_email, user_password, user_first_name, user_last_name, user_role) VALUES ($1, $2, 'Test', $3, $4)`, [email, bcrypt.hashSync('Project-test-pw-1', 4), role, role]);
  }
  admin = browser(app.base); await admin.login();
  editor = browser(app.base); await editor.login('editor@srca.test', 'Project-test-pw-1');
  viewer = browser(app.base); await viewer.login('viewer@srca.test', 'Project-test-pw-1');
});
after(async () => { if (app) await app.close(); });

test('the screen needs a sign-in; a viewer can look but not change; the sidebar links to it', { skip }, async () => {
  assert.equal((await browser(app.base).get('/admin/projects')).status, 302);
  const page = await viewer.get('/admin/projects'); assert.equal(page.status, 200); assert.doesNotMatch(page.text, /Add Project/); assert.match(page.text, /No Projects Yet/);
  assert.equal((await viewer.get('/admin/projects/new')).status, 403); assert.equal((await viewer.post('/admin/projects', good())).status, 403);
  assert.match((await editor.get('/admin')).text, /href="\/admin\/projects"/);
});

test('an editor adds a project with a new place: both are saved, it is audited, and the list shows it', { skip }, async () => {
  const r = await create(editor, good());
  assert.equal(r.status, 302); assert.equal(r.location, '/admin/projects');
  const row = (await q(`SELECT p.*, l.location_town, l.location_province, l.location_latitude, l.location_longitude FROM projects p JOIN locations l USING (location_id) WHERE project_name = 'Tetere School Fees'`)).rows[0];
  assert.equal(row.pillar_code, 'education'); assert.equal(row.project_status, 'active'); assert.equal(Number(row.project_budget_usd), 2500.5);
  assert.equal(`${row.location_town}, ${row.location_province}`, 'Tetere, Guadalcanal'); assert.equal(Number(row.location_latitude), -9.4167); assert.equal(Number(row.location_longitude), 160.2333);
  assert.match((await q(`SELECT detail FROM audit_log WHERE action = 'project_created' ORDER BY audit_id DESC LIMIT 1`)).rows[0].detail, /Tetere School Fees \(id \d+, education, active\)/);
  const list = await editor.get('/admin/projects'); assert.match(list.text, /Tetere School Fees/); assert.match(list.text, /Tetere, Guadalcanal/); assert.match(list.text, /<td>Yes<\/td>/);
});

test('the same place is reused, never duplicated; a typed position fills a missing one, and a blank never erases one', { skip }, async () => {
  await create(admin, good({ project_name: 'Tetere Water Tanks', pillar_code: 'basic_human_needs', location_latitude: '', location_longitude: '' }));
  assert.equal((await q(`SELECT count(*)::int AS n FROM locations WHERE location_town = 'Tetere'`)).rows[0].n, 1, 'one Tetere');
  assert.equal(Number((await q(`SELECT location_latitude AS v FROM locations WHERE location_town = 'Tetere'`)).rows[0].v), -9.4167, 'a blank position did not erase the saved one');
  await create(admin, good({ project_name: 'Malu\'u Clinic', pillar_code: 'basic_human_needs', location_town: 'Malu\'u', location_province: 'Malaita', location_latitude: '', location_longitude: '' }));
  assert.equal((await q(`SELECT location_latitude AS v FROM locations WHERE location_town = 'Malu''u'`)).rows[0].v, null, 'a new place without a position');
  await create(admin, good({ project_name: 'Malu\'u Fees', location_town: 'Malu\'u', location_province: 'Malaita', location_latitude: '-8.3333', location_longitude: '160.65' }));
  assert.equal(Number((await q(`SELECT location_latitude AS v FROM locations WHERE location_town = 'Malu''u'`)).rows[0].v), -8.3333, 'a typed position filled the missing one');
  assert.equal((await q(`SELECT count(*)::int AS n FROM locations WHERE location_town = 'Malu''u'`)).rows[0].n, 1);
});

test('mistakes: the form comes back with the error summary, what was typed, and nothing saved; a repeated name gets a friendly message', { skip }, async () => {
  const before = (await q('SELECT count(*)::int AS n FROM projects')).rows[0].n;
  const bad = await create(editor, good({ project_name: '', pillar_code: '', location_latitude: '300' }));
  assert.equal(bad.status, 422); assert.match(bad.text, /id="error-summary"/); assert.match(bad.text, /Project Name is required/); assert.match(bad.text, /Choose a pillar/); assert.match(bad.text, /href="#f-lat"/);
  assert.match(bad.text, /value="Tetere"/); assert.equal((await q('SELECT count(*)::int AS n FROM projects')).rows[0].n, before);
  const dup = await create(editor, good({ project_name: 'Tetere School Fees' }));
  assert.equal(dup.status, 422); assert.match(dup.text, /A project with this name already exists/); assert.equal((await q('SELECT count(*)::int AS n FROM projects')).rows[0].n, before);
  assert.equal((await editor.post('/admin/projects', good({ project_name: 'No Token' }))).status, 403, 'no CSRF token, no change');
});

test('A PROJECT ADDED HERE APPEARS IN THE FIELD APP: planned, active and paused show (businesses listed apart), completed ones do not', { skip }, async () => {
  await create(admin, good({ project_name: 'Honiara Cafe', pillar_code: 'job_creation', project_status: 'active', location_town: 'Honiara', location_province: 'Guadalcanal' }));
  await create(admin, good({ project_name: 'Old Finished Project', project_status: 'completed' }));
  await create(admin, good({ project_name: 'Future Wells', pillar_code: 'basic_human_needs', project_status: 'planned' }));
  const l = await lookups(editor);
  const names = (list) => list.map((p) => p.name).sort();
  assert.ok(names(l.projects).includes('Tetere School Fees') && names(l.projects).includes('Future Wells')); assert.deepEqual(names(l.businesses), ['Honiara Cafe']);
  assert.ok(![...l.projects, ...l.businesses].some((p) => p.name === 'Old Finished Project'), 'completed projects are not offered');
});

test('the public map follows approved work: a project alone makes no pin; once its work is approved it shows at the typed position', { skip }, async () => {
  await create(admin, good({ project_name: 'Gizo Clinic', pillar_code: 'basic_human_needs', location_town: 'Gizo', location_province: 'Western', location_latitude: '', location_longitude: '' }));
  await create(admin, good({ project_name: 'Auki Plan', project_status: 'planned', location_town: 'Auki', location_province: 'Malaita', location_latitude: '-8.7667', location_longitude: '160.7' }));
  const sitesNow = async () => Object.fromEntries((await (await fetch(`${app.base}/api/map`)).json()).sites.map((x) => [x.name, x]));
  assert.equal((await sitesNow()).Tetere, undefined, 'a project typed into the admin, with no approved field work, is not on the map');

  // Approved field work at each place (no phone GPS on these entries).
  for (const name of ['Tetere School Fees', 'Gizo Clinic', 'Auki Plan']) {
    await q(`INSERT INTO field_entries (field_entry_client_id, project_id, field_entry_type, field_entry_date, field_entry_consent_recorded, field_entry_review_status, field_entry_captured_at)
      SELECT gen_random_uuid(), project_id, 'visit', '2026-11-20', false, 'approved', now() FROM projects WHERE project_name = $1`, [name]);
  }
  const byName = await sitesNow();
  assert.deepEqual([byName.Tetere.lat, byName.Tetere.lng], [-9.4167, 160.2333], 'Tetere is on the map at the position that was typed');
  assert.ok(byName.Tetere.projects.some((p) => p.name === 'Tetere School Fees'), 'and shows the project with approved work');
  assert.ok(!byName.Tetere.projects.some((p) => p.name === 'Tetere Water Tanks'), 'but not a project there with no approved work');
  assert.equal(byName.Gizo, undefined, 'approved work at a place with no position and no phone GPS cannot be pinned');
  assert.ok(byName.Auki, 'a planned project (as the phone makes them) shows once its work is approved');
});

test('editing changes the project, can move it to another place, and writes an audit entry; a missing project is a 404', { skip }, async () => {
  const id = await idOf('Future Wells');
  const page = await editor.get(`/admin/projects/${id}/edit`); assert.equal(page.status, 200); assert.match(page.text, /value="Future Wells"/); assert.match(page.text, /<option value="planned" selected>/);
  const saved = await editor.submit(`/admin/projects/${id}/edit`, `/admin/projects/${id}`, good({ project_name: 'Future Wells', project_status: 'active', pillar_code: 'basic_human_needs', location_town: 'Munda', location_province: 'Western', location_latitude: '-8.3167', location_longitude: '157.2667' }));
  assert.equal(saved.status, 302);
  const row = (await q(`SELECT p.project_status, l.location_town FROM projects p JOIN locations l USING (location_id) WHERE project_id = $1`, [id])).rows[0]; assert.deepEqual(row, { project_status: 'active', location_town: 'Munda' });
  assert.match((await q(`SELECT detail FROM audit_log WHERE action = 'project_updated' ORDER BY audit_id DESC LIMIT 1`)).rows[0].detail, new RegExp(`Future Wells \\(id ${id},`));
  assert.equal((await editor.get('/admin/projects/999999/edit')).status, 404); assert.equal((await editor.get('/admin/projects/abc/edit')).status, 404);
});

test('delete: admins only, and never a project that has field entries', { skip }, async () => {
  const empty = await idOf('Old Finished Project'); const used = await idOf('Tetere School Fees');
  await q(`INSERT INTO field_entries (field_entry_client_id, project_id, field_entry_type, field_entry_date, field_entry_captured_at) VALUES (gen_random_uuid(), $1, 'visit', '2026-12-02', now())`, [used]);
  assert.equal((await editor.submit('/admin/projects', `/admin/projects/${empty}/delete`, {})).status, 403, 'an editor cannot delete');
  assert.ok(await idOf('Old Finished Project'));
  const refused = await admin.submit('/admin/projects', `/admin/projects/${used}/delete`, {}); assert.equal(refused.status, 302);
  assert.ok(await idOf('Tetere School Fees'), 'a project with entries is still there');
  assert.match((await admin.get('/admin/projects')).text, /has field entries recorded against it, so it cannot be deleted/);
  assert.equal((await admin.submit('/admin/projects', `/admin/projects/${empty}/delete`, {})).status, 302); assert.equal(await idOf('Old Finished Project'), undefined);
  assert.match((await q(`SELECT detail FROM audit_log WHERE action = 'project_deleted' ORDER BY audit_id DESC LIMIT 1`)).rows[0].detail, /Old Finished Project/);
});

test('hostile text is shown as text', { skip }, async () => {
  await create(admin, good({ project_name: '<script>alert(1)</script> Wells', location_town: '<img src=x onerror=alert(2)>', location_province: 'Isabel', location_latitude: '', location_longitude: '' }));
  const list = (await admin.get('/admin/projects')).text;
  assert.doesNotMatch(list, /<script>alert\(1\)/); assert.doesNotMatch(list, /<img src=x/); assert.match(list, /&lt;script&gt;alert\(1\)/);
});

test('the project NAME in the list opens its edit form for editors and admins (no sideways scrolling on a phone); viewers get plain text', { skip }, async () => {
  const id = await idOf('Tetere School Fees');
  const asEditor = (await editor.get('/admin/projects')).text;
  assert.ok(asEditor.includes(`data-edit-link="${id}"`) && asEditor.includes(`href="/admin/projects/${id}/edit"`), 'the name is a link to the edit form');
  assert.equal((await editor.get(`/admin/projects/${id}/edit`)).status, 200);
  const asViewer = (await viewer.get('/admin/projects')).text;
  assert.ok(!asViewer.includes('data-edit-link') && !asViewer.includes(`/admin/projects/${id}/edit`), 'a viewer is offered no edit link');
  assert.equal((await viewer.get(`/admin/projects/${id}/edit`)).status, 403, 'and the server still refuses them');
});
