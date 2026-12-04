// Test helpers: start the real app against a throwaway database and talk to it like a browser would
// (keeping cookies between requests, reading the hidden CSRF token out of forms).
const { Pool } = require('pg');
const { createApp } = require('../src/createApp');
const { initDb } = require('../src/initDb');
const { createLoginLimiter } = require('../src/middleware');

const quiet = { log() {}, warn() {}, error() {} };
const ADMIN = { email: 'ta@preptip.test', password: 'test-only-password-1' };

/** `photoStore` replaces where field photos are read from (see src/lib/photo-store.js).
 *  `rateLimits` overrides the request limits (RATE_LIMITS in src/createApp.js). Tests sign in and post far more often than a person, so the
 *  sign-in, form and staff limits are raised here unless a test asks for its own. The FIELD limit is left at its real value on purpose:
 *  the acceptance tests must pass under the limit production uses. tests/rate-limit.test.js checks the real limits trip.
 *  `mfa: true` turns on the required second step (two-step verification) like production; the default skips it so other tests stay short.
 *  Wipe the test database, create the tables + starter data, and start the app on a random port. */
const RELAXED = { auth: { max: 100_000 }, inquiry: { max: 100_000 }, admin: { max: 100_000 } };
async function startApp({ loginMax = 8, mfa = false, photoStore, mailer, rateLimits = {}, limiter = createLoginLimiter({ max: loginMax }), triage, nextStep, env: extraEnv = {} } = {}) {
  const pool = new Pool({ connectionString: process.env.TEST_DATABASE_URL });
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await initDb(pool, { ADMIN_EMAIL: ADMIN.email, ADMIN_PASSWORD: ADMIN.password }, quiet);
  const app = createApp({ pool, env: { SESSION_SECRET: 'test-secret', MFA_REQUIRED: mfa ? 'true' : 'false', ...extraEnv }, limiter, rateLimits: { ...RELAXED, ...rateLimits },
    getUsdToSbd: async () => ({ rate: 8.05, asOf: '2026-12-01T00:02:31.000Z', stale: false }), photoStore,
    ...(mailer ? { mailer } : {}), ...(triage ? { triage } : {}), ...(nextStep ? { nextStep } : {}) });
  const server = await new Promise((resolve) => { const s = app.listen(0, () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  return { pool, base, close: async () => { server.close(); await pool.end(); } };
}

/** A tiny browser: remembers cookies, never follows redirects automatically (so tests can inspect them). */
function browser(base) {
  const jar = new Map();
  const cookieHeader = () => [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
  async function request(method, path, form) {
    const headers = {};
    if (jar.size) headers.cookie = cookieHeader();
    let body;
    if (form) { headers['content-type'] = 'application/x-www-form-urlencoded'; body = new URLSearchParams(form).toString(); }
    const res = await fetch(base + path, { method, headers, body, redirect: 'manual' });
    for (const line of res.headers.getSetCookie()) {
      const [pair, ...attrs] = line.split('; ');
      const [name, value] = [pair.slice(0, pair.indexOf('=')), pair.slice(pair.indexOf('=') + 1)];
      const expired = attrs.some((a) => /^expires=/i.test(a) && new Date(a.slice(8)) < new Date()) || attrs.some((a) => /^max-age=0/i.test(a));
      if (expired || value === '') jar.delete(name); else jar.set(name, value);
    }
    const text = await res.text();
    return { status: res.status, location: res.headers.get('location'), text, headers: res.headers, setCookie: res.headers.getSetCookie() };
  }
  // Read the hidden _csrf value from a page that has a form.
  const tokenFrom = (html) => (html.match(/name="_csrf" value="([a-f0-9]+)"/) || [])[1];
  return {
    jar,
    get: (path) => request('GET', path),
    post: (path, form) => request('POST', path, form),
    /** GET a page, find its CSRF token, POST the form with it. */
    async submit(pagePath, postPath, fields) {
      const page = await request('GET', pagePath);
      return request('POST', postPath, { _csrf: tokenFrom(page.text), ...fields });
    },
    async login(email = ADMIN.email, password = ADMIN.password) {
      return this.submit('/', '/login', { user_email: email, user_password: password });
    },
    tokenFrom,
  };
}

/** A page as a person reads it: tags, scripts and styles removed, HTML entities decoded, whitespace collapsed. Lets a test ask "does the page say X?"
 *  without caring about tags, line breaks, or "&amp;" versus "&". Use it only for words that matter (a privacy promise, an honest label), never for design copy. */
function plainText(html) {
  return String(html).replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ').trim();
}
/** One data-* number from the page: attr(html, 'data-entries') -> 5, or null when the page has no such marker. */
function attr(html, name) { const m = String(html).match(new RegExp(`${name}="([^"]*)"`)); return m ? m[1] : null; }

module.exports = { startApp, browser, ADMIN, plainText, attr };
