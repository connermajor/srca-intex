// =====================================================================================================
// src/createApp.js: builds the Express application (but does not start listening; server.js does that).
// Keeping "build the app" separate from "start the server" lets the tests create the app on their own.
// =====================================================================================================
const path = require('node:path');
const express = require('express');
const helmet = require('helmet');
const { sessionMiddleware, locals, verifyCsrf } = require('./middleware');
const { publicRoutes } = require('./routes/public');
const { authRoutes } = require('./routes/auth');
const { adminRoutes } = require('./routes/admin');
const { triageInquiry, suggestNextInteraction } = require('./lib/triage');
const { createGeocoder } = require('./lib/geocode');
const { fieldRoutes } = require('./routes/field');
const { contactRoutes } = require('./routes/contact');
const { createMailer, transportFromEnv } = require('./lib/mailer');
const { icon } = require('./lib/icons');
const { clip, fmtDate, titleCase } = require('./lib/format');
const { photo } = require('./lib/photos');
const { createPhotoStore } = require('./lib/photo-store');
const { createAssetHelper } = require('./lib/assets');
const { CONTACT } = require('./lib/contact');
const { createRateLimit, createPgLoginLimiter, trustProxySetting, byUserOrAddress } = require('./lib/rate-limit');

// The request limits (src/lib/rate-limit.js), all kept in PostgreSQL so every instance shares them. Tests pass their own (createApp's rateLimits).
//   auth     the sign-in, two-step code and two-step setup forms, per address. Strict: on top of this, wrong passwords and wrong codes
//            lock that email (or person) after 10 failures (the failures-only limiter). 30 lets a person mistype a lot; a password
//            sprayer trying many emails from one address is stopped.
//   inquiry  the public Get Involved form, per address: 5 an hour (the same promise the form has always made).
//   field    the field app's API, per signed-in person. GENEROUS ON PURPOSE: a phone coming back from a day offline sends every queued
//            entry and up to 20 photos each at once (the acceptance test is 10 entries with photos, each possibly sent twice). 2,000 in
//            15 minutes still stops a runaway loop, and the app retries a 429 later (public/field/app.js treats it like being offline).
//   admin    saves in the staff area (any POST under /admin), per person. Only a script or a stuck key would reach it.
const RATE_LIMITS = {
  auth: { max: 30, windowMs: 15 * 60 * 1000 },
  inquiry: { max: 5, windowMs: 60 * 60 * 1000 },
  field: { max: 2000, windowMs: 15 * 60 * 1000 },
  admin: { max: 600, windowMs: 15 * 60 * 1000 },
};

// Links shown in the footer and available to every template as `links`.
const LINKS = {
  source: 'https://github.com/connermajor/srca-intex',
};

/**
 * @param pool     the PostgreSQL connection pool
 * @param env      environment variables (a parameter so tests can pass their own)
 * @param mailer  sends the inquiry emails (tests pass one that remembers them)
 * @param limiter  the failures-only sign-in lockout (default: kept in PostgreSQL; tests may pass the in-memory one from middleware.js)
 * @param rateLimits  overrides for RATE_LIMITS above, for example { inquiry: { max: 100 } } in a test that sends many inquiries
 * @param photoStore  where field photos are kept, read and written (S3 on AWS; in tests a fake or memory); see src/lib/photo-store.js
 * @param getUsdToSbd  optional replacement for the exchange-rate lookup (tests pass a fake so they never use the internet)
 * @param triage   optional replacement for the AI triage helper the CRM calls (tests pass a fake that fails, to prove the fallback);
 *                 the default is src/lib/triage.js with this env (the Anthropic API when ANTHROPIC_API_KEY is set, else Bedrock when TRIAGE_MODEL_ID is set, else keyword rules)
 * @param nextStep  optional replacement for the "suggested next interaction" helper on a CRM contact's page (same service and fallback as triage)
 * @param geocode  the place search on the Projects form (src/lib/geocode.js). Tests set GEOCODER_URL to a fake server instead.
 * @param ensureReady  an async function that resolves once the database is prepared (tables, starter content). The first
 *                     request waits for it (up to 25 seconds). On a serverless host there is no "startup", so this is
 *                     how the very first visit gets the database ready. Tests prepare the database themselves.
 */
/** The email sender chosen by EMAIL_TRANSPORT ("console" prints, "ses" sends). A setup mistake must not stop the whole site: log it and
 *  run without email; the inquiry form still saves everything and records that the emails could not be sent. */
function defaultMailer(env) {
  try { return createMailer(transportFromEnv(env)); } catch (err) { console.error('Email is not set up, so no emails will be sent:', err.message); return null; }
}

function createApp({ pool, env = process.env, ensureReady = async () => {}, limiter, rateLimits = {}, getUsdToSbd, photoStore = createPhotoStore(env), mailer = defaultMailer(env),
  triage = (input) => triageInquiry(input, { env }), nextStep = (facts) => suggestNextInteraction(facts, { env }),
  geocode = createGeocoder(env.GEOCODER_URL ? { baseUrl: env.GEOCODER_URL, minGapMs: 0 } : {}) }) {
  const app = express();
  const production = env.NODE_ENV === 'production';

  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, '..', 'views'));
  // Which X-Forwarded-For entries to believe, so req.ip is the visitor's real address and a forged header cannot change it.
  // Behind the load balancer AND nginx on AWS; the reasoning is in trustProxySetting (src/lib/rate-limit.js).
  app.set('trust proxy', trustProxySetting(env));
  app.disable('x-powered-by');
  app.locals.asset = createAssetHelper(path.join(__dirname, '..', 'public'));   // asset('/css/site.css') -> '/css/site.css?v=<fingerprint>': see src/lib/assets.js
  app.locals.icon = icon;             // lets every template call icon('shield')
  app.locals.clip = clip;
  app.locals.fmtDate = fmtDate;
  app.locals.titleCase = titleCase;         // lets every template write Title Case names: titleCase('help article')
  app.locals.photo = photo;           // placeholder photos, see src/lib/photos.js
  app.locals.contact = CONTACT;       // office, mailing address and phones for the footer: one copy, see src/lib/contact.js

  // Security headers. The Content-Security-Policy says exactly where a page may load things from.
  app.use(helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'"],
        fontSrc: ["'self'"],
        // images.unsplash.com: placeholder photos until SR&C's own arrive (src/lib/photos.js). Remove it then.
        // tile.openstreetmap.org: the map background on /our-work (an outside service; the page still works without it).
        // blob: lets the field app show the photos just taken, before they are saved (public/field/app.js). They never leave the phone that way.
        imgSrc: ["'self'", 'data:', 'blob:', 'https://images.unsplash.com', 'https://tile.openstreetmap.org'],
        connectSrc: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
        baseUri: ["'self'"],
        objectSrc: ["'none'"],
      },
    },
  }));

  // Tells the browser which powerful features a page may use at all, so a script that somehow got in could not switch on the microphone or take payments.
  // The field app needs the camera (taking photos) and location (the GPS stamp on an entry), so those stay on for our own pages and off for anything embedded.
  app.use((req, res, next) => {
    res.set('Permissions-Policy', 'camera=(self), geolocation=(self), microphone=(), payment=(), usb=(), serial=(), bluetooth=(), interest-cohort=()');
    next();
  });

  // Signed-in and sign-in pages are never kept by the browser or a shared proxy. Without this, the Back button after signing out on a shared computer
  // could show a cached CRM page with people's details. Public pages and files stay cacheable. (This sits before the static files only for the paths below.)
  const PRIVATE_PATH = /^\/(admin|login|logout|account)(\/|$)/;
  app.use((req, res, next) => { if (PRIVATE_PATH.test(req.path)) res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' }); next(); });

  // Health check for AWS (answers even before the database is ready).
  app.get('/healthz', (req, res) => res.type('text/plain').send('ok'));

  // Liveness and readiness probes (same two paths the IS 404 labs used). Live = the process is up. Ready = the database answers.
  app.get('/health/live', (req, res) => res.json({ status: 'live' }));
  app.get('/health/ready', async (req, res) => {
    try { await pool.query('SELECT 1'); res.json({ status: 'ready' }); } catch { res.status(503).json({ status: 'not ready' }); }
  });

  // The logo is the ONE file other sites must be allowed to embed: our emails show it (src/routes/contact.js and crm.js), and an email program counts as "another site".
  // helmet's default Cross-Origin-Resource-Policy is same-origin, which makes browsers and mail apps refuse to draw it (a broken-picture box in the email).
  // Only this public brand image is opened up; every other file keeps same-origin.
  app.use('/img/srca-logo.jpg', (req, res, next) => { res.set('Cross-Origin-Resource-Policy', 'cross-origin'); next(); });

  // Images, CSS and browser JavaScript. Served before sessions so they never touch the database.
  app.use(express.static(path.join(__dirname, '..', 'public'), { maxAge: production ? '1h' : 0 }));

  // Safe defaults for every template, so even an error page that fires BEFORE sessions are ready (for example
  // when the database is down) can still draw the normal header. The real values replace these further down.
  app.use((req, res, next) => {
    Object.assign(res.locals, { user: null, flash: null, links: LINKS, path: req.path, csrfToken: () => '' });
    next();
  });

  // Keep-alive: a visit to this URL runs one tiny query, so a free database that pauses after days without activity
  // stays awake. vercel.json asks Vercel to call it once a day.
  app.get('/healthz/db', async (req, res) => {
    try { await pool.query('SELECT 1'); res.type('text/plain').send('ok'); } catch { res.status(503).type('text/plain').send('database unavailable'); }
  });

  // Every other page needs the database, so wait for it. A database that is waking up can take a while: show a friendly
  // "starting up" page after 25 seconds, and a "cannot reach the database" page if preparing it failed.
  app.use(async (req, res, next) => {
    let timer;
    try {
      const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(Object.assign(new Error('still starting'), { starting: true })), 25000); });
      await Promise.race([ensureReady(), timeout]);
      return next();
    } catch (err) {
      if (!err.starting) console.error('Database is not ready:', err.message);
      const message = err.starting ? 'The site is starting up. Please refresh in a few seconds.' : 'The site cannot reach its database right now. Please try again in a moment.';
      return res.status(503).render('error', { status: 503, title: err.starting ? 'Starting up' : 'Temporarily unavailable', message });
    } finally {
      clearTimeout(timer);
    }
  });

  // ---- request limits (RATE_LIMITS above) ----
  // They sit here, after the database is ready and BEFORE the body is read or any upload is accepted, so a flood is turned away cheaply.
  const secret = env.SESSION_SECRET || 'development-only';
  const limits = Object.fromEntries(Object.entries(RATE_LIMITS).map(([name, base]) => [name, { ...base, ...(rateLimits[name] || {}) }]));
  const tooMany = (title, message) => (req, res) => res.status(429).render('error', { status: 429, title, message });
  app.post(['/login', '/login/mfa', '/account/mfa/setup'], createRateLimit(pool, { name: 'auth', ...limits.auth, secret,
    onLimit: tooMany('Too Many Attempts', 'Too many sign-in attempts came from this connection. For your security, please wait 15 minutes and try again.') }));
  // The field app reads JSON. A 429 is something the phone already treats as "try again later": nothing queued is lost.
  app.use('/api/field', createRateLimit(pool, { name: 'field', ...limits.field, secret, keyBy: byUserOrAddress,
    onLimit: (req, res, seconds) => res.status(429).json({ error: 'The server is busy. Your entries are safe on this phone and will be sent again shortly.', retry_after: seconds }) }));
  app.use('/admin', createRateLimit(pool, { name: 'admin', ...limits.admin, secret, keyBy: byUserOrAddress, skip: (req) => req.method === 'GET' || req.method === 'HEAD',
    onLimit: tooMany('Please Slow Down', 'Too many changes were saved in a short time. Please wait a few minutes and try again. Nothing you already saved was lost.') }));
  // The public form's limit is made here but drawn by contactRoutes (onLimit), so a limited visitor gets the form back with their words in it.
  const inquiryLimit = (onLimit) => createRateLimit(pool, { name: 'inquiry', ...limits.inquiry, secret, onLimit });

  app.use(express.urlencoded({ extended: false, limit: '100kb' }));   // reads <form> submissions into req.body
  app.use(sessionMiddleware(pool, env));                               // who is signed in
  // The field app talks JSON and sends its CSRF token in a header, so it sits BEFORE the form-token check below and does its own check.
  app.use('/api/field', fieldRoutes(pool, { photoStore }));
  app.use(locals(LINKS));                                              // values every page can use
  app.use(verifyCsrf);                                                 // every POST must carry the form token

  app.use('/', publicRoutes(pool, { photoStore: photoStore || createPhotoStore(env) }));
  app.use('/', contactRoutes(pool, { env, mailer, limit: inquiryLimit, triage }));
  app.use('/', authRoutes(pool, limiter || createPgLoginLimiter(pool, { secret }), env));
  app.use('/admin', adminRoutes(pool, { getUsdToSbd, photoStore, triage, nextStep, geocode, mailer, siteUrl: (env.SITE_URL || '').replace(/\/+$/, '') }));

  // Anything that did not match above is a 404.
  app.use((req, res, next) => next(Object.assign(new Error('That page could not be found.'), { status: 404 })));

  // The one place every error ends up. Express 5 sends errors from async routes here automatically.
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    const status = err.status && err.status >= 400 && err.status < 600 ? err.status : 500;
    if (status >= 500) console.error(err);
    const message = status < 500 ? err.message : 'Something went wrong on our side. Please try again in a moment.';
    const titles = { 403: 'Please try again', 404: 'Page not found' };
    if (res.headersSent) return;
    res.status(status).render('error', { status, title: titles[status] || 'Something went wrong', message });
  });

  return app;
}

module.exports = { createApp, LINKS, RATE_LIMITS };
