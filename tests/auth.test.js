// =====================================================================================================
// tests/auth.test.js: the two-step sign in, end to end, against a real (throwaway) PostgreSQL database.
// Runs with MFA_REQUIRED=true, like production. (Role tests are in site.test.js.)
// =====================================================================================================
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startApp, browser, ADMIN } = require('./helpers');
const totp = require('../src/lib/totp');

if (!process.env.TEST_DATABASE_URL) {
  console.log('Skipping auth tests: set TEST_DATABASE_URL to a throwaway PostgreSQL database to run them.');
  process.exit(0);
}

let ctx;
before(async () => { ctx = await startApp({ mfa: true }); });
after(async () => { await ctx.close(); });

const secretFrom = (html) => (html.match(/data-secret="([A-Z2-7]+)"/) || [])[1];
const codesFrom = (html) => [...html.matchAll(/<code>([A-Z2-7]{5}-[A-Z2-7]{5})<\/code>/g)].map((m) => m[1]);
const logout = (b) => b.submit('/admin', '/logout', {});

let secret;      // the authenticator secret the first test sets up, reused by the later ones
let recovery;    // the recovery codes it was given

test('a correct password alone does not sign you in: you must set up two-step verification first', async () => {
  const b = browser(ctx.base);
  const r = await b.login();
  assert.equal(r.status, 302); assert.equal(r.location, '/account/mfa/setup');
  assert.equal((await b.get('/admin')).status, 302, 'the admin area is still closed while sign in is pending');
  assert.equal((await b.get('/admin/users')).status, 302);

  const page = await b.get('/account/mfa/setup');
  assert.equal(page.status, 200);
  assert.match(page.text, /<svg/, 'a QR code is shown');
  secret = secretFrom(page.text);
  assert.ok(secret, 'the setup key is shown for people who cannot scan');
  assert.equal(secretFrom((await b.get('/account/mfa/setup')).text), secret, 'reloading the page keeps the same key');

  let wrong = await b.submit('/account/mfa/setup', '/account/mfa/setup', { code: '000000' });
  assert.equal(wrong.location, '/account/mfa/setup');
  assert.equal(await count('mfa_enabled'), 0, 'a wrong code turns nothing on');

  const done = await b.submit('/account/mfa/setup', '/account/mfa/setup', { code: totp.totp(secret) });
  assert.equal(done.status, 200); assert.match(done.text, /Save Your Recovery Codes/);
  recovery = codesFrom(done.text);
  assert.equal(recovery.length, 10);
  assert.equal((await b.get('/admin')).status, 200, 'now signed in');

  const row = (await ctx.pool.query('SELECT mfa_enabled, mfa_secret_enc, mfa_recovery_hashes FROM users WHERE user_email=$1', [ADMIN.email])).rows[0];
  assert.equal(row.mfa_enabled, true);
  assert.doesNotMatch(row.mfa_secret_enc, new RegExp(secret), 'the secret is stored encrypted');
  assert.ok(!JSON.stringify(row.mfa_recovery_hashes).includes(recovery[0]), 'recovery codes are stored hashed');
});

async function count(column) {
  return (await ctx.pool.query(`SELECT count(*)::int AS n FROM users WHERE ${column}`)).rows[0].n;
}

test('signing in again asks for a code; a wrong code is refused; a right one works', async () => {
  const b = browser(ctx.base);
  let r = await b.login();
  assert.equal(r.location, '/login/mfa');
  assert.equal((await b.get('/admin')).status, 302, 'password only is not enough');

  r = await b.submit('/login/mfa', '/login/mfa', { code: '123456' });
  assert.equal(r.location, '/login/mfa');
  assert.match((await b.get('/login/mfa')).text, /That code did not work/);
  assert.equal((await b.get('/admin')).status, 302);

  // The enrollment code is from the current step, so use the NEXT step's code (a real person would simply wait).
  r = await b.submit('/login/mfa', '/login/mfa', { code: totp.totp(secret, Date.now() + 30000) });
  assert.equal(r.location, '/admin');
  assert.equal((await b.get('/admin')).status, 200);
  await logout(b);
});

test('a code cannot be used twice (replay protection)', async () => {
  const code = totp.totp(secret, Date.now() + 30000);      // the step the previous test already used
  const b = browser(ctx.base); await b.login();
  const r = await b.submit('/login/mfa', '/login/mfa', { code });
  assert.equal(r.location, '/login/mfa', 'refused');
  assert.equal((await b.get('/admin')).status, 302);
});

test('a recovery code signs you in once and then stops working', async () => {
  let b = browser(ctx.base); await b.login();
  let r = await b.submit('/login/mfa', '/login/mfa', { code: recovery[0].toLowerCase() });
  assert.equal(r.location, '/admin'); assert.equal((await b.get('/admin')).status, 200);
  await logout(b);

  b = browser(ctx.base); await b.login();
  r = await b.submit('/login/mfa', '/login/mfa', { code: recovery[0] });
  assert.equal(r.location, '/login/mfa', 'the same recovery code is refused the second time');
  r = await b.submit('/login/mfa', '/login/mfa', { code: recovery[1] });
  assert.equal(r.location, '/admin', 'a different one works');
});

test('the second step also returns you to the page you were headed to (a recovery code works too)', async () => {
  const b = browser(ctx.base);
  const r = await b.submit('/login?next=%2Ffield%2F', '/login', { user_email: ADMIN.email, user_password: ADMIN.password });
  assert.equal(r.location, '/login/mfa');
  const done = await b.submit('/login/mfa', '/login/mfa', { code: recovery[2] });
  assert.equal(done.location, '/field/');
  const hostile = browser(ctx.base);
  await hostile.submit('/login?next=%2F%2Fevil.example', '/login', { user_email: ADMIN.email, user_password: ADMIN.password });
  assert.equal((await hostile.submit('/login/mfa', '/login/mfa', { code: recovery[3] })).location, '/admin', 'a hostile next is ignored: you land on the default page');
});

test('too many wrong codes locks the second step for that person', async () => {
  const b = browser(ctx.base); await b.login();
  for (let i = 0; i < 10; i += 1) await b.submit('/login/mfa', '/login/mfa', { code: '000000' });
  const r = await b.submit('/login/mfa', '/login/mfa', { code: totp.totp(secret, Date.now() + 60000) });
  assert.equal(r.location, '/login/mfa');
  assert.match((await b.get('/login/mfa')).text, /Too many wrong codes/);
  assert.equal((await b.get('/admin')).status, 302);
});

test('an admin can reset someone\'s two-step verification, and they set it up again', async () => {
  // A fresh limiter state: restart the app (the lock above is in memory).
  await ctx.close(); ctx = await startApp({ mfa: true });
  // Re-enroll the admin quickly, then create and enroll nothing else: reset the admin's own entry through the route.
  let b = browser(ctx.base); await b.login();
  const page = await b.get('/account/mfa/setup'); const s2 = secretFrom(page.text);
  await b.submit('/account/mfa/setup', '/account/mfa/setup', { code: totp.totp(s2) });
  const id = (await ctx.pool.query('SELECT user_id FROM users WHERE user_email=$1', [ADMIN.email])).rows[0].user_id;
  const r = await b.submit('/admin/users', `/admin/users/${id}/reset-mfa`, {});
  assert.equal(r.status, 302);
  assert.equal(await count('mfa_enabled'), 0);
  assert.ok((await ctx.pool.query("SELECT 1 FROM audit_log WHERE action='mfa_reset'")).rowCount === 1, 'the reset was logged');
  await logout(b);
  b = browser(ctx.base);
  assert.equal((await b.login()).location, '/account/mfa/setup', 'asked to set it up again');
});

test('the audit log recorded the two-step events', async () => {
  const actions = (await ctx.pool.query('SELECT DISTINCT action FROM audit_log')).rows.map((r) => r.action);
  for (const wanted of ['mfa_enrolled', 'mfa_reset', 'login']) assert.ok(actions.includes(wanted), wanted);
});

test('after setting up two-step verification, "Continue" goes back to where you were headed', async () => {
  const b = browser(ctx.base);
  const r = await b.submit('/login?next=%2Ffield%2F', '/login', { user_email: ADMIN.email, user_password: ADMIN.password });
  assert.equal(r.location, '/account/mfa/setup');
  const s = secretFrom((await b.get('/account/mfa/setup')).text);
  const done = await b.submit('/account/mfa/setup', '/account/mfa/setup', { code: totp.totp(s) });
  assert.match(done.text, /href="\/field\/">I Saved Them, Continue/);
});
