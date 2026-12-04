// tests/field-api.test.js: the server side of the field app, against a real PostgreSQL (docs/field-api.md).
// The headline checks mirror the brief's acceptance test: entries that arrive more than once (a retry after the signal drops) are stored exactly
// once, photos too, nothing is lost, "who recorded it" comes from the sign-in, and everything is checked again on the server.
// Needs TEST_DATABASE_URL (this test wipes that database). Skipped otherwise.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const { startApp, browser } = require('./helpers');
const { memoryStore } = require('../src/lib/photo-store');
const { validateEntry, checkPhoto } = require('../src/lib/field-entry');

const skip = process.env.TEST_DATABASE_URL ? false : 'TEST_DATABASE_URL is not set';
const NOW = new Date('2026-12-02T12:00:00Z');
const goodEntry = (extra = {}) => ({
  client_id: crypto.randomUUID(), target: 'project:1', pillar: 'education', entry_type: 'people_served', entry_date: '2026-12-02',
  location: { lat: -9.43, lng: 159.95, accuracy: 12 }, location_missing: false, metrics: { people_served: 4 }, note: 'Visited the school.',
  consent: { recorded: false, names: '', includes_child: false, guardian_consent: false }, photo_count: 0, recorded_at: '2026-12-02T03:12:00.000Z', ...extra,
});
const JPEG = (size = 2000) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), crypto.randomBytes(size)]);

// ------------------------------------------------------------------------------------------------------------------ the rules on their own
test('validateEntry: the pillar is optional (the project decides it), but one that is sent must be real', () => {
  const { pillar, ...noPillar } = goodEntry();
  assert.equal(pillar, 'education');
  assert.equal(validateEntry(noPillar, NOW).ok, true, 'the current app sends no pillar');
  assert.equal(validateEntry(goodEntry({ pillar: '' }), NOW).ok, true);
  assert.equal(validateEntry(goodEntry({ pillar: 'basic_human_needs' }), NOW).ok, true, 'an entry queued offline by the older app still syncs');
  assert.equal(validateEntry(goodEntry({ pillar: 'fun' }), NOW).ok, false);
});

test('validateEntry: a good entry passes, and the values are cleaned', () => {
  const r = validateEntry(goodEntry({ client_id: 'ABCDEF12-3456-7890-ABCD-EF1234567890', note: '  hello  ' }), NOW);
  assert.equal(r.ok, true);
  assert.equal(r.value.clientId, 'abcdef12-3456-7890-abcd-ef1234567890'); assert.equal(r.value.projectId, 1); assert.equal(r.value.note, 'hello');
});

test('validateEntry: everything wrong is refused with a sentence a person can read', () => {
  const cases = [
    ['not an object', 'x', /JSON object/], ['no id', goodEntry({ client_id: 'nope' }), /client_id/], ['bad target', goodEntry({ target: 'project:1; DROP TABLE users' }), /project or business/],
    ['bad pillar', goodEntry({ pillar: 'fun' }), /pillar/], ['bad type', goodEntry({ entry_type: 'party' }), /entry type/], ['impossible date', goodEntry({ entry_date: '2026-02-31' }), /date/],
    ['future date', goodEntry({ entry_date: '2027-06-01' }), /future/], ['ancient date', goodEntry({ entry_date: '1999-01-01' }), /long ago/],
    ['bad recorded_at', goodEntry({ recorded_at: 'yesterday' }), /recorded_at/], ['latitude 200', goodEntry({ location: { lat: 200, lng: 0 } }), /latitude/],
    ['negative number', goodEntry({ metrics: { people_served: -1 } }), /Enter a number/], ['missing number', goodEntry({ metrics: {} }), /Enter a number/],
    ['text for a number', goodEntry({ metrics: { people_served: '4' } }), /Enter a number/], ['absurd number', goodEntry({ metrics: { people_served: 5e9 } }), /larger than we accept/],
    ['unknown number', goodEntry({ metrics: { people_served: 1, salary: 5 } }), /"salary"/], ['visit with a number', goodEntry({ entry_type: 'visit', metrics: { people_served: 1 } }), /not a number/],
    ['photos without consent', goodEntry({ photo_count: 1 }), /need consent/], ['story without consent', goodEntry({ entry_type: 'story', metrics: {} }), /need consent/],
    ['consent without names', goodEntry({ photo_count: 1, consent: { recorded: true, names: ' ' } }), /names/],
    ['a child without a guardian', goodEntry({ photo_count: 1, consent: { recorded: true, names: 'Mary', includes_child: true, guardian_consent: false } }), /guardian/],
    ['21 photos', goodEntry({ photo_count: 21, consent: { recorded: true, names: 'Mary' } }), /0 to 20/], ['huge note', goodEntry({ note: 'x'.repeat(5001) }), /note/],
  ];
  for (const [name, body, message] of cases) {
    const r = validateEntry(body, NOW);
    assert.equal(r.ok, false, `${name} should be refused`); assert.match(r.error, message, name);
  }
});

test('validateEntry: a story with consent and a child with a guardian are accepted; the GPS may be missing', () => {
  assert.equal(validateEntry(goodEntry({ entry_type: 'story', metrics: {}, consent: { recorded: true, names: 'Mary and John' } }), NOW).ok, true);
  assert.equal(validateEntry(goodEntry({ photo_count: 2, consent: { recorded: true, names: 'Mary', includes_child: true, guardian_consent: true } }), NOW).ok, true);
  const noGps = validateEntry(goodEntry({ location: null, location_missing: true }), NOW);
  assert.equal(noGps.ok, true); assert.equal(noGps.value.locationMissing, true);
});

test('checkPhoto: only a real JPEG under 1 MB gets through (the first bytes are checked, not the claimed type)', () => {
  assert.equal(checkPhoto(JPEG()), null);
  assert.equal(checkPhoto(Buffer.from('<?php echo 1;')).status, 415); assert.equal(checkPhoto(Buffer.from([0x89, 0x50, 0x4e, 0x47])).status, 415);
  assert.equal(checkPhoto(Buffer.alloc(0)).status, 415); assert.equal(checkPhoto({}).status, 415); assert.equal(checkPhoto(JPEG(1_048_600)).status, 413);
});

// ------------------------------------------------------------------------------------------------------------------ through the real app
let app, store, admin, editor, viewer, csrf, schoolId, cafeId;
const asJson = async (who, method, path, { body, token = csrf, raw, contentType } = {}) => {
  const headers = { cookie: [...who.jar].map(([k, v]) => `${k}=${v}`).join('; ') };
  if (token) headers['x-csrf-token'] = token;
  let payload;
  if (raw !== undefined) { headers['content-type'] = contentType || 'image/jpeg'; payload = raw; }
  else if (body !== undefined) { headers['content-type'] = contentType || 'application/json'; payload = typeof body === 'string' ? body : JSON.stringify(body); }
  const res = await fetch(app.base + path, { method, headers, body: payload });
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, json, text };
};
const count = async (sql, params = []) => (await app.pool.query(sql, params)).rows[0].n;

before(async () => {
  if (skip) return;
  store = memoryStore();
  app = await startApp({ photoStore: store });
  for (const [email, role] of [['editor@srca.test', 'editor'], ['viewer@srca.test', 'viewer']]) {
    await app.pool.query(`INSERT INTO users (user_email, user_password, user_first_name, user_last_name, user_role) VALUES ($1, $2, 'Test', $3, $4)`, [email, bcrypt.hashSync('Field-test-pw-1', 4), role, role]);
  }
  schoolId = (await app.pool.query(`INSERT INTO projects (pillar_code, project_name, project_status) VALUES ('education', 'Test School Project', 'active') RETURNING project_id`)).rows[0].project_id;
  cafeId = (await app.pool.query(`INSERT INTO projects (pillar_code, project_name, project_status) VALUES ('job_creation', 'Test Cafe', 'active') RETURNING project_id`)).rows[0].project_id;
  await app.pool.query(`INSERT INTO projects (pillar_code, project_name, project_status) VALUES ('education', 'Finished Project', 'completed')`);
  admin = browser(app.base); await admin.login();
  editor = browser(app.base); await editor.login('editor@srca.test', 'Field-test-pw-1');
  viewer = browser(app.base); await viewer.login('viewer@srca.test', 'Field-test-pw-1');
  csrf = (await asJson(editor, 'GET', '/api/field/lookups', { token: null })).json.csrf;
});
after(async () => { if (app) await app.close(); });

test('the field API is for signed-in staff only, and answers in JSON (never a redirect to a web page)', { skip }, async () => {
  const stranger = browser(app.base);
  for (const [method, path] of [['GET', '/api/field/lookups'], ['POST', '/api/field/entries'], ['PUT', `/api/field/entries/${crypto.randomUUID()}/photos/${crypto.randomUUID()}`]]) {
    const r = await asJson(stranger, method, path, { body: method === 'POST' ? goodEntry() : undefined, raw: method === 'PUT' ? JPEG() : undefined });
    assert.equal(r.status, 401, `${method} ${path}`); assert.match(r.json.error, /Sign in/);
  }
  const forViewer = await asJson(viewer, 'GET', '/api/field/lookups', { token: null });
  assert.equal(forViewer.status, 403); assert.match(forViewer.json.error, /cannot record/);
});

test('lookups: active projects and businesses (finished ones hidden), plus the token', { skip }, async () => {
  const r = await asJson(editor, 'GET', '/api/field/lookups', { token: null });
  assert.equal(r.status, 200); assert.match(r.json.csrf, /^[a-f0-9]{48}$/);
  assert.deepEqual(r.json.projects, [{ id: schoolId, name: 'Test School Project', pillar: 'education' }], 'each project says its pillar, so the phone never asks');
  assert.deepEqual(r.json.businesses, [{ id: cafeId, name: 'Test Cafe' }]);
  assert.match(r.text, /^\{/); assert.doesNotMatch(r.text, /Finished Project/);
});

test('a request that changes data needs the token', { skip }, async () => {
  const entry = goodEntry({ target: `project:${schoolId}` });
  assert.equal((await asJson(editor, 'POST', '/api/field/entries', { body: entry, token: null })).status, 403);
  assert.equal((await asJson(editor, 'POST', '/api/field/entries', { body: entry, token: 'a'.repeat(48) })).status, 403);
  assert.equal(await count('SELECT count(*)::int AS n FROM field_entries WHERE field_entry_client_id = $1', [entry.client_id]), 0);
});

test('a new entry is saved once; sending it again answers "already have it" and creates nothing', { skip }, async () => {
  const entry = goodEntry({ target: `project:${schoolId}`, metrics: { people_served: 7 }, recorded_by: 9999, review_status: 'approved' });
  const first = await asJson(editor, 'POST', '/api/field/entries', { body: entry });
  assert.equal(first.status, 201); assert.ok(first.json.server_id > 0);
  const again = await asJson(editor, 'POST', '/api/field/entries', { body: entry });
  assert.equal(again.status, 200); assert.equal(again.json.server_id, first.json.server_id);
  const { rows } = await app.pool.query('SELECT * FROM field_entries WHERE field_entry_client_id = $1', [entry.client_id]);
  assert.equal(rows.length, 1);
  const me = (await app.pool.query(`SELECT user_id FROM users WHERE user_email = 'editor@srca.test'`)).rows[0].user_id;
  assert.equal(rows[0].field_entry_recorded_by, me, 'recorded by the signed-in person, whatever the phone says');
  assert.equal(rows[0].field_entry_review_status, 'pending', 'every new entry waits for review, whatever the phone says');
  assert.equal(rows[0].field_entry_type, 'people_served'); assert.equal(Number(rows[0].field_entry_latitude), -9.43);
  assert.equal(Number((await app.pool.query('SELECT metric_value FROM field_entry_metrics WHERE field_entry_id = $1 AND metric_type = $2', [rows[0].field_entry_id, 'people_served'])).rows[0].metric_value), 7);
  assert.match((await app.pool.query(`SELECT detail FROM audit_log WHERE action = 'field_entry_create' ORDER BY audit_id DESC LIMIT 1`)).rows[0].detail, /entry \d+/);
});

test('ACCEPTANCE: 10 entries, each sent twice at the same moment, with 2 photos each sent twice: exactly 10 entries and 20 photos', { skip }, async () => {
  const before = { e: await count('SELECT count(*)::int AS n FROM field_entries'), p: await count('SELECT count(*)::int AS n FROM field_entry_photos') };
  const entries = Array.from({ length: 10 }, (_, i) => goodEntry({ target: i % 2 ? `business:${cafeId}` : `project:${schoolId}`, entry_type: 'visit', metrics: {}, photo_count: 2, consent: { recorded: true, names: 'Mary and John' } }));
  const results = await Promise.all(entries.flatMap((entry) => [asJson(editor, 'POST', '/api/field/entries', { body: entry }), asJson(editor, 'POST', '/api/field/entries', { body: entry })]));
  assert.ok(results.every((r) => r.status === 200 || r.status === 201), 'every send is answered ok');
  assert.equal(results.filter((r) => r.status === 201).length, 10, 'exactly one of each pair was the creation');
  assert.equal(await count('SELECT count(*)::int AS n FROM field_entries') - before.e, 10, 'no entry lost, none doubled');

  const uploads = entries.flatMap((entry) => [crypto.randomUUID(), crypto.randomUUID()].flatMap((photoId) => {
    const bytes = JPEG(); return [asJson(editor, 'PUT', `/api/field/entries/${entry.client_id}/photos/${photoId}`, { raw: bytes }), asJson(editor, 'PUT', `/api/field/entries/${entry.client_id}/photos/${photoId}`, { raw: bytes })];
  }));
  const done = await Promise.all(uploads);
  assert.ok(done.every((r) => r.status === 200 || r.status === 201), JSON.stringify(done.filter((r) => ![200, 201].includes(r.status))));
  assert.equal(await count('SELECT count(*)::int AS n FROM field_entry_photos') - before.p, 20, 'no photo lost, none doubled');
  assert.equal(store.files.size, 20, 'and no stray copy was left in storage by the duplicate uploads');
});

test('invalid entries are refused with 422 and nothing is saved (including a project that does not exist)', { skip }, async () => {
  const startCount = await count('SELECT count(*)::int AS n FROM field_entries');
  for (const body of [goodEntry({ target: `project:${schoolId}`, pillar: 'fun' }), goodEntry({ target: `project:${schoolId}`, metrics: { people_served: -3 } }),
    goodEntry({ target: `project:${schoolId}`, photo_count: 1 }), goodEntry({ target: 'project:999999' })]) {
    const r = await asJson(editor, 'POST', '/api/field/entries', { body });
    assert.equal(r.status, 422, JSON.stringify(r.json)); assert.ok(r.json.error.length > 5);
  }
  assert.equal(await count('SELECT count(*)::int AS n FROM field_entries'), startCount);
});

test('hostile text is stored as plain text, not run', { skip }, async () => {
  const note = `'); DROP TABLE field_entries; -- <script>alert(1)</script>`;
  const entry = goodEntry({ target: `project:${schoolId}`, note });
  assert.equal((await asJson(editor, 'POST', '/api/field/entries', { body: entry })).status, 201);
  assert.equal((await app.pool.query('SELECT field_entry_notes AS n FROM field_entries WHERE field_entry_client_id = $1', [entry.client_id])).rows[0].n, note);
});

test('broken or oversized JSON gets a JSON error, not a web page', { skip }, async () => {
  const broken = await asJson(editor, 'POST', '/api/field/entries', { body: '{"client_id": ' });
  assert.equal(broken.status, 400); assert.match(broken.json.error, /not valid JSON/);
  const huge = await asJson(editor, 'POST', '/api/field/entries', { body: JSON.stringify(goodEntry({ note: 'x'.repeat(200_000) })) });
  assert.equal(huge.status, 413); assert.ok(huge.json.error);
});

test('photos: only real JPEGs, only for an entry that exists with consent, only the owner (or an admin), and the stored name is random', { skip }, async () => {
  const entry = goodEntry({ target: `project:${schoolId}`, entry_type: 'visit', metrics: {}, photo_count: 1, consent: { recorded: true, names: 'Mary' } });
  const noConsent = goodEntry({ target: `project:${schoolId}`, entry_type: 'visit', metrics: {} });
  await asJson(editor, 'POST', '/api/field/entries', { body: entry }); await asJson(editor, 'POST', '/api/field/entries', { body: noConsent });
  const url = (e, p = crypto.randomUUID()) => `/api/field/entries/${e.client_id}/photos/${p}`;

  assert.equal((await asJson(editor, 'PUT', url({ client_id: crypto.randomUUID() }), { raw: JPEG() })).status, 404, 'an entry the server has not seen yet');
  assert.equal((await asJson(editor, 'PUT', '/api/field/entries/not-a-uuid/photos/also-not', { raw: JPEG() })).status, 400);
  assert.equal((await asJson(editor, 'PUT', url(entry), { raw: Buffer.from('<?php system($_GET[1]); ?>') })).status, 415, 'not a JPEG');
  assert.equal((await asJson(editor, 'PUT', url(entry), { raw: JPEG(), contentType: 'text/html' })).status, 415, 'wrong content type');
  assert.equal((await asJson(editor, 'PUT', url(entry), { raw: JPEG(1_100_000) })).status, 413, 'over 1 MB');
  assert.equal((await asJson(editor, 'PUT', url(noConsent), { raw: JPEG() })).status, 422, 'no recorded consent');
  assert.equal((await asJson(viewer, 'PUT', url(entry), { raw: JPEG() })).status, 403);

  const otherEditor = (await app.pool.query(`INSERT INTO users (user_email, user_password, user_first_name, user_last_name, user_role) VALUES ('editor2@srca.test', $1, 'T', 'Two', 'editor') RETURNING user_id`, [bcrypt.hashSync('Field-test-pw-1', 4)])).rows[0];
  const other = browser(app.base); await other.login('editor2@srca.test', 'Field-test-pw-1');
  const otherToken = (await asJson(other, 'GET', '/api/field/lookups', { token: null })).json.csrf;
  assert.equal((await asJson(other, 'PUT', url(entry), { raw: JPEG(), token: otherToken })).status, 403, 'not their entry');
  assert.equal(otherEditor.user_id > 0, true);

  const ok = await asJson(editor, 'PUT', url(entry), { raw: JPEG() }); assert.equal(ok.status, 201);
  const adminToken = (await asJson(admin, 'GET', '/api/field/lookups', { token: null })).json.csrf;
  assert.equal((await asJson(admin, 'PUT', url(entry), { raw: JPEG(), token: adminToken })).status, 201, 'an admin may add a photo to anyone\'s entry');
  const { rows } = await app.pool.query('SELECT photo_s3_key, photo_bytes FROM field_entry_photos WHERE field_entry_id = (SELECT field_entry_id FROM field_entries WHERE field_entry_client_id = $1)', [entry.client_id]);
  assert.equal(rows.length, 2);
  for (const row of rows) { assert.match(row.photo_s3_key, /^photos\/[0-9a-f-]{36}\.jpg$/); assert.ok(store.files.has(row.photo_s3_key)); assert.ok(row.photo_bytes > 1000); }
});

test('losing the role stops access at once, even in a session that is still open', { skip }, async () => {
  const email = 'soon-demoted@srca.test';
  await app.pool.query(`INSERT INTO users (user_email, user_password, user_first_name, user_last_name, user_role) VALUES ($1, $2, 'S', 'D', 'editor')`, [email, bcrypt.hashSync('Field-test-pw-1', 4)]);
  const b = browser(app.base); await b.login(email, 'Field-test-pw-1');
  const token = (await asJson(b, 'GET', '/api/field/lookups', { token: null })).json.csrf;
  assert.equal((await asJson(b, 'POST', '/api/field/entries', { body: goodEntry({ target: `project:${schoolId}` }), token })).status, 201);
  await app.pool.query(`UPDATE users SET user_role = 'viewer' WHERE user_email = $1`, [email]);
  assert.equal((await asJson(b, 'POST', '/api/field/entries', { body: goodEntry({ target: `project:${schoolId}` }), token })).status, 403);
  await app.pool.query('DELETE FROM users WHERE user_email = $1', [email]);
  assert.equal((await asJson(b, 'GET', '/api/field/lookups', { token: null })).status, 401);
});

// ------------------------------------------------------------------------------------------------------------------ adding a project from the phone
const { validateNewProject } = require('../src/lib/field-entry');

test('validateNewProject: a name and pillar are enough; place is optional but town and province go together; nothing else is accepted', () => {
  assert.equal(validateNewProject({ name: '  Gizo   Shave Ice ', pillar: 'job_creation' }).ok, true);
  assert.deepEqual(validateNewProject({ name: 'Gizo Shave Ice', pillar: 'job_creation', town: 'Gizo', province: 'Western' }).value.place, { town: 'Gizo', province: 'Western' });
  assert.equal(validateNewProject({ name: 'Gizo Shave Ice', pillar: 'job_creation' }).value.place, null);
  for (const [body, pattern] of [['x', /JSON object/], [{ name: 'A', pillar: 'education' }, /at least 2/], [{ name: 'x'.repeat(161), pillar: 'education' }, /160/], [{ name: 'Wells', pillar: 'fun' }, /pillar/],
    [{ name: 'Wells', pillar: 'education', town: 'Gizo' }, /both/], [{ name: 'Wells', pillar: 'education', province: 'Western' }, /both/], [{ name: 'Wells', pillar: 'education', town: 'x'.repeat(81), province: 'W' }, /80/]]) {
    const r = validateNewProject(body); assert.equal(r.ok, false); assert.match(r.error, pattern);
  }
  const r = validateNewProject({ name: 'Wells', pillar: 'education', status: 'active', latitude: -9, project_id: 1 });
  assert.deepEqual(Object.keys(r.value).sort(), ['name', 'pillar', 'place'], 'a status or map position sent by the phone is ignored');
});

test('a project added from the phone: created as PLANNED with no map position, listed for everyone, audited; asking again gives the same one', { skip }, async () => {
  const body = { name: 'Gizo Shave Ice', pillar: 'job_creation', town: 'Gizo', province: 'Western', status: 'active', latitude: -8.1, longitude: 156.8 };
  const first = await asJson(editor, 'POST', '/api/field/projects', { body });
  assert.equal(first.status, 201); assert.equal(first.json.created, true); assert.equal(first.json.kind, 'business'); assert.equal(first.json.name, 'Gizo Shave Ice');
  const row = (await app.pool.query(`SELECT p.project_status, p.pillar_code, l.location_town, l.location_province, l.location_latitude FROM projects p JOIN locations l USING (location_id) WHERE p.project_id = $1`, [first.json.id])).rows[0];
  assert.deepEqual(row, { project_status: 'planned', pillar_code: 'job_creation', location_town: 'Gizo', location_province: 'Western', location_latitude: null }, 'planned, and the position the phone sent was ignored');
  assert.match((await app.pool.query(`SELECT detail FROM audit_log WHERE action = 'project_added_from_field' ORDER BY audit_id DESC LIMIT 1`)).rows[0].detail, /Gizo Shave Ice \(id \d+, job_creation, planned\)/);

  const again = await asJson(editor, 'POST', '/api/field/projects', { body });
  assert.equal(again.status, 200); assert.equal(again.json.id, first.json.id); assert.equal(again.json.created, false);
  const shouting = await asJson(editor, 'POST', '/api/field/projects', { body: { ...body, name: 'GIZO SHAVE ICE' } });
  assert.equal(shouting.json.id, first.json.id, 'capital letters do not make a second one');
  assert.equal((await count(`SELECT count(*)::int AS n FROM projects WHERE lower(project_name) = 'gizo shave ice'`)), 1);

  const lookup = (await asJson(editor, 'GET', '/api/field/lookups', { token: null })).json;
  assert.ok(lookup.businesses.some((b) => b.id === first.json.id && b.name === 'Gizo Shave Ice'), 'it is in the list every phone gets (a Job Creation one is a business)');
});

test('two phones adding the same project at the same moment make exactly one', { skip }, async () => {
  const body = { name: 'Race Test School', pillar: 'education', town: 'Auki', province: 'Malaita' };
  const results = await Promise.all(Array.from({ length: 6 }, () => asJson(editor, 'POST', '/api/field/projects', { body })));
  assert.ok(results.every((r) => r.status === 200 || r.status === 201), JSON.stringify(results.map((r) => r.status)));
  assert.equal(new Set(results.map((r) => r.json.id)).size, 1); assert.equal(results.filter((r) => r.status === 201).length, 1);
  assert.equal(await count(`SELECT count(*)::int AS n FROM projects WHERE project_name = 'Race Test School'`), 1);
  assert.equal(await count(`SELECT count(*)::int AS n FROM locations WHERE location_town = 'Auki'`), 1, 'and one place');
});

test('adding a project: mistakes are refused, viewers and signed-out people cannot, and the token is required; a place with a saved position keeps it', { skip }, async () => {
  const startCount = await count('SELECT count(*)::int AS n FROM projects');
  assert.equal((await asJson(editor, 'POST', '/api/field/projects', { body: { name: 'x', pillar: 'education' } })).status, 422);
  assert.equal((await asJson(editor, 'POST', '/api/field/projects', { body: { name: 'Fine Name', pillar: 'nope' } })).status, 422);
  assert.equal((await asJson(editor, 'POST', '/api/field/projects', { body: { name: 'Fine Name', pillar: 'education' }, token: null })).status, 403);
  assert.equal((await asJson(viewer, 'POST', '/api/field/projects', { body: { name: 'Viewer Project', pillar: 'education' } })).status, 403);
  assert.equal((await asJson(browser(app.base), 'POST', '/api/field/projects', { body: { name: 'Stranger Project', pillar: 'education' } })).status, 401);
  assert.equal(await count('SELECT count(*)::int AS n FROM projects'), startCount, 'nothing was created');
  await app.pool.query(`INSERT INTO locations (location_town, location_province, location_latitude, location_longitude) VALUES ('Munda', 'Western', -8.3167, 157.2667)`);
  const r = await asJson(editor, 'POST', '/api/field/projects', { body: { name: 'Munda Wells', pillar: 'basic_human_needs', town: 'Munda', province: 'Western' } });
  assert.equal(r.status, 201);
  assert.equal(Number((await app.pool.query(`SELECT location_latitude AS v FROM locations WHERE location_town = 'Munda'`)).rows[0].v), -8.3167, 'a position staff already saved is untouched');
  assert.equal(await count(`SELECT count(*)::int AS n FROM locations WHERE location_town = 'Munda'`), 1);
});

test('an entry can be recorded against a project that was just added from the phone', { skip }, async () => {
  const made = (await asJson(editor, 'POST', '/api/field/projects', { body: { name: 'Fresh Clinic', pillar: 'basic_human_needs' } })).json;
  const entry = goodEntry({ target: `project:${made.id}`, pillar: 'basic_human_needs' });
  assert.equal((await asJson(editor, 'POST', '/api/field/entries', { body: entry })).status, 201);
  assert.equal((await app.pool.query('SELECT project_id FROM field_entries WHERE field_entry_client_id = $1', [entry.client_id])).rows[0].project_id, made.id);
});
