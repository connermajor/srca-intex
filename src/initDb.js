// =====================================================================================================
// src/initDb.js: gets an empty database ready the first time the server starts.
//
//   1. Creates the tables (database/schema.sql), unless DATABASE_INIT=off.
//   2. Applies the files in db/migrations (unless DATABASE_INIT=off).
//   3. Creates the first admin user from ADMIN_EMAIL / ADMIN_PASSWORD, ONLY if there are no users yet.
//
// It is safe to run on every start: it never overwrites or duplicates anything that already exists.
// =====================================================================================================
const fs = require('node:fs');
const path = require('node:path');
const bcrypt = require('bcryptjs');

const BCRYPT_ROUNDS = 10;   // how slow hashing is on purpose; higher = safer but slower

async function initDb(pool, env = process.env, log = console) {
  // Use ONE connection for the whole setup so it can run as a single transaction.
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // If two server copies start at the same moment, this lock makes the second one wait, so seed rows are not doubled.
    await client.query('SELECT pg_advisory_xact_lock(40104)');

    // 1. Tables. On AWS the app connects as a least-privilege role that may read and write rows but not create tables
    //    (docs/is404/aws-setup-guide.md). There the schema is applied once by an admin, and the environment property
    //    DATABASE_INIT=off tells the app to skip this step.
    if (env.DATABASE_INIT !== 'off') {
      await client.query(fs.readFileSync(path.join(__dirname, '..', 'database', 'schema.sql'), 'utf8'));
    }

    // 2. Migrations: the numbered SQL files in db/migrations (roles, two-step verification, audit log, and whatever the team adds).
    //    Every file is written to be safe to run again, so we simply run them all, in file-name order, each start.
    if (env.DATABASE_INIT !== 'off') {
      const dir = path.join(__dirname, '..', 'db', 'migrations');
      if (fs.existsSync(dir)) {
        for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
          await client.query(fs.readFileSync(path.join(dir, file), 'utf8'));
        }
      }
    }

    // 3. The first admin account
    const { rows: [{ n: userCount }] } = await client.query('SELECT count(*)::int AS n FROM users');
    if (userCount === 0) {
      const email = (env.ADMIN_EMAIL || '').trim().toLowerCase();
      const password = env.ADMIN_PASSWORD || '';
      if (email && password.length >= 8) {
        await client.query(
          `INSERT INTO users (user_email, user_password, user_first_name, user_last_name, user_role) VALUES ($1, $2, $3, $4, 'admin')`,
          [email, await bcrypt.hash(password, BCRYPT_ROUNDS), env.ADMIN_FIRST_NAME || 'Site', env.ADMIN_LAST_NAME || 'Admin']);
        log.log(`Created the first admin user (${email}).`);
      } else {
        // Without an admin nobody can sign in. Say so loudly, but keep the public site running.
        log.warn('WARNING: there are no users and ADMIN_EMAIL / ADMIN_PASSWORD (8+ characters) are not set. Nobody can sign in until you set them and restart.');
      }
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { initDb, BCRYPT_ROUNDS };
