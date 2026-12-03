// tests/assets.test.js: version stamps on our stylesheet and scripts (src/lib/assets.js).
// Why it matters: browsers keep these files for an hour. Without a stamp that changes when the file does, a deploy leaves some visitors with the NEW page and the
// OLD stylesheet (images too big, text in the wrong place). With it, a changed file has a new address, so nobody can hold a mismatched pair.
// The unit tests need no database; the page tests need TEST_DATABASE_URL (skipped otherwise).
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createAssetHelper } = require('../src/lib/assets');
const { startApp, browser } = require('./helpers');

const skip = process.env.TEST_DATABASE_URL ? false : 'TEST_DATABASE_URL is not set';
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'srca-assets-'));

test('the stamp is a fingerprint of the file: same content, same address; changed content, NEW address', () => {
  const dir = tmp(); fs.mkdirSync(path.join(dir, 'css'));
  const file = path.join(dir, 'css', 'site.css'); fs.writeFileSync(file, 'body { color: black; }');
  const asset = createAssetHelper(dir);
  const first = asset('/css/site.css');
  assert.match(first, /^\/css\/site\.css\?v=[0-9a-f]{10}$/); assert.equal(asset('/css/site.css'), first, 'asked again, the same address');
  fs.writeFileSync(file, 'body { color: black; }');                                  // rewritten with identical content: still the same address
  assert.equal(createAssetHelper(dir)('/css/site.css'), first);
  fs.writeFileSync(file, 'body { color: red; }\n');
  const later = Date.now() / 1000 + 5; fs.utimesSync(file, later, later);             // a new modification time, as a real deploy has
  assert.notEqual(asset('/css/site.css'), first, 'the file changed, so the address changed: browsers must fetch it fresh');
});

test('unsafe or missing paths are returned unchanged and never throw', () => {
  const asset = createAssetHelper(tmp());
  for (const bad of ['/nope.css', '/../etc/passwd', '/css/../../x', 'https://evil.example/x.js', '//evil.example/x.js', '', undefined, null, 42, '/with space.css', '/a\u0000b.css']) assert.equal(asset(bad), bad, String(bad));
});

let app;
before(async () => { if (!skip) app = await startApp(); });
after(async () => { if (app) await app.close(); });

test('public and staff pages link their stylesheet and scripts WITH a stamp, and the stamped address really loads', { skip }, async () => {
  const pub = (await browser(app.base).get('/')).text;
  const admin = browser(app.base); await admin.login();
  const staff = (await admin.get('/admin')).text;
  for (const [name, html] of [['public page', pub], ['staff page', staff]]) {
    const css = html.match(/href="(\/css\/site\.css\?v=[0-9a-f]{10})"/); assert.ok(css, `${name} links the stamped stylesheet`);
    assert.ok(!/(?:href|src)="\/(?:css|js)\/[^"?]*"/.test(html), `${name} has no unstamped /css or /js link left`);
    const res = await fetch(app.base + css[1]); assert.equal(res.status, 200); assert.match(res.headers.get('content-type'), /text\/css/);
  }
  const js = pub.match(/src="(\/js\/site\.js\?v=[0-9a-f]{10})"/); assert.ok(js, 'the script is stamped too');
  assert.equal((await fetch(app.base + js[1])).status, 200);
});
