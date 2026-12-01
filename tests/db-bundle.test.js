// tests/db-bundle.test.js: runs the production database setup (dist/srca-db-setup.sql, made by scripts/build-db-bundle.js) against a real
// throwaway PostgreSQL with the real `psql` program, exactly as infra/cloudshell-db-setup.sh will on AWS, and proves the safety claim in the
// IS 404 handoff: the website's account can read and write rows but can NOT create, alter, or drop tables.
//
// Needs TEST_DATABASE_URL (a PostgreSQL where this test may create and drop a scratch database named srca_bundle_test) and `psql` on the PATH.
// Skipped otherwise.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { Client } = require('pg');
const { buildBundle } = require('../scripts/build-db-bundle');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const hasPsql = spawnSync('psql', ['--version']).status === 0;
const skip = !process.env.TEST_DATABASE_URL ? 'TEST_DATABASE_URL is not set' : !hasPsql ? 'psql is not installed' : false;
const withDb = (name, user, password) => { const u = new URL(process.env.TEST_DATABASE_URL); u.pathname = `/${name}`; if (user) { u.username = user; u.password = password || ''; } return u.toString(); };
const SCRATCH = 'srca_bundle_test';
const APP_PASSWORD = 'Test-only_pw-123456';       // a made-up password for the throwaway database

async function admin(fn) { const c = new Client({ connectionString: process.env.TEST_DATABASE_URL }); await c.connect(); try { return await fn(c); } finally { await c.end(); } }
function runBundle(file) {
  return spawnSync('psql', [withDb(SCRATCH), '-v', 'ON_ERROR_STOP=1', '-v', `app_password=${APP_PASSWORD}`, '-q', '-f', file], { encoding: 'utf8' });
}

test('database setup bundle: builds, applies twice, and leaves the website account restricted', { skip }, async () => {
  const file = path.join(os.tmpdir(), `srca-db-setup-${process.pid}.sql`);
  fs.writeFileSync(file, buildBundle());
  try {
    await admin(async (c) => { await c.query(`DROP DATABASE IF EXISTS ${SCRATCH}`); await c.query('DROP ROLE IF EXISTS srca_app_role'); await c.query(`CREATE DATABASE ${SCRATCH}`); });

    const first = runBundle(file);
    assert.equal(first.status, 0, `first run failed:\n${first.stderr}`);
    const second = runBundle(file);
    assert.equal(second.status, 0, `running it a second time must also work (safe to repeat):\n${second.stderr}`);
    assert.doesNotMatch(first.stdout + first.stderr + fs.readFileSync(file, 'utf8'), new RegExp(APP_PASSWORD), 'the password never appears in the setup file or its output');

    // Connect AS the website's account, with its password, like the deployed app will.
    const app = new Client({ connectionString: withDb(SCRATCH, 'srca_app_role', APP_PASSWORD) });
    await app.connect();
    try {
      assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'srca_app_role');
      // what the app needs to do
      await app.query("INSERT INTO users (user_email, user_password, user_first_name, user_last_name, user_role) VALUES ('first@example.com', 'x', 'A', 'B', 'admin')");
      assert.equal((await app.query('SELECT count(*)::int AS n FROM users')).rows[0].n, 1);
      await app.query("UPDATE users SET user_first_name = 'Ada' WHERE user_email = 'first@example.com'");
      await app.query("INSERT INTO audit_log (action) VALUES ('test')");                          // a table created by a migration
      await app.query("INSERT INTO session (sid, sess, expire) VALUES ('s1', '{}', now() + interval '1 day')");
      await app.query("DELETE FROM session WHERE sid = 's1'");
      await app.query("INSERT INTO users (user_email, user_password, user_first_name, user_last_name) VALUES ('second@example.com', 'x', 'C', 'D')");   // uses the id sequence
      // what it must NOT be able to do
      for (const [what, sql] of [['drop a table', 'DROP TABLE users'], ['create a table', 'CREATE TABLE sneaky (id int)'], ['alter a table', 'ALTER TABLE users ADD COLUMN sneaky int'],
        ['truncate', 'TRUNCATE users'], ['create a role', 'CREATE ROLE other LOGIN'], ['drop the audit log', 'DROP TABLE audit_log']]) {
        await assert.rejects(app.query(sql), (err) => /must be owner|permission denied|denied/i.test(err.message), `the website account must not be able to ${what}`);
      }
      const attrs = (await admin((c) => c.query("SELECT rolsuper, rolcreatedb, rolcreaterole, rolcanlogin FROM pg_roles WHERE rolname = 'srca_app_role'"))).rows[0];
      assert.deepEqual(attrs, { rolsuper: false, rolcreatedb: false, rolcreaterole: false, rolcanlogin: true });
    } finally { await app.end(); }

    // A table the ADMIN creates later (for example from a future migration) is usable by the website account with no extra grant:
    // the setup file sets default privileges for tables the admin creates. (Same admin account as the bundle ran under.)
    const adminDb = new Client({ connectionString: withDb(SCRATCH) }); await adminDb.connect();
    try { await adminDb.query('CREATE TABLE later_table (id serial primary key, note text)'); } finally { await adminDb.end(); }
    const app2 = new Client({ connectionString: withDb(SCRATCH, 'srca_app_role', APP_PASSWORD) }); await app2.connect();
    try {
      await app2.query("INSERT INTO later_table (note) VALUES ('works without a new grant')");   // table AND its id sequence
      assert.equal((await app2.query('SELECT count(*)::int AS n FROM later_table')).rows[0].n, 1);
    } finally { await app2.end(); }
  } finally {
    fs.rmSync(file, { force: true });
    await admin(async (c) => { await c.query(`DROP DATABASE IF EXISTS ${SCRATCH}`); await c.query('DROP ROLE IF EXISTS srca_app_role'); });
  }
});

// Amazon RDS gives you an admin that is NOT a true superuser (it can create roles and databases, but Postgres refuses any ALTER ROLE that names
// SUPERUSER or REPLICATION, even "NOSUPERUSER"). This reproduces that: the first real AWS run failed on exactly this, and a superuser test missed it.
test('database setup bundle: also works for an RDS-style admin that is not a superuser', { skip }, async () => {
  const file = path.join(os.tmpdir(), `srca-db-setup-rds-${process.pid}.sql`);
  fs.writeFileSync(file, buildBundle());
  const NAME = 'srca_bundle_rds_test', ADMIN = 'srca_rds_like_admin', ADMIN_PW = 'Admin-only_pw-123456';
  const cleanup = () => admin(async (c) => { await c.query(`DROP DATABASE IF EXISTS ${NAME}`); await c.query('DROP ROLE IF EXISTS srca_app_role'); await c.query(`DROP ROLE IF EXISTS ${ADMIN}`); });
  try {
    await cleanup();
    await admin(async (c) => { await c.query(`CREATE ROLE ${ADMIN} LOGIN CREATEROLE CREATEDB PASSWORD '${ADMIN_PW}'`); await c.query(`CREATE DATABASE ${NAME} OWNER ${ADMIN}`); });
    const run = () => spawnSync('psql', [withDb(NAME, ADMIN, ADMIN_PW), '-v', 'ON_ERROR_STOP=1', '-v', `app_password=${APP_PASSWORD}`, '-q', '-f', file], { encoding: 'utf8' });
    const first = run();
    assert.equal(first.status, 0, `setup as a non-superuser admin failed (this is what RDS does):\n${first.stderr}`);
    assert.equal(run().status, 0, 'and it is safe to run again');
    const attrs = (await admin((c) => c.query("SELECT rolsuper, rolcreatedb, rolcreaterole, rolreplication FROM pg_roles WHERE rolname = 'srca_app_role'"))).rows[0];
    assert.deepEqual(attrs, { rolsuper: false, rolcreatedb: false, rolcreaterole: false, rolreplication: false });
  } finally { fs.rmSync(file, { force: true }); await cleanup(); }
});

test('infra/cloudshell-db-setup.sh: runs end to end, ends in PASS, and never prints a password', { skip }, async () => {
  const url = new URL(process.env.TEST_DATABASE_URL);
  const file = path.join(os.tmpdir(), `srca-db-setup-sh-${process.pid}.sql`); fs.writeFileSync(file, buildBundle());
  const name = 'srca_cloudshell_test'; const appPw = 'TestOnlyAppPassword1234567890abcdef';
  try {
    await admin(async (c) => { await c.query(`DROP DATABASE IF EXISTS ${name}`); await c.query('DROP ROLE IF EXISTS srca_app_role'); await c.query(`CREATE DATABASE ${name}`); });
    const run = (extra = {}, input = '') => spawnSync('bash', [path.join(__dirname, '..', 'infra', 'cloudshell-db-setup.sh')], { input, encoding: 'utf8',
      env: { ...process.env, SQL_FILE: file, DB_NAME: name, DB_USER: decodeURIComponent(url.username), DB_PORT: url.port || '5432', SSLMODE: 'disable', ...extra } });
    const ok = run({ DB_HOST: url.hostname, ADMIN_PW: decodeURIComponent(url.password) || 'unused-with-trust-login', APP_PW: appPw });
    assert.equal(ok.status, 0, `${ok.stdout}\n${ok.stderr}`);
    assert.match(ok.stdout, /RESULT: PASS/); assert.match(ok.stdout, /must be owner of table users/);
    const printed = ok.stdout + ok.stderr; const adminPw = decodeURIComponent(url.password);
    assert.ok(!printed.includes(appPw), 'the website password is not printed');
    // The test database's own password can be a common word that legitimately appears in the output (CI uses "postgres", which is also the user name),
    // so only check it when it is long enough to be distinctive.
    if (adminPw.length >= 12) assert.ok(!printed.includes(adminPw), 'the admin password is not printed');
    const silent = run({ DB_HOST: url.hostname, ADMIN_PW: '', APP_PW: '' });                 // no input at all: it must say so, not just stop
    assert.notEqual(silent.status, 0); assert.match(silent.stderr, /STOPPED: no input/);
    // paste mistakes are caught before anything runs
    const bad = run({ DB_HOST: url.hostname, ADMIN_PW: 'x', APP_PW: '{"username":"srca_app_role","password":"abc"}' });
    assert.notEqual(bad.status, 0); assert.match(bad.stderr, /only letters and digits/);
    const noFile = run({ DB_HOST: url.hostname, ADMIN_PW: 'x', APP_PW: appPw, SQL_FILE: '/nonexistent.sql' });
    assert.notEqual(noFile.status, 0); assert.match(noFile.stderr, /Copy it in first/);
  } finally {
    fs.rmSync(file, { force: true });
    await admin(async (c) => { await c.query(`DROP DATABASE IF EXISTS ${name}`); await c.query('DROP ROLE IF EXISTS srca_app_role'); });
  }
});
