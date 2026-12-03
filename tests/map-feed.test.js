// tests/map-feed.test.js: the public map is fed by APPROVED field work, end to end: a phone adds a place and records entries, a reviewer
// approves them in the admin, and only then does the place get a pin. What must hold (src/lib/map-data.js):
//   - no approved entry, no pin: a project typed into the admin, or work still pending or rejected, never shows;
//   - a place added from the phone (no saved position) is pinned at the ROUNDED average of its approved entries' accurate GPS readings,
//     so no single reading (a house) is ever published;
//   - no note, consent name or staff name reaches the page or the JSON;
//   - "as of" is the latest approval behind the numbers.
// Needs TEST_DATABASE_URL (this test wipes that database). Skipped otherwise.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const { startApp, browser } = require('./helpers');
const { memoryStore } = require('../src/lib/photo-store');

const skip = process.env.TEST_DATABASE_URL ? false : 'TEST_DATABASE_URL is not set';
let app, editor, csrf;
const q = (sql, params) => app.pool.query(sql, params);
const today = new Date().toISOString().slice(0, 10);

/** The phone's JSON calls, signed in as the editor. */
async function phone(method, path, body) {
  const headers = { cookie: [...editor.jar].map(([k, v]) => `${k}=${v}`).join('; '), 'content-type': 'application/json' };
  if (csrf) headers['x-csrf-token'] = csrf;
  const res = await fetch(app.base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const entry = (target, location, extra = {}) => ({
  client_id: crypto.randomUUID(), target, pillar: 'basic_human_needs', entry_type: 'people_served', entry_date: today,
  location, location_missing: !location, metrics: { people_served: 5 }, note: 'Talked with Mere Tome at her house',
  consent: { recorded: true, names: 'Mere Tome and Joseph Tome', includes_child: false, guardian_consent: false }, photo_count: 0,
  recorded_at: new Date().toISOString(), ...extra,
});
async function record(target, location, extra) {
  const r = await phone('POST', '/api/field/entries', entry(target, location, extra));
  assert.equal(r.status, 201, JSON.stringify(r.json));
  return r.json.server_id;
}
const decide = (id, action) => editor.submit(`/admin/review/${id}`, `/admin/review/${id}/${action}`, {});
const getMap = async () => { const r = await browser(app.base).get('/api/map'); return { text: r.text, map: JSON.parse(r.text) }; };

before(async () => {
  if (skip) return;
  app = await startApp({ photoStore: memoryStore() });
  await q(`INSERT INTO users (user_email, user_password, user_first_name, user_last_name, user_role) VALUES ('editor@srca.test', $1, 'Eddie', 'Reviewer', 'editor')`,
    [bcrypt.hashSync('Map-feed-pw-1', 4)]);
  editor = browser(app.base); await editor.login('editor@srca.test', 'Map-feed-pw-1');
  csrf = (await phone('GET', '/api/field/lookups')).json.csrf;
});
after(async () => { if (app) await app.close(); });

test('a project typed into the admin, with a saved position but no approved work, makes no pin', { skip }, async () => {
  const { rows: [loc] } = await q(`INSERT INTO locations (location_town, location_province, location_latitude, location_longitude) VALUES ('Tetere', 'Guadalcanal', -9.4167, 160.2333) RETURNING location_id`);
  const { rows: [p] } = await q(`INSERT INTO projects (pillar_code, location_id, project_name, project_status) VALUES ('education', $1, 'Typed In Only School', 'active') RETURNING project_id`, [loc.location_id]);
  // Work recorded there but still waiting, and work that was rejected: neither counts.
  const waiting = await record(`project:${p.project_id}`, { lat: -9.41, lng: 160.23, accuracy: 10 }, { pillar: 'education' });
  const refused = await record(`project:${p.project_id}`, { lat: -9.41, lng: 160.23, accuracy: 10 }, { pillar: 'education' });
  assert.equal((await decide(refused, 'reject')).status, 302);
  assert.equal((await q('SELECT field_entry_review_status AS s FROM field_entries WHERE field_entry_id = $1', [waiting])).rows[0].s, 'pending');

  const { map, text } = await getMap();
  assert.equal(map.sites.length, 0, 'no approved entry anywhere, so no pin');
  assert.doesNotMatch(text, /Typed In Only School/);
  const page = (await browser(app.base).get('/where-we-work')).text;
  assert.ok(page.includes('data-no-places'), 'the page says there are no places yet');
  assert.doesNotMatch(page, /Typed In Only School/);
});

test('a place added from the phone appears once a reviewer approves its work, at a rounded position, with nothing private', { skip }, async () => {
  const added = await phone('POST', '/api/field/projects', { name: 'Malu\'u Water Tank', pillar: 'basic_human_needs', town: 'Malu\'u', province: 'Malaita' });
  assert.equal(added.status, 201);
  const target = `${added.json.kind}:${added.json.id}`;
  // Two good readings near the village, one far-off reading with a poor fix (must be ignored), and one pending far-off reading.
  const a = await record(target, { lat: -8.35512, lng: 160.63934, accuracy: 12 });
  const b = await record(target, { lat: -8.35788, lng: 160.64466, accuracy: 30 });
  const poor = await record(target, { lat: -9.90001, lng: 161.90001, accuracy: 4000 });
  await record(target, { lat: -10.50001, lng: 162.50001, accuracy: 5 });              // stays pending

  assert.equal((await getMap()).map.sites.length, 0, 'nothing shows while it all waits for review');

  for (const id of [a, b, poor]) assert.equal((await decide(id, 'approve')).status, 302);
  const { map, text } = await getMap();
  assert.equal(map.sites.length, 1);
  const [site] = map.sites;
  assert.equal(site.name, 'Malu\'u');
  assert.equal(site.entryCount, 3, 'the three approved entries; the pending one does not count');
  assert.deepEqual(site.metrics.map((m) => [m.type, m.value]), [['people_served', 15]]);
  assert.deepEqual([site.lat, site.lng], [-8.36, 160.64], 'the rounded average of the two accurate readings; the poor and pending ones are left out');
  assert.deepEqual(site.projects.map((p) => p.name), ['Malu\'u Water Tank']);

  // Nothing private: no raw reading, no note, no consent names, no reviewer.
  const page = (await browser(app.base).get('/where-we-work')).text;
  for (const out of [text, page]) {
    assert.doesNotMatch(out, /8\.355|8\.357|160\.639|160\.644|9\.9000|10\.500/, 'no single GPS reading');
    assert.doesNotMatch(out, /Mere Tome|Joseph|her house|Eddie|Reviewer|editor@srca/, 'no note, consent name or staff');
  }
  assert.match(page, /href="#site-\d+"/, 'the page lists the place');

  // "As of" is the latest approval, not the moment the page was loaded.
  const { rows: [latest] } = await q(`SELECT max(field_entry_reviewed_at) AS at FROM field_entries WHERE field_entry_review_status = 'approved'`);
  assert.equal(Date.parse(map.asOf), latest.at.getTime());
});

test('a saved town position wins over the phone readings, and reopening every entry takes the pin away again', { skip }, async () => {
  await q(`UPDATE locations SET location_latitude = -8.355, location_longitude = 160.639 WHERE location_town = 'Malu''u'`);
  assert.deepEqual((({ lat, lng }) => [lat, lng])((await getMap()).map.sites[0]), [-8.355, 160.639]);

  const { rows } = await q(`SELECT fe.field_entry_id AS id FROM field_entries fe JOIN projects p USING (project_id)
    WHERE p.project_name = 'Malu''u Water Tank' AND fe.field_entry_review_status = 'approved'`);
  for (const { id } of rows) assert.equal((await decide(id, 'reopen')).status, 302);
  assert.equal((await getMap()).map.sites.length, 0, 'no approved work left, so no pin');
  assert.ok((await browser(app.base).get('/where-we-work')).text.includes('data-no-places'), 'the page is back to "no places yet"');
});
