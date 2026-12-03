// tests/email-logo.test.js: the logo shown in our emails can be embedded by other sites (an email program is "another site"), and nothing else is opened up.
// Why it matters: helmet sends Cross-Origin-Resource-Policy: same-origin by default, which made the logo a broken picture in every email. Needs TEST_DATABASE_URL. Skipped otherwise.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { startApp } = require('./helpers');

const skip = process.env.TEST_DATABASE_URL ? false : 'TEST_DATABASE_URL is not set';
let app;
before(async () => { if (!skip) app = await startApp(); });
after(async () => { if (app) await app.close(); });
const get = (p) => fetch(`${app.base}${p}`);

test('the logo the emails link to is served as an image that other sites may embed', { skip }, async () => {
  const r = await get('/img/srca-logo.jpg');
  assert.equal(r.status, 200); assert.match(r.headers.get('content-type'), /^image\/jpeg/);
  assert.equal(r.headers.get('cross-origin-resource-policy'), 'cross-origin');
});

test('the address the emails use is exactly that file (so a rename cannot silently break the emails again)', () => {
  for (const f of ['src/routes/contact.js', 'src/routes/crm.js']) {
    assert.ok(fs.readFileSync(path.join(__dirname, '..', f), 'utf8').includes('/img/srca-logo.jpg'), `${f} should use /img/srca-logo.jpg`);
  }
  assert.ok(fs.existsSync(path.join(__dirname, '..', 'public', 'img', 'srca-logo.jpg')));
});

test('SAFETY: nothing else is opened up; other images, the stylesheet and the pages keep same-origin', { skip }, async () => {
  for (const p of ['/img/srca-logo.svg', '/css/site.css', '/', '/login']) {
    const r = await get(p);
    assert.equal(r.headers.get('cross-origin-resource-policy'), 'same-origin', `${p} must stay same-origin`);
  }
});
