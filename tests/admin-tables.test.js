// =====================================================================================================
// tests/admin-tables.test.js: the generic admin screens (src/routes/admin.js) for every table registered in src/lib/tables.js in
// December 2026: donations, subscribers, stories, pillars, locations, schools, students, receipts and roles.
//   * pure rules (the new field types in src/lib/validate.js) need no database and always run
//   * end-to-end tests drive the real app against a throwaway PostgreSQL database (TEST_DATABASE_URL; it is WIPED)
// Strict about behavior (who may do what, what is saved, what is refused, what is audited); loose about wording (CLAUDE.md).
// =====================================================================================================
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { validateForm, isRealDate } = require('../src/lib/validate');
const { TABLES, accessFor, RECORD_TABLES } = require('../src/lib/tables');
const { startApp, browser } = require('./helpers');

// ---- pure rules -------------------------------------------------------------------------------------------------------
test('validate: numbers, dates and dropdowns of other tables are checked on the server', () => {
  const fields = [
    { name: 'amt', label: 'Amount', type: 'number', required: true, minValue: 0.01, maxValue: 100 },
    { name: 'lat', label: 'Latitude', type: 'number', minValue: -90, maxValue: 90 },
    { name: 'day', label: 'Date', type: 'date', required: true },
    { name: 'org', label: 'Organization', type: 'ref', required: true },
    { name: 'proj', label: 'Project', type: 'ref' },
  ];
  const refs = { org: [{ value: '7', label: 'A' }], proj: [{ value: '3', label: 'P' }] };
  const ok = validateForm(fields, { amt: ' 12.50 ', lat: '', day: '2026-12-03', org: '7', proj: '' }, false, refs);
  assert.deepEqual(ok.errors, {});
  assert.equal(ok.values.amt, '12.50');
  assert.equal(ok.values.lat, null, 'an empty optional number is NULL, not an empty string');
  assert.equal(ok.values.proj, null, 'an empty optional dropdown is NULL');
  const bad = validateForm(fields, { amt: '1e9', lat: '91', day: '2026-02-31', org: '8 OR 1=1', proj: '99' }, false, refs);
  for (const k of ['amt', 'lat', 'day', 'org', 'proj']) assert.ok(bad.errors[k], `${k} is refused`);
  assert.ok(validateForm(fields, { amt: '0', day: '2026-12-03', org: '7' }, false, refs).errors.amt, 'below the minimum');
  assert.ok(validateForm(fields, { amt: 'Infinity', day: '2026-12-03', org: '7' }, false, refs).errors.amt);
  assert.equal(isRealDate('2028-02-29'), true);
  assert.equal(isRealDate('2026-13-01'), false);
});

test('validate: a locked field is ignored on edit, a pattern is enforced, a stamp is a tick box', () => {
  const fields = [
    { name: 'code', label: 'Code', type: 'text', required: true, lockOnEdit: true, pattern: /^[a-z_]+$/ },
    { name: 'gone', label: 'Unsubscribed', type: 'stamp' },
    { name: 'pub', label: 'Published', type: 'stamp', follows: { field: 'status', value: 'published' } },
  ];
  assert.ok(validateForm(fields, { code: 'Bad Code' }).errors.code);
  const edit = validateForm(fields, { code: 'hacked', gone: 'on', pub: 'on' }, true);
  assert.deepEqual(edit.errors, {});
  assert.equal('code' in edit.values, false, 'the locked code is not saved on edit');
  assert.equal(edit.values.gone, true);
  assert.equal('pub' in edit.values, false, 'a stamp that follows another field is never taken from the form');
});

test('tables: access rules for the tables that hold money, children and site structure', () => {
  const can = (key, what, role) => accessFor(TABLES[key])[what].includes(role);
  // Donor gifts and children's records: admins only, even to read.
  for (const key of ['donations', 'students']) for (const role of ['viewer', 'editor']) assert.equal(can(key, 'read', role), false, `${role} cannot read ${key}`);
  // People's data and money records: only admins delete.
  for (const key of ['subscribers', 'stories', 'receipts', 'pillars']) assert.equal(can(key, 'delete', 'editor'), false, `editors cannot delete ${key}`);
  // Roles are read-only for everyone, and only admins see them.
  assert.deepEqual(accessFor(TABLES.roles).write, []);
  assert.deepEqual(accessFor(TABLES.roles).delete, []);
  assert.equal(can('roles', 'read', 'editor'), false);
  // Every Records table exists, and column names in each description are plain identifiers (they go into SQL).
  for (const key of RECORD_TABLES) {
    const cfg = TABLES[key];
    assert.ok(cfg, key);
    for (const name of [cfg.pk, ...cfg.fields.map((f) => f.name), ...cfg.listColumns.map((c) => c.name)]) assert.match(name, /^[a-z_]+$/, `${key}.${name}`);
  }
  assert.equal(TABLES.page_versions, undefined, 'page_versions is deliberately not a generic table');
});

// ---- end to end -------------------------------------------------------------------------------------------------------
describe('admin tables end to end', { skip: !process.env.TEST_DATABASE_URL && 'set TEST_DATABASE_URL to run the admin table end-to-end tests' }, () => {
  let ctx;
  const people = {};
  before(async () => {
    ctx = await startApp();
    const bcrypt = require('bcryptjs');
    const hash = await bcrypt.hash('Passw0rd-test', 4);
    for (const role of ['editor', 'viewer']) {
      const email = `tables-${role}@example.com`;
      const { rows: [row] } = await ctx.pool.query(
        "INSERT INTO users (user_email, user_password, user_first_name, user_last_name, user_role) VALUES ($1, $2, 'Test', $3, $3) RETURNING user_id", [email, hash, role]);
      people[role] = { id: row.user_id, email, password: 'Passw0rd-test' };
    }
  });
  after(async () => { await ctx.close(); });

  const signIn = async (who) => { const b = browser(ctx.base); if (who === 'admin') await b.login(); else await b.login(people[who].email, people[who].password); return b; };
  const one = async (sql, params = []) => (await ctx.pool.query(sql, params)).rows[0];
  const audited = async (action) => (await one('SELECT count(*)::int AS n FROM audit_log WHERE action = $1', [action])).n;
  /** Add a row through the form (GET the blank form for its CSRF token, POST it). */
  const add = (b, base, fields) => b.submit(`${base}/new`, base, fields);
  const edit = (b, base, id, fields) => b.submit(`${base}/${id}/edit`, `${base}/${id}`, fields);
  const remove = (b, base, id) => b.submit(base, `${base}/${id}/delete`, {});

  test('every Records table is in the sidebar for the roles that may read it, and each list opens', async () => {
    const admin = await signIn('admin');
    // The sidebar has one Records link; on any Records page the sub-tabs link every table in the section.
    assert.match((await admin.get('/admin')).text, /href="\/admin\/donations"/, 'the Records link opens the first table');
    const page = (await admin.get('/admin/stories')).text;
    for (const key of RECORD_TABLES) {
      assert.match(page, new RegExp(`href="${TABLES[key].base}"`), `admin sees a link to ${key}`);
      assert.equal((await admin.get(TABLES[key].base)).status, 200, `${key} list opens`);
      if (accessFor(TABLES[key]).write.includes('admin')) assert.equal((await admin.get(`${TABLES[key].base}/new`)).status, 200, `${key} add form opens`);
    }
    const viewer = await signIn('viewer');
    assert.match((await viewer.get('/admin')).text, /href="\/admin\/subscribers"/, "a viewer's Records link opens the first table they may read");
    const viewerPage = (await viewer.get('/admin/stories')).text;
    for (const key of ['donations', 'students', 'roles']) {
      assert.doesNotMatch(viewerPage, new RegExp(`href="${TABLES[key].base}"`), `no ${key} link for a viewer`);
      assert.equal((await viewer.get(TABLES[key].base)).status, 403, `viewer cannot open ${key}`);
    }
    assert.match(viewerPage, /href="\/admin\/stories"/, 'a viewer still sees the tables they may read');
  });

  test('DONATIONS: admins add, change and delete; editors and viewers cannot read the ledger', async () => {
    const admin = await signIn('admin');
    const org = (await one("INSERT INTO partner_orgs (partner_org_name) VALUES ('Island Trust') RETURNING partner_org_id")).partner_org_id;
    const proj = (await one("INSERT INTO projects (pillar_code, project_name) VALUES ('education', 'Gizo School Fees') RETURNING project_id")).project_id;
    const base = '/admin/donations';
    assert.equal((await add(admin, base, { partner_org_id: String(org), project_id: '', donation_amount_usd: '250.00', donation_date: '2026-11-20' })).status, 302);
    const d = await one('SELECT * FROM donations WHERE partner_org_id = $1', [org]);
    assert.equal(d.project_id, null, 'not designated');
    assert.equal(Number(d.donation_amount_usd), 250);
    // Bad input is refused on the server: an organization that is not in the list, a negative amount, an impossible date.
    const bad = await add(admin, base, { partner_org_id: '999999', donation_amount_usd: '-5', donation_date: '2026-02-30' });
    assert.equal(bad.status, 422);
    assert.equal((await one('SELECT count(*)::int AS n FROM donations')).n, 1);
    // The edit form shows the saved date in the date box (YYYY-MM-DD), and saving designates it to a project.
    assert.match((await admin.get(`${base}/${d.donation_id}/edit`)).text, /value="2026-11-20"/);
    assert.equal((await edit(admin, base, d.donation_id, { partner_org_id: String(org), project_id: String(proj), donation_amount_usd: '300', donation_date: '2026-11-21' })).status, 302);
    const changed = await one('SELECT * FROM donations WHERE donation_id = $1', [d.donation_id]);
    assert.equal(changed.project_id, proj); assert.equal(Number(changed.donation_amount_usd), 300);
    // The list names the organization, and search finds a gift by who gave it.
    assert.match((await admin.get(`${base}?q=island`)).text, /Island Trust/);
    for (const who of ['editor', 'viewer']) {
      const b = await signIn(who);
      assert.equal((await b.get(base)).status, 403);
      // A real CSRF token (from a page they may open), so the 403 is the role check, not the CSRF check.
      assert.equal((await b.submit('/admin/stories', base, { partner_org_id: String(org), donation_amount_usd: '1', donation_date: '2026-11-01' })).status, 403);
    }
    assert.equal((await remove(admin, base, d.donation_id)).status, 302);
    assert.equal((await one('SELECT count(*)::int AS n FROM donations')).n, 0);
    for (const a of ['donations_created', 'donations_updated', 'donations_deleted']) assert.equal(await audited(a), 1, a);
  });

  test('SUBSCRIBERS: add, mark unsubscribed (the date is kept), and only admins delete', async () => {
    const editor = await signIn('editor');
    const base = '/admin/subscribers';
    assert.equal((await add(editor, base, { subscriber_email: ' Reader@Example.COM ' })).status, 302);
    const s = await one("SELECT * FROM subscribers WHERE subscriber_email = 'reader@example.com'");
    assert.ok(s, 'stored lowercase');
    assert.equal(s.subscriber_unsubscribed_at, null);
    assert.equal((await add(editor, base, { subscriber_email: 'reader@example.com' })).status, 422, 'a duplicate email is refused');
    assert.equal((await edit(editor, base, s.subscriber_id, { subscriber_email: 'reader@example.com', subscriber_unsubscribed_at: 'on' })).status, 302);
    const first = (await one('SELECT subscriber_unsubscribed_at AS t FROM subscribers WHERE subscriber_id = $1', [s.subscriber_id])).t;
    assert.ok(first, 'unsubscribed time recorded');
    // Saving again while still ticked keeps the ORIGINAL time (proof of when they asked).
    await edit(editor, base, s.subscriber_id, { subscriber_email: 'reader@example.com', subscriber_unsubscribed_at: 'on' });
    assert.equal((await one('SELECT subscriber_unsubscribed_at AS t FROM subscribers WHERE subscriber_id = $1', [s.subscriber_id])).t.getTime(), first.getTime());
    assert.equal((await remove(editor, base, s.subscriber_id)).status, 403, 'editors cannot delete');
    assert.equal((await remove(await signIn('admin'), base, s.subscriber_id)).status, 302);
    assert.equal((await one('SELECT count(*)::int AS n FROM subscribers WHERE subscriber_id = $1', [s.subscriber_id])).n, 0);
  });

  test('STORIES: the author comes from the session, publishing records the date, only admins delete', async () => {
    const editor = await signIn('editor');
    const base = '/admin/stories';
    const r = await add(editor, base, { story_title: 'Water at Gizo', project_id: '', story_status: 'draft', story_body: 'A new tank.', story_author: '1', story_published_at: 'on' });
    assert.equal(r.status, 302);
    const s = await one("SELECT * FROM stories WHERE story_title = 'Water at Gizo'");
    assert.equal(s.story_author, people.editor.id, 'author is the signed-in editor, not the form');
    assert.equal(s.story_published_at, null, 'a draft has no published date, whatever the form sends');
    assert.equal((await edit(editor, base, s.story_id, { story_title: 'Water at Gizo', story_status: 'published', story_body: 'A new tank.' })).status, 302);
    const pub = await one('SELECT * FROM stories WHERE story_id = $1', [s.story_id]);
    assert.equal(pub.story_status, 'published'); assert.ok(pub.story_published_at, 'published date set');
    assert.equal((await edit(editor, base, s.story_id, { story_title: 'Water at Gizo', story_status: 'archived', story_body: 'A new tank.' })).status, 302);
    assert.equal((await one('SELECT story_published_at AS t FROM stories WHERE story_id = $1', [s.story_id])).t.getTime(), pub.story_published_at.getTime(), 'archiving keeps when it was published');
    const viewer = await signIn('viewer');
    assert.equal((await viewer.get(base)).status, 200);
    assert.equal((await viewer.get(`${base}/new`)).status, 403);
    assert.equal((await remove(editor, base, s.story_id)).status, 403);
    assert.equal((await remove(await signIn('admin'), base, s.story_id)).status, 302);
    assert.equal((await one('SELECT count(*)::int AS n FROM stories')).n, 0);
  });

  test('PILLARS: names change, codes never do, built-in and in-use pillars are never deleted', async () => {
    const admin = await signIn('admin');
    const base = '/admin/pillars';
    // Rename a built-in pillar; a forged code in the form is ignored.
    assert.equal((await edit(admin, base, 'job_creation', { pillar_code: 'jobs_hacked', pillar_name: 'Jobs and Businesses', pillar_slug: 'hacked' })).status, 302);
    const p = await one("SELECT * FROM pillars WHERE pillar_code = 'job_creation'");
    assert.equal(p.pillar_name, 'Jobs and Businesses'); assert.equal(p.pillar_slug, 'jobs');
    assert.equal((await one("SELECT count(*)::int AS n FROM pillars WHERE pillar_code = 'jobs_hacked'")).n, 0);
    // The three built-in pillars cannot be deleted even when nothing uses them.
    assert.equal((await one("SELECT count(*)::int AS n FROM projects WHERE pillar_code = 'job_creation'")).n, 0);
    assert.equal((await remove(admin, base, 'job_creation')).status, 302);
    assert.equal((await one("SELECT count(*)::int AS n FROM pillars WHERE pillar_code = 'job_creation'")).n, 1);
    // A new pillar: a bad code is refused; a good one is added, then deleted; one a project uses is kept.
    assert.equal((await add(admin, base, { pillar_code: 'Clean Energy!', pillar_name: 'Clean Energy', pillar_slug: 'clean-energy' })).status, 422);
    assert.equal((await add(admin, base, { pillar_code: 'clean_energy', pillar_name: 'Clean Energy', pillar_slug: 'clean-energy' })).status, 302);
    assert.equal((await add(admin, base, { pillar_code: 'clean_energy2', pillar_name: 'Clean Energy', pillar_slug: 'clean-energy-2' })).status, 422, 'duplicate name');
    await ctx.pool.query("INSERT INTO projects (pillar_code, project_name) VALUES ('clean_energy', 'Solar Pilot')");
    assert.equal((await remove(admin, base, 'clean_energy')).status, 302);
    assert.equal((await one("SELECT count(*)::int AS n FROM pillars WHERE pillar_code = 'clean_energy'")).n, 1, 'in use, so kept');
    await ctx.pool.query("DELETE FROM projects WHERE project_name = 'Solar Pilot'");
    assert.equal((await remove(admin, base, 'clean_energy')).status, 302);
    assert.equal((await one("SELECT count(*)::int AS n FROM pillars WHERE pillar_code = 'clean_energy'")).n, 0);
    // Editors cannot change site structure; a code that is not a code is a 404, before any SQL.
    const editor = await signIn('editor');
    assert.equal((await editor.get(`${base}/education/edit`)).status, 403);
    assert.equal((await admin.get(`${base}/${encodeURIComponent("x' OR 1=1")}/edit`)).status, 404);
    // The public pillar pages still work after the rename.
    assert.equal((await admin.get('/our-work')).status, 200);
  });

  test('LOCATIONS: edit town and coordinates; a location a project uses is never deleted', async () => {
    const editor = await signIn('editor');
    const base = '/admin/locations';
    assert.equal((await add(editor, base, { location_town: 'Munda', location_province: 'Western', location_latitude: '-8.33', location_longitude: '157.26' })).status, 302);
    assert.equal((await add(editor, base, { location_town: 'Munda', location_province: 'Western' })).status, 422, 'same town and province twice');
    assert.equal((await add(editor, base, { location_town: 'Nowhere', location_province: 'X', location_latitude: '123' })).status, 422, 'latitude out of range');
    const loc = await one("SELECT * FROM locations WHERE location_town = 'Munda'");
    assert.equal((await edit(editor, base, loc.location_id, { location_town: 'Munda', location_province: 'Western', location_latitude: '', location_longitude: '157.3' })).status, 302);
    const after = await one('SELECT * FROM locations WHERE location_id = $1', [loc.location_id]);
    assert.equal(after.location_latitude, null, 'a cleared coordinate is NULL'); assert.equal(Number(after.location_longitude), 157.3);
    await ctx.pool.query("INSERT INTO projects (pillar_code, location_id, project_name) VALUES ('education', $1, 'Munda Library')", [loc.location_id]);
    assert.equal((await remove(editor, base, loc.location_id)).status, 302);
    assert.equal((await one('SELECT count(*)::int AS n FROM locations WHERE location_id = $1', [loc.location_id])).n, 1, 'kept while a project uses it');
    assert.match((await editor.get(base)).text, /flash-error/);
    await ctx.pool.query("DELETE FROM projects WHERE project_name = 'Munda Library'");
    assert.equal((await remove(editor, base, loc.location_id)).status, 302);
    assert.equal((await one('SELECT count(*)::int AS n FROM locations WHERE location_id = $1', [loc.location_id])).n, 0);
  });

  test('SCHOOLS and STUDENTS: a school with students is kept; students are admins only and never named in full in the audit log', async () => {
    const admin = await signIn('admin');
    const editor = await signIn('editor');
    assert.equal((await add(editor, '/admin/schools', { school_name: 'Gizo Primary', location_id: '' })).status, 302);
    const school = await one("SELECT * FROM schools WHERE school_name = 'Gizo Primary'");
    assert.equal((await edit(editor, '/admin/schools', school.school_id, { school_name: 'Gizo Primary School', location_id: '' })).status, 302);
    assert.equal((await one('SELECT school_name FROM schools WHERE school_id = $1', [school.school_id])).school_name, 'Gizo Primary School');

    // Students: editors and viewers are shut out entirely.
    for (const b of [editor, await signIn('viewer')]) {
      assert.equal((await b.get('/admin/students')).status, 403);
      assert.equal((await b.submit('/admin/stories', '/admin/students', { student_first_name: 'X' })).status, 403);
    }
    const r = await add(admin, '/admin/students', { student_first_name: 'Mere', student_last_name: 'Tanabose', student_grade: 'Form 2', student_guardian_name: 'Ana', school_id: String(school.school_id) });
    assert.equal(r.status, 302);
    const st = await one("SELECT * FROM students WHERE student_first_name = 'Mere'");
    assert.equal(st.school_id, school.school_id);
    assert.equal((await edit(admin, '/admin/students', st.student_id, { student_first_name: 'Mere', student_last_name: 'Tanabose', student_grade: 'Form 3', school_id: String(school.school_id) })).status, 302);
    assert.equal((await one('SELECT student_grade FROM students WHERE student_id = $1', [st.student_id])).student_grade, 'Form 3');

    // A school with a student is kept; once the student is gone it can be deleted.
    assert.equal((await remove(editor, '/admin/schools', school.school_id)).status, 302);
    assert.equal((await one('SELECT count(*)::int AS n FROM schools WHERE school_id = $1', [school.school_id])).n, 1);
    assert.equal((await remove(admin, '/admin/students', st.student_id)).status, 302);
    assert.equal((await one('SELECT count(*)::int AS n FROM students')).n, 0);
    assert.equal((await remove(editor, '/admin/schools', school.school_id)).status, 302);
    assert.equal((await one('SELECT count(*)::int AS n FROM schools')).n, 0);

    const details = (await one("SELECT string_agg(detail, ' ') AS d FROM audit_log WHERE action LIKE 'students_%'")).d;
    assert.doesNotMatch(details, /Tanabose/, "a child's full last name is not in the audit log");
  });

  test('RECEIPTS: added against a field entry; only admins delete', async () => {
    const proj = (await one("INSERT INTO projects (pillar_code, project_name) VALUES ('basic_human_needs', 'Tank Build') RETURNING project_id")).project_id;
    const entry = (await one(`INSERT INTO field_entries (field_entry_client_id, project_id, field_entry_type, field_entry_date, field_entry_captured_at)
      VALUES (gen_random_uuid(), $1, 'visit', '2026-11-30', now()) RETURNING field_entry_id`, [proj])).field_entry_id;
    const editor = await signIn('editor');
    const base = '/admin/receipts';
    assert.equal((await add(editor, base, { field_entry_id: String(entry), receipt_amount: '45.5', receipt_currency: 'SBD', receipt_vendor: 'Gizo Hardware' })).status, 302);
    assert.equal((await add(editor, base, { field_entry_id: String(entry), receipt_amount: '10', receipt_currency: 'EUR' })).status, 422, 'currency not in the list');
    const rc = await one('SELECT * FROM receipts WHERE field_entry_id = $1', [entry]);
    assert.equal((await edit(editor, base, rc.receipt_id, { field_entry_id: String(entry), receipt_amount: '50', receipt_currency: 'USD', receipt_vendor: 'Gizo Hardware' })).status, 302);
    const changed = await one('SELECT * FROM receipts WHERE receipt_id = $1', [rc.receipt_id]);
    assert.equal(Number(changed.receipt_amount), 50); assert.equal(changed.receipt_currency, 'USD');
    assert.equal((await remove(editor, base, rc.receipt_id)).status, 403);
    assert.equal((await remove(await signIn('admin'), base, rc.receipt_id)).status, 302);
    assert.equal((await one('SELECT count(*)::int AS n FROM receipts')).n, 0);
  });

  test('ROLES: admins can read the list; nobody can add, change or delete a role here', async () => {
    const admin = await signIn('admin');
    const page = await admin.get('/admin/roles');
    assert.equal(page.status, 200);
    assert.doesNotMatch(page.text, /href="\/admin\/roles\/new"/);
    assert.equal((await admin.get('/admin/roles/new')).status, 403);
    assert.equal((await admin.get('/admin/roles/viewer/edit')).status, 403);
    assert.equal((await admin.submit('/admin/roles', '/admin/roles/viewer/delete', {})).status, 403);
    assert.equal((await one('SELECT count(*)::int AS n FROM roles')).n, 3);
  });
});
