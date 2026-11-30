// =====================================================================================================
// src/routes/auth.js: signing in and signing out.
// The sign-in form (a pop-up from the footer button, or the /login page) posts here with two fields: user_email and user_password.
// =====================================================================================================
const express = require('express');
const bcrypt = require('bcryptjs');
const { COOKIE_NAME, createLoginLimiter } = require('../middleware');
const { BCRYPT_ROUNDS } = require('../initDb');

// When the email does not exist we still run a password check against this fake hash, so a wrong email and a
// wrong password take about the same time and an attacker cannot learn which emails are registered.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', BCRYPT_ROUNDS);

// Promise versions of the session functions (express-session still uses callbacks).
const regenerate = (req) => new Promise((resolve, reject) => req.session.regenerate((e) => (e ? reject(e) : resolve())));
const save = (req) => new Promise((resolve, reject) => req.session.save((e) => (e ? reject(e) : resolve())));
const destroy = (req) => new Promise((resolve) => req.session.destroy(() => resolve()));

function authRoutes(pool, limiter = createLoginLimiter()) {
  const router = express.Router();

  // The sign-in form normally pops up from the "Admin sign in" button in the footer. This page holds the
  // same form for browsers without JavaScript, and is where a failed sign-in lands so the error is visible.
  router.get('/login', (req, res) => {
    if (req.session && req.session.user) return res.redirect('/');
    res.render('login', { title: 'Admin sign in', noindex: true });
  });

  router.post('/login', async (req, res) => {
    const email = typeof req.body.user_email === 'string' ? req.body.user_email.trim().toLowerCase().slice(0, 254) : '';
    const password = typeof req.body.user_password === 'string' ? req.body.user_password.slice(0, 200) : '';
    const key = `${req.ip}|${email}`;

    if (limiter.blocked(key)) {
      req.flash('error', 'Too many sign-in attempts. Please wait 15 minutes and try again.');
      return res.redirect('/login');
    }

    // Look the user up by email. The query is parameterized ($1) so the email can never alter the SQL.
    const { rows: [user] } = await pool.query(
      'SELECT user_id, user_email, user_password, user_first_name, user_last_name FROM users WHERE user_email = $1', [email]);
    const passwordOk = await bcrypt.compare(password, user ? user.user_password : DUMMY_HASH);

    if (!user || !passwordOk) {
      limiter.fail(key);
      req.flash('error', 'Incorrect email or password.');   // the same message for both cases, on purpose
      return res.redirect('/login');
    }

    limiter.clear(key);
    // Start a brand-new session id at login, so an id someone planted earlier is useless (session fixation).
    await regenerate(req);
    req.session.user = { id: user.user_id, email: user.user_email, name: `${user.user_first_name} ${user.user_last_name}` };
    req.flash('success', `Welcome back, ${user.user_first_name}. Your maintain buttons are ready.`);
    await save(req);
    return res.redirect('/');
  });

  // Logging out destroys the server-side session AND removes the cookie from the browser.
  router.post('/logout', async (req, res) => {
    await destroy(req);
    res.clearCookie(COOKIE_NAME);
    res.redirect('/?signedout=1');
  });

  return router;
}

module.exports = { authRoutes };
