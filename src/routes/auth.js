// =====================================================================================================
// src/routes/auth.js: signing in (password, then a code from an authenticator app) and signing out.
//
//   POST /login              step 1: email + password. A right password does NOT sign anyone in by itself:
//                            it starts a short "pending" sign in that must finish step 2.
//   GET/POST /login/mfa      step 2 for people who already set up two-step verification: a 6-digit code (or a recovery code)
//   GET/POST /account/mfa/setup   step 2 for people who have not: scan a QR code, prove it works, receive recovery codes
//   POST /logout
//
// While a sign in is pending it lives in req.session.pending and ONLY the pages above accept it. The admin area looks at
// req.session.user, which exists only after both steps. Set MFA_REQUIRED=false (local development only) to skip the
// second step for people who have not set it up.
// =====================================================================================================
const express = require('express');
const bcrypt = require('bcryptjs');
const QRCode = require('qrcode');
const { COOKIE_NAME, createLoginLimiter } = require('../middleware');
const { BCRYPT_ROUNDS } = require('../initDb');
const totp = require('../lib/totp');
const secretbox = require('../lib/secretbox');
const { audit } = require('../lib/audit');

const ISSUER = 'SR&C';

// "Where to go after signing in" (for example the field app asks people to sign in, then returns them to /field/).
// Only a plain path on OUR OWN site is allowed. A full address, a "//" start (which browsers read as another website), or ".." would
// let a link on a phishing page send a freshly signed-in person somewhere hostile (an "open redirect"), so they are all refused.
const NEXT_PATTERN = /^\/[A-Za-z0-9\-._~\/]{0,150}$/;
const safeNext = (value) => (typeof value === 'string' && NEXT_PATTERN.test(value) && !value.includes('//') && !value.includes('..') ? value : null);
const PENDING_MINUTES = 10;        // how long someone has to finish step 2 after a correct password

// When the email does not exist we still run a password check against this fake hash, so a wrong email and a
// wrong password take about the same time and an attacker cannot learn which emails are registered.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', BCRYPT_ROUNDS);

// Promise versions of the session functions (express-session still uses callbacks).
const regenerate = (req) => new Promise((resolve, reject) => req.session.regenerate((e) => (e ? reject(e) : resolve())));
const save = (req) => new Promise((resolve, reject) => req.session.save((e) => (e ? reject(e) : resolve())));
const destroy = (req) => new Promise((resolve) => req.session.destroy(() => resolve()));

/** The pending sign in, if there is one and it has not timed out. */
function pendingOf(req) {
  const pending = req.session.pending;
  if (!pending) return null;
  if (Date.now() - pending.at > PENDING_MINUTES * 60 * 1000) { delete req.session.pending; return null; }
  return pending;
}

/** @param limiter  the failures-only lockout: { blocked, fail, clear }, each awaited. createApp passes the PostgreSQL one (src/lib/rate-limit.js)
 *                  so every instance shares it; tests may pass the in-memory one. Every request to these forms is ALSO counted per address by
 *                  the 'auth' request limit in createApp.js, which stops one address trying many emails. */
function authRoutes(pool, limiter = createLoginLimiter(), env = process.env) {
  const router = express.Router();
  const mfaRequired = env.MFA_REQUIRED !== 'false';

  /** Both steps are done: turn the pending sign in into a real one. */
  async function finishLogin(req, pending) {
    req.session.user = { id: pending.id, email: pending.email, name: pending.name, role: pending.role };
    delete req.session.pending;
    req.flash('success', `Welcome back, ${pending.first}.`);
    await save(req);
    await audit(pool, req, 'login', 'signed in');
  }

  router.get('/login', (req, res) => {
    const next = safeNext(req.query.next);
    if (req.session && req.session.user) return res.redirect(next || '/admin');   // already signed in: straight to the staff area
    if (next) req.session.nextAfterLogin = next;        // remembered through the two-step flow; only people who arrive WITH ?next= get a cookie from this page
    res.render('login', { title: 'Admin sign in', noindex: true });
  });

  // ---- step 1: password ----------------------------------------------------------------------------------
  router.post('/login', async (req, res) => {
    const email = typeof req.body.user_email === 'string' ? req.body.user_email.trim().toLowerCase().slice(0, 254) : '';
    const password = typeof req.body.user_password === 'string' ? req.body.user_password.slice(0, 200) : '';
    const key = `${req.ip}|${email}`;

    if (await limiter.blocked(key)) {
      req.flash('error', 'Too many sign-in attempts. Please wait 15 minutes and try again.');
      return res.redirect('/login');
    }

    // Look the user up by email. The query is parameterized ($1) so the email can never alter the SQL.
    const { rows: [user] } = await pool.query(
      'SELECT user_id, user_email, user_password, user_first_name, user_last_name, user_role, mfa_enabled FROM users WHERE user_email = $1', [email]);
    const passwordOk = await bcrypt.compare(password, user ? user.user_password : DUMMY_HASH);

    if (!user || !passwordOk) {
      await limiter.fail(key);
      await audit(pool, req, 'login_failed', `email ${email.slice(0, 100)}`, { email });
      req.flash('error', 'Incorrect email or password.');   // the same message for both cases, on purpose
      return res.redirect('/login');
    }

    await limiter.clear(key);
    const next = req.session.nextAfterLogin || null;    // read BEFORE the new session replaces this one
    // Start a brand-new session id at login, so an id someone planted earlier is useless (session fixation).
    await regenerate(req);
    const pending = {
      id: user.user_id, email: user.user_email, name: `${user.user_first_name} ${user.user_last_name}`, first: user.user_first_name,
      role: user.user_role, at: Date.now(), stage: user.mfa_enabled ? 'verify' : 'enroll', next,
    };
    if (!user.mfa_enabled && !mfaRequired) { await finishLogin(req, pending); return res.redirect(pending.next || '/admin'); }   // development only
    req.session.pending = pending;
    await save(req);
    return res.redirect(user.mfa_enabled ? '/login/mfa' : '/account/mfa/setup');
  });

  // ---- step 2 (already set up): the code ------------------------------------------------------------------
  router.get('/login/mfa', (req, res) => {
    const pending = pendingOf(req);
    if (!pending || pending.stage !== 'verify') return res.redirect('/login');
    return res.render('mfa-verify', { title: 'Two-Step Verification', noindex: true });
  });

  router.post('/login/mfa', async (req, res) => {
    const pending = pendingOf(req);
    if (!pending || pending.stage !== 'verify') return res.redirect('/login');
    const key = `mfa|${pending.id}|${req.ip}`;
    if (await limiter.blocked(key)) {
      req.flash('error', 'Too many wrong codes. Please wait 15 minutes and try again.');
      return res.redirect('/login/mfa');
    }
    const code = typeof req.body.code === 'string' ? req.body.code.trim().slice(0, 20) : '';
    const { rows: [user] } = await pool.query('SELECT mfa_secret_enc, mfa_last_step, mfa_recovery_hashes FROM users WHERE user_id = $1', [pending.id]);

    if (user && user.mfa_secret_enc) {
      if (/^\d{3}\s?\d{3}$/.test(code)) {
        const step = totp.verifyTotp(secretbox.decrypt(user.mfa_secret_enc, env), code, { lastStep: user.mfa_last_step });
        if (step !== null) {
          await pool.query('UPDATE users SET mfa_last_step = $1 WHERE user_id = $2', [step, pending.id]);
          await limiter.clear(key);
          await finishLogin(req, pending);
          return res.redirect(pending.next || '/admin');
        }
      } else if (totp.looksLikeRecovery(code)) {
        const hash = totp.hashRecovery(code);
        const hashes = Array.isArray(user.mfa_recovery_hashes) ? user.mfa_recovery_hashes : [];
        if (hashes.includes(hash)) {
          await pool.query('UPDATE users SET mfa_recovery_hashes = $1 WHERE user_id = $2', [JSON.stringify(hashes.filter((h) => h !== hash)), pending.id]);
          await limiter.clear(key);
          await audit(pool, req, 'mfa_recovery_used', `${hashes.length - 1} recovery codes left`);
          await finishLogin(req, pending);
          return res.redirect(pending.next || '/admin');
        }
      }
    }
    await limiter.fail(key);
    await audit(pool, req, 'mfa_failed', 'wrong code');
    req.flash('error', 'That code did not work. Check the app and try again.');
    return res.redirect('/login/mfa');
  });

  // ---- step 2 (first time): set up the authenticator ---------------------------------------------------------
  router.get('/account/mfa/setup', async (req, res) => {
    if (req.session.user) return res.redirect('/admin');
    const pending = pendingOf(req);
    if (!pending || pending.stage !== 'enroll') return res.redirect('/login');
    // The new secret waits in the session until the person proves their app works. It is saved in the database only then.
    if (!pending.newSecret) { pending.newSecret = totp.generateSecret(); await save(req); }
    const uri = totp.otpauthUri({ email: pending.email, secret: pending.newSecret, issuer: ISSUER });
    const qrSvg = await QRCode.toString(uri, { type: 'svg', margin: 1, width: 220, errorCorrectionLevel: 'M' });
    return res.render('mfa-setup', {
      title: 'Set Up Two-Step Verification', noindex: true, qrSvg,
      secret: pending.newSecret, secretSpaced: pending.newSecret.match(/.{1,4}/g).join(' '),
    });
  });

  router.post('/account/mfa/setup', async (req, res) => {
    const pending = pendingOf(req);
    if (!pending || pending.stage !== 'enroll' || !pending.newSecret) return res.redirect('/login');
    const key = `mfa|${pending.id}|${req.ip}`;
    if (await limiter.blocked(key)) {
      req.flash('error', 'Too many wrong codes. Please wait 15 minutes and try again.');
      return res.redirect('/account/mfa/setup');
    }
    const code = typeof req.body.code === 'string' ? req.body.code.trim().slice(0, 10) : '';
    const step = totp.verifyTotp(pending.newSecret, code);
    if (step === null) {
      await limiter.fail(key);
      req.flash('error', 'That code did not match. Make sure the app shows the SR&C account, then type the new code.');
      return res.redirect('/account/mfa/setup');
    }
    const codes = totp.generateRecoveryCodes(10);
    await pool.query(
      'UPDATE users SET mfa_enabled = TRUE, mfa_secret_enc = $1, mfa_last_step = $2, mfa_recovery_hashes = $3 WHERE user_id = $4',
      [secretbox.encrypt(pending.newSecret, env), step, JSON.stringify(codes.map(totp.hashRecovery)), pending.id]);
    await limiter.clear(key);
    await audit(pool, req, 'mfa_enrolled', 'two-step verification turned on');
    await finishLogin(req, pending);
    return res.render('mfa-recovery', { title: 'Save Your Recovery Codes', noindex: true, codes, continueUrl: pending.next || '/admin' });
  });

  // Logging out destroys the server-side session AND removes the cookie from the browser.
  router.post('/logout', async (req, res) => {
    if (req.session.user) await audit(pool, req, 'logout', '');
    await destroy(req);
    res.clearCookie(COOKIE_NAME);
    res.redirect('/?signedout=1');
  });

  return router;
}

module.exports = { authRoutes, safeNext };
