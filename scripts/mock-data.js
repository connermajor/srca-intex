// scripts/mock-data.js: load or remove the fictional demo data (database/mock-data.sql, database/mock-data-remove.sql) with Node instead of psql.
//
//   node --env-file=.env scripts/mock-data.js load      adds the demo rows (safe to run twice: the second run adds nothing)
//   node --env-file=.env scripts/mock-data.js remove    takes exactly those rows out again
//
// It connects the same way the app does (DATABASE_URL and DATABASE_TLS_MODE, src/db.js) and prints which database it is about to change first.
// On AWS the database is private, so a person runs the .sql files with psql from a VPC CloudShell instead (docs/DEPLOY.md, "Demo data on the live
// site"). This script is for a local database. The SQL files are plain SQL (no psql commands) so both ways run exactly the same statements.
const fs = require('node:fs');
const path = require('node:path');

const FILES = { load: 'mock-data.sql', remove: 'mock-data-remove.sql' };

/** Run one of the two files on a pg Pool or Client. Returns [{ command, rowCount }] for each statement, for the summary. */
async function runMockData(db, action) {
  const file = FILES[action];
  if (!file) throw new Error(`Unknown action "${action}". Use "load" or "remove".`);
  const sql = fs.readFileSync(path.join(__dirname, '..', 'database', file), 'utf8');
  const results = await db.query(sql);          // the file is one transaction (BEGIN ... COMMIT), so a failure changes nothing
  return [].concat(results).map((r) => ({ command: r.command, rowCount: r.rowCount }));
}

/** Where we are about to write, without the password: "host:port/database". */
function describeTarget(env = process.env) {
  if (!env.DATABASE_URL) return `${env.DATABASE_HOST || env.PGHOST || 'localhost'}/${env.DATABASE_NAME || env.PGDATABASE || '(default)'}`;
  const url = new URL(env.DATABASE_URL);
  return `${url.hostname}:${url.port || 5432}${url.pathname}`;
}

async function main() {
  const action = process.argv[2];
  if (!FILES[action]) {
    console.error('Usage: node --env-file=.env scripts/mock-data.js load|remove');
    process.exit(2);
  }
  const { createPool } = require('../src/db');
  const pool = createPool();
  console.log(`${action === 'load' ? 'Loading' : 'Removing'} the demo data on ${describeTarget()} ...`);
  try {
    const steps = await runMockData(pool, action);
    // The last statement of each file writes one audit_log row; count it apart from the demo rows.
    const changed = steps.filter((s) => s.command === 'INSERT' || s.command === 'DELETE').slice(0, -1);
    const total = changed.reduce((n, s) => n + (s.rowCount || 0), 0);
    for (const s of changed) console.log(`  ${s.command} ${s.rowCount}`);
    console.log(`Done: ${total} demo rows ${action === 'load' ? 'added (0 means they were already there)' : 'removed'}, and one audit log row written.`);
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  main().catch((err) => { console.error(`Stopped, nothing was changed: ${err.message}`); process.exit(1); });
}
module.exports = { runMockData, describeTarget };
