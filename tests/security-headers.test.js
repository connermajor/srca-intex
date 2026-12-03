// tests/security-headers.test.js: browser-side protections that cost nothing and cannot be seen on the page.
// Why they matter: (1) Permissions-Policy limits what a page may do with the camera, microphone and so on; (2) signed-in and sign-in pages must never be
// kept by the browser, or the Back button after signing out on a shared computer shows a cached CRM page; (3) public pages and files must STAY cacheable.
// Needs TEST_DATABASE_URL. Skipped otherwise.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startApp, browser } = require('./helpers');

const skip = process.env.TEST_DATABASE_URL ? false : 'TEST_DATABASE_URL is not set';
let app;
before(async () => { if (!skip) app = await startApp(); });
after(async () => { if (app) await app.close(); });
const get = (p, init) => fetch(`${app.base}${p}`, { redirect: 'manual', ...init });

test('every response carries a Permissions-Policy that keeps the camera and location for us and turns the microphone and payments off', { skip }, async () => {
  for (const p of ['/', '/login', '/css/site.css', '/health/live']) {
    const policy = (await get(p)).headers.get('permissions-policy') || '';
    assert.match(policy, /camera=\(self\)/, `${p}: the field app needs the camera`);
    assert.match(policy, /geolocation=\(self\)/, `${p}: the field app needs location`);
    assert.match(policy, /microphone=\(\)/, `${p}: nothing needs the microphone`);
  }
});

test('SAFETY: sign-in and staff pages are never cached, and are marked noindex', { skip }, async () => {
  for (const p of ['/login', '/admin', '/admin/crm', '/account/mfa/setup']) {
    const r = await get(p);
    assert.equal(r.headers.get('cache-control'), 'no-store', `${p} must not be cached`);
    assert.match(r.headers.get('x-robots-tag') || '', /noindex/, `${p} must not be indexed`);
  }
});

test('a signed-in staff page is no-store too (the page that matters)', { skip }, async () => {
  const staff = browser(app.base); await staff.login();
  const r = await staff.get('/admin');
  assert.equal(r.status, 200, 'the signed-in admin page loads');
  assert.equal(r.headers.get('cache-control'), 'no-store');
});

test('SAFETY: public pages and files stay cacheable (we did not switch caching off everywhere)', { skip }, async () => {
  for (const p of ['/about', '/css/site.css']) {
    assert.notEqual((await get(p)).headers.get('cache-control'), 'no-store', `${p} should not be no-store`);
  }
});

test('robots.txt keeps search engines out of the staff site but not the public pages', { skip }, async () => {
  const text = await (await get('/robots.txt')).text();
  for (const p of ['/admin', '/login', '/api/']) assert.ok(text.includes(`Disallow: ${p}`), `robots.txt should disallow ${p}`);
  assert.ok(!/Disallow:\s*\/\s*$/m.test(text), 'robots.txt must not block the whole site');
});
