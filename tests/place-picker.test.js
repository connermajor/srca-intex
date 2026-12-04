// tests/place-picker.test.js: the place picker on the admin Projects form (src/lib/geocode.js, GET /admin/projects/places/search and /reverse).
// What matters: the outside service's answer is untrusted (no markup, no positions outside the Solomon Islands), only editors and admins can
// use it, a place we already have keeps our spelling (so picking it reuses that place), and when the service is down the search still answers.
// The rules run with no network. The routes need TEST_DATABASE_URL (wiped) and use a fake map service on this machine, never the internet.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const bcrypt = require('bcryptjs');
const { toPlace, provinceName, createGeocoder, MAIN_PLACES, inBox } = require('../src/lib/geocode');

// ------------------------------------------------------------------------------------------------------------------ the rules on their own
test('toPlace: a village result becomes town, short province and a 5-decimal position', () => {
  const p = toPlace({ lat: '-8.7676012', lon: '160.7034011', name: 'Auki', address: { town: 'Auki', state: 'Malaita Province', country: 'Solomon Islands' } });
  assert.deepEqual(p, { town: 'Auki', province: 'Malaita', lat: -8.7676, lng: 160.7034, label: 'Auki, Malaita' });
  assert.equal(provinceName('Western Province'), 'Western');
});

test('toPlace: the answer is untrusted: markup is stripped, long names are cut, and anything outside the Solomon Islands or unnamed is dropped', () => {
  const evil = toPlace({ lat: '-9.4', lon: '160', address: { village: '<script>alert(1)</script>Tetere', state: 'Guadalcanal' } });
  assert.doesNotMatch(evil.town, /[<>]/); assert.match(evil.town, /Tetere/);
  assert.equal(toPlace({ lat: '-9.4', lon: '160', address: { village: 'x'.repeat(500) } }).town.length, 80);
  assert.equal(toPlace({ lat: '40.7', lon: '-74', address: { city: 'New York' } }), null, 'outside the Solomon Islands');
  assert.equal(toPlace({ lat: 'NaN', lon: '160', address: { village: 'Nowhere' } }), null, 'not a number');
  assert.equal(toPlace({ lat: '-9.4', lon: '160', address: {} }), null, 'no name');
  assert.equal(toPlace(null), null); assert.equal(toPlace('text'), null);
});

test('the geocoder: a timeout or an error answer is "not ok" (never thrown), and a repeat search is answered from the cache', async () => {
  let calls = 0;
  const slow = createGeocoder({ fetchImpl: (url, { signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted')))), timeoutMs: 20, minGapMs: 0 });
  assert.deepEqual(await slow.search('Auki'), { ok: false, places: [] });
  const broken = createGeocoder({ fetchImpl: async () => ({ ok: false, json: async () => ({}) }), minGapMs: 0 });
  assert.equal((await broken.search('Auki')).ok, false);
  const counting = createGeocoder({ minGapMs: 0, fetchImpl: async () => { calls += 1; return { ok: true, json: async () => [{ lat: '-8.77', lon: '160.7', address: { town: 'Auki', state: 'Malaita Province' } }] }; } });
  await counting.search('Auki'); await counting.search('Auki');
  assert.equal(calls, 1, 'the second identical search did not call the service');
});

test('the main towns shown on focus: one per province at most, each with a position inside the Solomon Islands', () => {
  assert.ok(MAIN_PLACES.length >= 8);
  for (const p of MAIN_PLACES) assert.ok(inBox(p.lat, p.lng), p.label);
  assert.equal(new Set(MAIN_PLACES.map((p) => p.province)).size, MAIN_PLACES.length, 'no province twice');
});

// ------------------------------------------------------------------------------------------------------------------ through the real app
const skip = process.env.TEST_DATABASE_URL ? false : 'TEST_DATABASE_URL is not set';
let app, fake, fakeUrl, fakeDown = false, lastQuery = null, admin, viewer, editor;

before(async () => {
  if (skip) return;
  // A fake Nominatim: /search answers Auki, Gizo (with an evil name) and a place in Fiji; /reverse answers Gizo.
  fake = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    lastQuery = { path: u.pathname, params: Object.fromEntries(u.searchParams), ua: req.headers['user-agent'] };
    if (fakeDown) { res.writeHead(503); res.end(); return; }
    res.writeHead(200, { 'content-type': 'application/json' });
    if (u.pathname === '/reverse') { res.end(JSON.stringify({ lat: '-8.1030', lon: '156.8419', address: { town: 'Gizo', state: 'Western Province' } })); return; }
    res.end(JSON.stringify([
      { lat: '-8.7676', lon: '160.7034', address: { town: 'Auki', state: 'Malaita Province' } },
      { lat: '-8.1030', lon: '156.8419', address: { town: 'Gizo<img src=x onerror=alert(1)>', state: 'Western Province' } },
      { lat: '-18.14', lon: '178.44', address: { city: 'Suva', state: 'Central' } },
    ]));
  });
  await new Promise((r) => fake.listen(0, '127.0.0.1', r));
  fakeUrl = `http://127.0.0.1:${fake.address().port}`;

  const { startApp, browser } = require('./helpers');
  app = await startApp({ env: { GEOCODER_URL: fakeUrl } });
  for (const [email, role] of [['viewer@srca.test', 'viewer'], ['editor@srca.test', 'editor']]) {
    await app.pool.query(`INSERT INTO users (user_email, user_password, user_first_name, user_last_name, user_role) VALUES ($1, $2, 'Test', $3, $4)`, [email, bcrypt.hashSync('Picker-test-pw-1', 4), role, role]);
  }
  // A place we already have, spelled our way, with no position yet.
  await app.pool.query(`INSERT INTO locations (location_town, location_province) VALUES ('Auki', 'Malaita')`);
  admin = browser(app.base); await admin.login();
  editor = browser(app.base); await editor.login('editor@srca.test', 'Picker-test-pw-1');
  viewer = browser(app.base); await viewer.login('viewer@srca.test', 'Picker-test-pw-1');
});
after(async () => { if (app) await app.close(); if (fake) fake.close(); });

const json = async (who, path) => { const r = await who.get(path); return { status: r.status, body: r.status === 200 || r.status === 400 ? JSON.parse(r.text) : null }; };

test('search: saved places first in our spelling, then OpenStreetMap results, cleaned and limited to the Solomon Islands', { skip }, async () => {
  const { status, body } = await json(editor, '/admin/projects/places/search?q=Auki');
  assert.equal(status, 200); assert.equal(body.lookup, 'ok');
  assert.deepEqual(body.places[0], { town: 'Auki', province: 'Malaita', lat: -8.7676, lng: 160.7034, label: 'Auki, Malaita', saved: true },
    'our saved Auki comes first, given the map position it lacked');
  assert.equal(body.places.filter((p) => p.town === 'Auki').length, 1, 'not listed twice');
  assert.ok(body.places.every((p) => p.lat >= -13 && p.lat <= -4.5), 'Suva (Fiji) is dropped');
  assert.doesNotMatch(JSON.stringify(body), /[<>]/, 'no markup from the outside service');
  // What we sent the service: the words typed, limited to the Solomon Islands, with a generic user agent.
  assert.equal(lastQuery.params.q, 'Auki'); assert.equal(lastQuery.params.countrycodes, 'sb'); assert.match(lastQuery.ua, /^SRC-INTEX/);
});

test('reverse: a dropped pin is named; a spot outside the Solomon Islands is refused without asking the service', { skip }, async () => {
  const { body } = await json(admin, '/admin/projects/places/reverse?lat=-8.1&lng=156.84');
  assert.deepEqual(body.places.map((p) => [p.town, p.province, p.saved]), [['Gizo', 'Western', false]]);
  lastQuery = null;
  assert.equal((await json(admin, '/admin/projects/places/reverse?lat=40&lng=-74')).status, 400);
  assert.equal((await json(admin, '/admin/projects/places/reverse?lat=abc&lng=1')).status, 400);
  assert.equal(lastQuery, null, 'the service was not called');
});

test('when the map service is down, search still lists our saved places and says the lookup is unavailable', { skip }, async () => {
  fakeDown = true;
  const { status, body } = await json(editor, '/admin/projects/places/search?q=auk');
  fakeDown = false;
  assert.equal(status, 200); assert.equal(body.lookup, 'unavailable');
  assert.deepEqual(body.places.map((p) => p.label), ['Auki, Malaita']);
});

test('only editors and admins can search; a viewer is refused and a signed-out visitor is sent to sign in; too-short searches are refused', { skip }, async () => {
  const { browser } = require('./helpers');
  assert.equal((await viewer.get('/admin/projects/places/search?q=Auki')).status, 403);
  assert.equal((await viewer.get('/admin/projects/places/reverse?lat=-8.1&lng=156.84')).status, 403);
  assert.equal((await browser(app.base).get('/admin/projects/places/search?q=Auki')).status, 302);
  assert.equal((await json(editor, '/admin/projects/places/search?q=a')).status, 400);
});

test('suggestions as you type come from OUR data only (never OpenStreetMap): main towns on focus, saved places first when typing', { skip }, async () => {
  lastQuery = null;
  const focus = await json(editor, '/admin/projects/places/suggest');
  assert.equal(focus.status, 200);
  assert.deepEqual(focus.body.places.map((p) => p.town).sort(), MAIN_PLACES.map((p) => p.town).sort(), 'an empty box lists the main towns');
  const auki = focus.body.places.find((p) => p.town === 'Auki');
  assert.equal(auki.saved, true, 'a main town SR&C already uses is marked, in our spelling');
  const typed = await json(editor, '/admin/projects/places/suggest?q=auk');
  assert.equal(typed.body.places[0].label, 'Auki, Malaita');
  assert.equal(typed.body.places.filter((p) => p.town === 'Auki').length, 1, 'not listed twice');
  assert.ok((await json(editor, '/admin/projects/places/suggest?q=gizo')).body.places.some((p) => p.town === 'Gizo'), 'a main town matches by name');
  assert.ok((await json(editor, '/admin/projects/places/suggest?q=temotu')).body.places.some((p) => p.town === 'Lata'), 'or by its province');
  assert.deepEqual((await json(editor, '/admin/projects/places/suggest?q=%25_%27%3B')).body.places, [], 'LIKE wildcards and quotes match nothing');
  assert.equal(lastQuery, null, 'typing never called the map service (its policy forbids autocomplete)');
  // Same roles as search.
  assert.equal((await viewer.get('/admin/projects/places/suggest')).status, 403);
  const { browser } = require('./helpers');
  assert.equal((await browser(app.base).get('/admin/projects/places/suggest?q=Auki')).status, 302);
});

test('the project form carries the picker and still has the four plain boxes it fills, so it works without JavaScript', { skip }, async () => {
  const html = (await editor.get('/admin/projects/new')).text;
  assert.ok(html.includes('data-place-picker')); assert.ok(html.includes('id="place-map"')); assert.match(html, /place-picker\.js/);
  for (const name of ['location_town', 'location_province', 'location_latitude', 'location_longitude']) assert.ok(html.includes(`name="${name}"`), name);
});
