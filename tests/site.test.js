// =====================================================================================================
// tests/site.test.js: end-to-end tests of the real app against a real (throwaway) PostgreSQL database.
// Run:  TEST_DATABASE_URL=postgres://postgres@localhost:5432/srca_test npm test
// The database named in TEST_DATABASE_URL is WIPED at the start, so never point it at real data.
// =====================================================================================================
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startApp, browser, ADMIN } = require('./helpers');

if (!process.env.TEST_DATABASE_URL) {
  console.log('Skipping site tests: set TEST_DATABASE_URL to a throwaway PostgreSQL database to run them.');
  process.exit(0);
}

let ctx;
before(async () => { ctx = await startApp({ loginMax: 4 }); });
after(async () => { await ctx.close(); });

const count = async (table) => (await ctx.pool.query(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n;

test('the landing page loads and has the sign-in form; health probes answer', async () => {
  const b = browser(ctx.base);
  assert.equal((await b.get('/')).status, 200);
  const home = (await b.get('/')).text;
  assert.match(home, /name="user_email"/); assert.match(home, /name="user_password"/);
  assert.equal((await b.get('/healthz')).text, 'ok');
  assert.deepEqual(JSON.parse((await b.get('/health/live')).text), { status: 'live' });
  assert.deepEqual(JSON.parse((await b.get('/health/ready')).text), { status: 'ready' });
  assert.equal((await b.get('/nope')).status, 404);
});

test('signed out: no maintain buttons exist in the page, and the admin area redirects to sign in', async () => {
  const b = browser(ctx.base);
  const home = (await b.get('/')).text;
  assert.doesNotMatch(home, /Maintain Users/);
  for (const path of ['/admin', '/admin/users', '/admin/users/new', '/admin/users/1/edit']) {
    const r = await b.get(path);
    assert.equal(r.status, 302, path); assert.equal(r.location, '/login', path);
  }
});

test('a wrong password is refused with a message; a correct login shows the maintain buttons', async () => {
  const b = browser(ctx.base);
  const bad = await b.login(ADMIN.email, 'wrong-password');
  assert.equal(bad.status, 302); assert.equal(bad.location, '/login');
  assert.match((await b.get('/')).text, /Incorrect email or password\./);
  assert.doesNotMatch((await b.get('/')).text, /Maintain Users/);

  const ok = await b.login();
  assert.equal(ok.status, 302); assert.equal(ok.location, '/admin', 'signing in lands in the staff area');
  const dash = await b.get('/admin');
  assert.equal(dash.status, 200);
  assert.match(dash.text, /Welcome back/);
  for (const label of ['Users', 'Audit Log', 'Log Out', 'View Public Site']) assert.match(dash.text, new RegExp(label), label);
  assert.match(dash.text, /class="admin-body"/, 'the staff area has its own layout');
  assert.doesNotMatch(dash.text, /class="site-header"/, 'and not the public header');
  // The public site looks the same signed in: no staff items in the header, just "Back to Admin" in the footer.
  const home = (await b.get('/')).text;
  assert.match(home, /class="site-header"/); assert.doesNotMatch(home, /Staff Admin|nav-logout/);
  assert.match(home, /href="[/]admin">.*Back to Admin</);
});

test('a login with SQL in the email field simply fails', async () => {
  const b = browser(ctx.base);
  await b.login("' OR 1=1 --", 'x');
  assert.match((await b.get('/')).text, /Incorrect email or password\./);
  assert.equal((await b.get('/admin')).status, 302);
});

test('forms without the CSRF token are rejected', async () => {
  const signedIn = browser(ctx.base); await signedIn.login();
  const before = await count('users');
  assert.equal((await signedIn.post('/admin/users', { user_email: 'x@example.com' })).status, 403);
  assert.equal(await count('users'), before, 'nothing was created');
});

test('anonymous visitors get no cookie, so logging out leaves none behind', async () => {
  const b = browser(ctx.base);
  const home = await b.get('/');
  assert.deepEqual(home.setCookie, [], 'the home page sets no cookie for a signed-out visitor');
  assert.equal(b.jar.size, 0);
  await b.login();
  assert.equal(b.jar.has('srca.sid'), true);
  await b.submit('/admin', '/logout', {});
  await b.get('/'); await b.get('/about');
  assert.equal(b.jar.size, 0, 'no cookie anywhere after logging out and browsing');
});

test('USERS: create hashes the password; duplicates, short passwords and self-delete are refused', async () => {
  const b = browser(ctx.base); await b.login();
  const make = (extra) => ({ user_first_name: 'Ada', user_last_name: 'Lovelace', user_email: 'Ada@Example.com', user_password: 'longenough1', user_role: 'editor', ...extra });

  let r = await b.submit('/admin/users/new', '/admin/users', make({ user_password: 'short' }));
  assert.equal(r.status, 422); assert.match(r.text, /at least 8 characters/);

  r = await b.submit('/admin/users/new', '/admin/users', make());
  assert.equal(r.status, 302);
  const row = (await ctx.pool.query("SELECT * FROM users WHERE user_email='ada@example.com'")).rows[0];
  assert.ok(row, 'email is stored lowercase');
  assert.notEqual(row.user_password, 'longenough1'); assert.match(row.user_password, /^\$2[aby]\$/, 'a bcrypt hash, never the password');

  r = await b.submit('/admin/users/new', '/admin/users', make());
  assert.equal(r.status, 422); assert.match(r.text, /already uses that email/);

  // The new person can sign in on their own.
  const ada = browser(ctx.base);
  await ada.login('ada@example.com', 'longenough1');
  const adaHome = (await ada.get('/admin')).text;
  assert.match(adaHome, /Signed in as <strong>Ada Lovelace/); assert.doesNotMatch(adaHome, /href="[/]admin[/]users"/, 'an editor does not get the users link');

  // Editing with a blank password keeps the old one; the list never shows hashes.
  await b.submit(`/admin/users/${row.user_id}/edit`, `/admin/users/${row.user_id}`, make({ user_first_name: 'Augusta', user_password: '' }));
  const ada2 = browser(ctx.base); await ada2.login('ada@example.com', 'longenough1');
  assert.match((await ada2.get('/admin')).text, /Signed in as/, 'old password still works');
  assert.doesNotMatch((await b.get('/admin/users')).text, /\$2[aby]\$/);

  // You cannot delete yourself.
  const me = (await ctx.pool.query('SELECT user_id FROM users WHERE user_email=$1', [ADMIN.email])).rows[0].user_id;
  await b.submit('/admin/users', `/admin/users/${me}/delete`, {});
  assert.equal(await count('users'), 2);
  assert.match((await b.get('/admin/users')).text, /cannot delete the account you are signed in with/);

  // Delete Ada: allowed. Then the last remaining user is protected.
  await b.submit('/admin/users', `/admin/users/${row.user_id}/delete`, {});
  assert.equal(await count('users'), 1);
});

test('logout removes the cookie, ends the session and hides the buttons', async () => {
  const b = browser(ctx.base); await b.login();
  assert.ok(b.jar.has('srca.sid'), 'a session cookie exists');
  const out = await b.submit('/admin', '/logout', {});
  assert.equal(out.status, 302);
  assert.ok(out.setCookie.some((c) => c.startsWith('srca.sid=') && /expires=Thu, 01 Jan 1970/i.test(c)), 'the cookie is cleared');
  assert.equal(b.jar.has('srca.sid'), false);
  const back = await b.get(out.location);
  assert.match(back.text, /class="toast flash-success"[^>]*data-toast>[^<]*<span class="toast-msg">You have been signed out[.]</, 'the sign-out message is a pop-up');
  assert.doesNotMatch(back.text, /class="notice"/, 'not a line in the hero');
  assert.doesNotMatch((await b.get('/')).text, /Maintain Users/);
  assert.equal((await b.get('/admin/users')).status, 302);
});

test('too many wrong passwords locks sign-in for that email, even with the right password', async () => {
  // A separate user, so locking this email does not affect the other tests.
  const bcrypt = require('bcryptjs');
  await ctx.pool.query(`INSERT INTO users (user_email, user_password, user_first_name, user_last_name) VALUES ('locky@example.com', $1, 'Lock', 'Test')`, [await bcrypt.hash('right-password', 4)]);
  const b = browser(ctx.base);
  for (let i = 0; i < 4; i += 1) await b.login('locky@example.com', 'nope-nope');
  await b.login('locky@example.com', 'right-password');   // correct, but now blocked
  assert.match((await b.get('/')).text, /Too many sign-in attempts/);
  assert.equal((await b.get('/admin')).status, 302);
  // Another email is not affected.
  const other = browser(ctx.base); await other.login();
  assert.equal((await other.get('/admin')).status, 200);
});

test('searching with % and _ does not break, and unknown tables are 404', async () => {
  const b = browser(ctx.base); await b.login();
  assert.equal((await b.get('/admin/users?q=100%25_')).status, 200);
  assert.equal((await b.get('/admin/secrets')).status, 404);
  assert.equal((await b.get('/admin/users/abc/edit')).status, 404);
});

// ---- roles --------------------------------------------------------------------------------------------------------
const bcrypt = require('bcryptjs');
async function makeUser(role, email) {
  const hash = bcrypt.hashSync('Passw0rd-test', 4);
  const { rows: [row] } = await ctx.pool.query(
    "INSERT INTO users (user_email, user_password, user_first_name, user_last_name, user_role) VALUES ($1, $2, 'Test', $3, $4) RETURNING user_id", [email, hash, role, role]);
  return { id: row.user_id, email, password: 'Passw0rd-test' };
}

test('ROLES: viewers and editors cannot open the users page or the audit log; admins can', async () => {
  const viewer = await makeUser('viewer', 'viewer@example.com');
  const editor = await makeUser('editor', 'editor@example.com');
  for (const person of [viewer, editor]) {
    const b = browser(ctx.base); await b.login(person.email, person.password);
    assert.equal((await b.get('/admin')).status, 200, 'the dashboard opens');
    assert.equal((await b.get('/admin/users')).status, 403, `${person.email} is refused the users page`);
    assert.equal((await b.get('/admin/users/new')).status, 403);
    assert.equal((await b.get('/admin/audit')).status, 403);
    const before = await count('users');
    assert.equal((await b.submit('/', '/admin/users', { user_first_name: 'X', user_last_name: 'Y', user_email: 'x@y.com', user_password: 'longenough1', user_role: 'admin' })).status, 403, 'cannot create users');
    assert.equal(await count('users'), before);
    assert.doesNotMatch((await b.get('/admin')).text, /href="[/]admin[/](users|audit)"/, 'the links are not in the page');
  }
  const admin = browser(ctx.base); await admin.login();
  assert.equal((await admin.get('/admin/users')).status, 200);
  assert.equal((await admin.get('/admin/audit')).status, 200);
});

test('ROLES: a role change takes effect immediately, even for someone already signed in', async () => {
  const other = await makeUser('admin', 'second-admin@example.com');
  const second = browser(ctx.base); await second.login(other.email, other.password);
  assert.equal((await second.get('/admin/users')).status, 200);
  const first = browser(ctx.base); await first.login();
  const r = await first.submit(`/admin/users/${other.id}/edit`, `/admin/users/${other.id}`,
    { user_first_name: 'Test', user_last_name: 'admin', user_email: other.email, user_password: '', user_role: 'viewer' });
  assert.equal(r.status, 302);
  assert.equal((await second.get('/admin/users')).status, 403, 'demoted: refused on the very next request');
  // and being deleted ends the session
  await first.submit('/admin/users', `/admin/users/${other.id}/delete`, {});
  assert.equal((await second.get('/admin')).status, 302, 'deleted: sent to sign in');
});

test('ROLES: the last admin cannot be demoted or deleted', async () => {
  await ctx.pool.query("DELETE FROM users WHERE user_email <> $1", [ADMIN.email]);
  const b = browser(ctx.base); await b.login();
  const me = (await ctx.pool.query('SELECT user_id FROM users WHERE user_email=$1', [ADMIN.email])).rows[0].user_id;
  const r = await b.submit(`/admin/users/${me}/edit`, `/admin/users/${me}`,
    { user_first_name: 'Site', user_last_name: 'Admin', user_email: ADMIN.email, user_password: '', user_role: 'viewer' });
  assert.equal(r.status, 422); assert.match(r.text, /cannot remove the last admin/);
  assert.equal((await ctx.pool.query('SELECT user_role FROM users WHERE user_id=$1', [me])).rows[0].user_role, 'admin');
  // a second admin exists, then one of them can be demoted
  const two = await makeUser('admin', 'two@example.com');
  assert.equal((await b.submit(`/admin/users/${two.id}/edit`, `/admin/users/${two.id}`,
    { user_first_name: 'Test', user_last_name: 'admin', user_email: two.email, user_password: '', user_role: 'editor' })).status, 302);
});

test('AUDIT: sign ins, user changes and failures are recorded with who did them', async () => {
  const actions = (await ctx.pool.query('SELECT DISTINCT action FROM audit_log')).rows.map((r) => r.action);
  for (const wanted of ['login', 'login_failed', 'users_created', 'users_updated', 'users_deleted', 'logout']) assert.ok(actions.includes(wanted), `${wanted} was logged (have: ${actions.join(', ')})`);
  const page = (await (async () => { const b = browser(ctx.base); await b.login(); return b.get('/admin/audit'); })()).text;
  assert.match(page, /users created/); assert.doesNotMatch(page, /\$2[aby]\$/, 'no password hashes in the log');
});

test('DATABASE_INIT=off: a role that cannot create tables can still start the app and create the first admin', async () => {
  const { initDb } = require('../src/initDb');
  const admin = await ctx.pool.connect();
  try {
    await admin.query('DROP ROLE IF EXISTS srca_app_test');
    await admin.query('CREATE ROLE srca_app_test NOLOGIN');
    await admin.query('REVOKE CREATE ON SCHEMA public FROM PUBLIC');
    await admin.query('GRANT USAGE ON SCHEMA public TO srca_app_test');
    await admin.query('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO srca_app_test');
    await admin.query('GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO srca_app_test');
    await admin.query('DELETE FROM users');
    await admin.query('SET ROLE srca_app_test');
    const asApp = { connect: async () => ({ query: admin.query.bind(admin), release() {} }) };
    const quiet = { log() {}, warn() {}, error() {} };
    const env = { ADMIN_EMAIL: 'first@example.com', ADMIN_PASSWORD: 'long-enough-1' };
    await assert.rejects(initDb(asApp, env, quiet), /permission denied/, 'with init on, the restricted role is refused');
    await initDb(asApp, { ...env, DATABASE_INIT: 'off' }, quiet);
    assert.equal((await admin.query('SELECT count(*)::int AS n FROM users WHERE user_email = $1', ['first@example.com'])).rows[0].n, 1);
  } finally {
    await admin.query('RESET ROLE');
    await admin.query('GRANT CREATE ON SCHEMA public TO PUBLIC');
    admin.release();
  }
});

// ---- where to go after signing in ----------------------------------------------------------------------------------------
test('LOGIN: a safe ?next= page is where you land after signing in; hostile ones are ignored', async () => {
  const u = await makeUser('viewer', 'next@example.com');
  for (const [next, expected] of [['/field/', '/field/'], ['/', '/'], ['//evil.example', '/admin'], ['https://evil.example/x', '/admin'], ['/a/../b', '/admin'], ['javascript:alert(1)', '/admin'], ['/ok?x=1', '/admin']]) {
    const b = browser(ctx.base);
    const r = await b.submit(`/login?next=${encodeURIComponent(next)}`, '/login', { user_email: u.email, user_password: u.password });
    assert.equal(r.status, 302); assert.equal(r.location, expected, `next=${next}`);
  }
  // already signed in: visiting the sign-in page with a safe next just goes there
  const b = browser(ctx.base); await b.login(u.email, u.password);
  assert.equal((await b.get('/login?next=%2Ffield%2F')).location, '/field/');
  assert.equal((await b.get('/login?next=%2F%2Fevil.example')).location, '/admin', 'an unsafe one is ignored even when signed in');
});

// ---- dashboard metrics -----------------------------------------------------------------------------------------------
test('DASHBOARD: everyone sees their last sign-in and the exchange rate; only admins see account-security numbers', async () => {
  const viewer = await makeUser('viewer', 'dash-viewer@example.com');
  const v = browser(ctx.base);
  await v.login(viewer.email, viewer.password);                    // first sign-in
  let page = (await v.get('/admin')).text;
  assert.match(page, /At a Glance/); assert.match(page, /First time/, 'no earlier sign-in yet');
  assert.match(page, /8\.05/); assert.match(page, /Rates By Exchange Rate API/, 'the required credit is on the page');
  assert.doesNotMatch(page, /two-step sign-in on/i, 'a viewer does not see account-security numbers');
  assert.doesNotMatch((await v.get('/admin/metrics')).text, /Account Security/, 'not on the Metrics page either');
  await v.submit('/admin', '/logout', {});
  const v2 = browser(ctx.base); await v2.login(viewer.email, viewer.password);   // second sign-in: now there is a previous one
  page = (await v2.get('/admin')).text;
  assert.doesNotMatch(page, /First time/); assert.match(page, /Your Last Sign-In/); assert.match(page, / UTC/);

  const boss = await makeUser('admin', 'dash-admin@example.com');   // own admin: an earlier test above clears the users table
  const a = browser(ctx.base); await a.login(boss.email, boss.password);
  assert.match((await a.get('/admin')).text, /have two-step sign-in on/, 'the Users card on the dashboard');
  const adminPage = (await a.get('/admin/metrics')).text;   // the account numbers in full are on the Metrics page
  assert.match(adminPage, /Staff with two-step sign-in on/); assert.match(adminPage, /Sign-ins in the last 7 days/);
  const { getDashboardMetrics } = require('../src/lib/metrics');
  const m = await getDashboardMetrics(ctx.pool, { id: boss.id, role: 'admin' });
  assert.equal(m.admin.staff, await count('users'));
  assert.ok(m.admin.signIns >= 3, 'sign-ins counted from the audit log (two by the viewer, one by the admin)');
  assert.equal((await getDashboardMetrics(ctx.pool, { id: viewer.id, role: 'viewer' })).admin, null);
});
