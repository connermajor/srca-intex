// =====================================================================================================
// src/middleware.js: small pieces that run on requests before the page code.
//   session setup  remembers who is signed in, using a cookie
//   locals         makes the signed-in user, flash messages and site links available to every page
//   CSRF check     stops other websites from submitting our forms on a visitor's behalf
//   requireLogin   keeps the admin area for signed-in users only
//   login limiter  slows down password guessing
// =====================================================================================================
const crypto = require('node:crypto');
const session = require('express-session');
const PgSession = require('connect-pg-simple')(session);

const COOKIE_NAME = 'srca.sid';
const SESSION_HOURS = 8;

/** The session middleware. Logins are stored in PostgreSQL (the "session" table) so they survive restarts. */
function sessionMiddleware(pool, env = process.env) {
  let secret = env.SESSION_SECRET;
  if (!secret) {
    // A random secret still works, but everyone is signed out whenever the server restarts.
    secret = crypto.randomBytes(32).toString('hex');
    console.warn('WARNING: SESSION_SECRET is not set; using a temporary one. Set it so logins survive restarts.');
  }
  return session({
    name: COOKIE_NAME,
    secret,
    // The session table is created by database/schema.sql. Expired logins are cleaned out every 15 minutes.
    store: new PgSession({ pool, tableName: 'session', createTableIfMissing: false, pruneSessionInterval: env.VERCEL ? false : 15 * 60 }),
    resave: false,                 // do not re-save a session that did not change
    saveUninitialized: false,      // do not create a session (or a cookie) for visitors who never sign in
    cookie: {
      httpOnly: true,              // JavaScript in the page cannot read the cookie
      sameSite: 'lax',             // the cookie is not sent on cross-site form posts
      secure: 'auto',              // HTTPS only, whenever the site is served over HTTPS
      maxAge: SESSION_HOURS * 60 * 60 * 1000,
    },
  });
}

/** Makes values available inside every EJS template as plain variables. */
function locals(links) {
  return (req, res, next) => {
    res.locals.user = req.session.user || null;            // null when nobody is signed in
    res.locals.links = links;                              // external links (store, dashboard, privacy policy)
    res.locals.path = req.path;
    // Flash message: shown once, then removed from the session.
    res.locals.flash = req.session.flash || null;
    if (req.session.flash) delete req.session.flash;
    // The CSRF token is created the first time a page that has a form asks for it.
    res.locals.csrfToken = () => (req.session.csrf ||= crypto.randomBytes(24).toString('hex'));
    req.flash = (type, message) => { req.session.flash = { type, message }; };
    next();
  };
}

// The sign-in form is the one POST that is NOT token-protected. A token has to live in a session, and a session
// means a cookie, so protecting the form would give every anonymous visitor a cookie, and logging out would
// "leave a cookie behind" (a new anonymous one). Skipping it is a deliberate trade-off: the worst a forged
// sign-in can do here is sign someone in to an admin area that holds no personal data. Everything that
// changes data (all of /admin and /logout) is protected.
// The public inquiry form (/get-involved) is exempt for the same reason, and the privacy policy promises no cookie for visitors who only use the form.
// It is protected by its own signed, time-limited form token, a hidden trap field and a per-address limit (src/routes/contact.js).
// /contact is its old address: a POST there is only redirected (308) to /get-involved, where the form's own checks run.
const CSRF_EXEMPT = new Set(['/login', '/get-involved', '/contact']);

/** Every other POST must carry the secret token that only our own pages know. Otherwise: 403. */
function verifyCsrf(req, res, next) {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next();
  if (CSRF_EXEMPT.has(req.path)) return next();
  const expected = req.session.csrf;
  const sent = req.body && typeof req.body._csrf === 'string' ? req.body._csrf : '';
  const ok = expected && sent.length === expected.length &&
    crypto.timingSafeEqual(Buffer.from(sent), Buffer.from(expected));   // timing-safe comparison
  if (ok) return next();
  const err = new Error('Your form expired or was not valid. Please go back, reload the page and try again.');
  err.status = 403;
  return next(err);
}

/** Only signed-in users may continue; everyone else is sent to the sign-in form on the home page. */
function requireLogin(req, res, next) {
  if (req.session.user) return next();
  req.flash('error', 'Please sign in to use the admin area.');
  return res.redirect('/login');
}

/**
 * Allow at most `max` (10) failed sign-ins per email+IP in `windowMs` (15 minutes). The limit is generous on purpose. Kept in memory: fine for one small server.
 * Returns { blocked(key), fail(key), clear(key) }.
 */
function createLoginLimiter({ max = 10, windowMs = 15 * 60 * 1000 } = {}) {
  const hits = new Map();   // key -> array of timestamps of recent failures
  const recent = (key, now) => (hits.get(key) || []).filter((t) => now - t < windowMs);
  return {
    blocked: (key, now = Date.now()) => recent(key, now).length >= max,
    fail: (key, now = Date.now()) => { hits.set(key, [...recent(key, now), now]); },
    clear: (key) => hits.delete(key),
  };
}

module.exports = { sessionMiddleware, locals, verifyCsrf, requireLogin, createLoginLimiter, COOKIE_NAME };
