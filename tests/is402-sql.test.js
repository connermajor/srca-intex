// tests/is402-sql.test.js: the IS 402 deliverable, docs/is402/srca-create-and-populate.sql (made by scripts/build-is402-sql.js).
// What matters, strictly: the committed file is exactly what the generator makes from the app's own schema, migrations and demo data
// (so it cannot drift); it has nothing only psql understands, and no roles or passwords; on an EMPTY database it creates every table
// and fills every table except the four left empty on purpose; and running it a second time adds no duplicate rows.
// "Runs in pgAdmin" is checked by sending the whole file as ONE query through node-postgres, which is what pgAdmin's query tool does.
// The database parts need TEST_DATABASE_URL (a PostgreSQL where this test may create and drop scratch databases); the psql run also
// needs `psql` on the PATH. They are skipped otherwise. The file checks always run.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { Client } = require('pg');
const { buildIs402Sql, migrationFiles, OUT } = require('../scripts/build-is402-sql');

const root = path.join(__dirname, '..');
const FILE = path.join(root, OUT);
const committed = () => fs.readFileSync(FILE, 'utf8').replace(/\r\n/g, '\n');
const skip = process.env.TEST_DATABASE_URL ? false : 'TEST_DATABASE_URL is not set';
const hasPsql = spawnSync('psql', ['--version']).status === 0;
const withDb = (name) => { const u = new URL(process.env.TEST_DATABASE_URL); u.pathname = `/${name}`; return u.toString(); };
async function admin(fn) { const c = new Client({ connectionString: process.env.TEST_DATABASE_URL }); await c.connect(); try { return await fn(c); } finally { await c.end(); } }
async function onDb(name, fn) { const c = new Client({ connectionString: withDb(name) }); await c.connect(); try { return await fn(c); } finally { await c.end(); } }

// Every table the app's own SQL creates. Read from the sources, so a new migration's table is checked with no edit here.
const SOURCES = ['database/schema.sql', ...migrationFiles().map((f) => `db/migrations/${f}`)];
const TABLES = [...new Set(SOURCES.flatMap((f) => [...fs.readFileSync(path.join(root, f), 'utf8').matchAll(/CREATE TABLE IF NOT EXISTS (\w+)/gi)].map((m) => m[1])))];
// Left empty on purpose (the file's header says why). Everything else must have rows.
const EMPTY_ON_PURPOSE = ['session', 'field_entry_photos', 'page_versions', 'rate_limits'];

async function counts(c) {
  const out = {};
  for (const t of TABLES) out[t] = (await c.query(`SELECT count(*)::int AS n FROM ${t}`)).rows[0].n;   // names come from our own SQL files
  return out;
}
function assertFilled(n, how) {
  for (const t of TABLES) {
    if (EMPTY_ON_PURPOSE.includes(t)) continue;
    assert.ok(n[t] > 0, `${how}: table ${t} should have rows`);
  }
}

// ---- File checks (no database) --------------------------------------------------------------------------------------------
test('the committed IS 402 script is exactly what the generator makes (run npm run db:is402 after changing a migration or the demo data)', () => {
  assert.ok(fs.existsSync(FILE), `${OUT} is missing; run npm run db:is402`);
  assert.equal(committed(), buildIs402Sql(), `${OUT} is out of date; run npm run db:is402 and commit the result`);
});

test('the IS 402 script runs in pgAdmin as well as psql: no psql commands or variables, no roles or passwords, one transaction', () => {
  const sql = committed();
  assert.doesNotMatch(sql, /^\s*\\/m, 'no psql backslash commands');
  assert.doesNotMatch(sql, /:'\w+'|:"\w+"/, 'no psql variables');
  assert.doesNotMatch(sql, /^\s*(CREATE|ALTER|DROP)\s+(ROLE|USER)\b/im, 'no database accounts: those stay in the db:bundle file');
  assert.doesNotMatch(sql, /^\s*GRANT\b/im);
  assert.equal(sql.match(/^BEGIN;$/gm).length, 1, 'one BEGIN');
  assert.equal(sql.match(/^COMMIT;$/gm).length, 1, 'one COMMIT');
  assert.ok(sql.indexOf('BEGIN;') < sql.indexOf('CREATE TABLE') && sql.lastIndexOf('COMMIT;') > sql.lastIndexOf('INSERT INTO'), 'everything is inside the transaction');
  // Migrations in the order the app applies them, with their design comments kept.
  let at = sql.indexOf('database/schema.sql');
  for (const f of migrationFiles()) { const next = sql.indexOf(`Part 2: db/migrations/${f}`); assert.ok(next > at, `${f} is in initDb order`); at = next; }
  assert.ok(sql.includes(fs.readFileSync(path.join(root, 'db/migrations', migrationFiles()[0]), 'utf8').split('\n')[0]), 'migration comments are kept');
});

test('every email in the IS 402 script is a reserved example address', () => {
  const emails = committed().match(/[a-z0-9._-]+@[a-z0-9.-]+\.[a-z]+/gi);
  assert.ok(emails.length > 20);
  for (const e of emails) assert.match(e, /@example\.(org|com)$/, e);
});

// ---- On a real, empty database ----------------------------------------------------------------------------------------------
test('pgAdmin-style run (whole file as one query): creates every table, fills them, and a second run adds no duplicates', { skip }, async () => {
  const NAME = 'srca_is402_test';
  const sql = committed();
  await admin(async (c) => { await c.query(`DROP DATABASE IF EXISTS ${NAME}`); await c.query(`CREATE DATABASE ${NAME}`); });
  try {
    const first = await onDb(NAME, async (c) => { await c.query(sql); return counts(c); });
    assert.ok(TABLES.length >= 26, `expected at least 26 tables in the sources, found ${TABLES.length}`);
    const made = await onDb(NAME, (c) => c.query("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'"));
    assert.deepEqual(made.rows.map((r) => r.table_name).sort(), [...TABLES].sort(), 'every table and nothing else');
    assertFilled(first, 'first run');

    const second = await onDb(NAME, async (c) => { await c.query(sql); return counts(c); });
    // The audit log honestly records each load; every other table must be unchanged.
    for (const t of TABLES) if (t !== 'audit_log') assert.equal(second[t], first[t], `second run must not add rows to ${t}`);
    assert.equal(second.audit_log, first.audit_log + 1);
  } finally {
    await admin((c) => c.query(`DROP DATABASE IF EXISTS ${NAME}`));
  }
});

test('psql -f run: works with ON_ERROR_STOP and fills every table', { skip: skip || (!hasPsql && 'psql is not installed') }, async () => {
  const NAME = 'srca_is402_psql_test';
  await admin(async (c) => { await c.query(`DROP DATABASE IF EXISTS ${NAME}`); await c.query(`CREATE DATABASE ${NAME}`); });
  try {
    const run = spawnSync('psql', ['-d', withDb(NAME), '-v', 'ON_ERROR_STOP=1', '-q', '-f', FILE], { encoding: 'utf8' });
    assert.equal(run.status, 0, `psql failed:\n${run.stderr}`);
    assertFilled(await onDb(NAME, counts), 'psql run');
  } finally {
    await admin((c) => c.query(`DROP DATABASE IF EXISTS ${NAME}`));
  }
});
