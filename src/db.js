// =====================================================================================================
// src/db.js: the PostgreSQL connection.
//
// One shared "pool" of connections is used by the whole app. Settings come from environment variables
// so no password is ever written in the code. Three ways to configure it (first match wins):
//
//   1. DATABASE_HOST / DATABASE_PORT / DATABASE_NAME / DATABASE_USER / DATABASE_PASSWORD
//      The same names the IS 404 labs use for Elastic Beanstalk + Aurora PostgreSQL.
//      Optional: DATABASE_TLS_MODE = disable | require | verify-full   (and DATABASE_CA_PATH for verify-full)
//   2. DATABASE_URL (or POSTGRES_URL) = postgres://user:password@host:5432/dbname   (Neon, Supabase, Render, Railway...)
//   3. The standard PG* variables (PGHOST, PGUSER, ...) that the "pg" library reads by itself.
// =====================================================================================================
const fs = require('node:fs');
const path = require('node:path');
const { Pool } = require('pg');

// Hosts that never need an encrypted connection (your own computer).
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '']);

/**
 * Work out the "ssl" setting for the pg library.
 *   disable      no encryption (local development)
 *   require      encrypted, but the server's certificate is not checked (works with any managed database)
 *   verify-full  encrypted AND the certificate is checked against DATABASE_CA_PATH (the strictest, used with AWS RDS)
 * If DATABASE_TLS_MODE is not set we pick a sensible default: off for localhost, "require" for anything else.
 */
function sslFor(host, env) {
  const mode = env.DATABASE_TLS_MODE || (LOCAL_HOSTS.has(host) ? 'disable' : 'require');
  if (mode === 'disable') return false;
  if (mode === 'require') return { rejectUnauthorized: false };
  if (mode === 'verify-full') {
    // Default to the AWS RDS certificate bundle that ships inside this project.
    const caPath = env.DATABASE_CA_PATH || path.join(__dirname, '..', 'database', 'certs', 'global-bundle.pem');
    return { rejectUnauthorized: true, ca: fs.readFileSync(caPath, 'utf8') };
  }
  throw new Error(`DATABASE_TLS_MODE must be disable, require or verify-full (got "${mode}").`);
}

/** Build the options object handed to "new Pool(...)". Exported so tests can check it without connecting. */
function buildPoolConfig(env = process.env) {
  // On Vercel every busy moment can start several copies of the app, and each copy has its own pool, so keep each pool
  // small to stay under the database's connection limit. A normal server can hold more.
  const common = { max: env.VERCEL ? 3 : 10, connectionTimeoutMillis: 15000, idleTimeoutMillis: 30000 };

  // 1. The IS 404 style variables.
  if (env.DATABASE_HOST) {
    return {
      ...common,
      host: env.DATABASE_HOST,
      port: Number(env.DATABASE_PORT || 5432),
      database: env.DATABASE_NAME,
      user: env.DATABASE_USER,
      password: env.DATABASE_PASSWORD,
      ssl: sslFor(env.DATABASE_HOST, env),
    };
  }
  // 2. A single connection string. DATABASE_URL is the common name; POSTGRES_URL is what Vercel's database add-ons create.
  const connectionUrl = env.DATABASE_URL || env.POSTGRES_URL;
  if (connectionUrl) {
    const url = new URL(connectionUrl);
    // Providers add "?sslmode=require" to the URL. Remove it so the encryption setting comes only from sslFor() above
    // (otherwise the pg library could silently override our choice).
    url.searchParams.delete('sslmode');
    return { ...common, connectionString: url.toString(), ssl: sslFor(url.hostname, env) };
  }
  // 3. Plain PG* variables (or the library defaults).
  return { ...common, ssl: sslFor(env.PGHOST || 'localhost', env) };
}

/** Create a pool. server.js creates one; the tests create their own pointed at a test database. */
function createPool(env = process.env) {
  const pool = new Pool(buildPoolConfig(env));
  // A dropped idle connection should be logged, not crash the whole server.
  pool.on('error', (err) => console.error('Database pool error:', err.message));
  return pool;
}

module.exports = { createPool, buildPoolConfig };
