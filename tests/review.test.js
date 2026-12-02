// tests/review.test.js: the field review queue (/admin/review), against a real PostgreSQL.
// What matters: only editors and admins decide, a decision applies only to the state the person was looking at (two people clicking at once
// cannot both win), every decision is audited, photos are shown only for entries with recorded consent and only as real JPEG bytes, and an
// approval is exactly what makes an entry count on the public map.
// Needs TEST_DATABASE_URL (this test wipes that database). Skipped otherwise.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const { startApp, browser, attr } = require('./helpers');
const { memoryStore } = require('../src/lib/photo-store');

const skip = process.env.TEST_DATABASE_URL ? false : 'TEST_DATABASE_URL is not set';
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), crypto.randomBytes(500)]);
let app, store, admin, editor, viewer, projectId, placeId, seq = 0;
const q = (sql, params) => app.pool.query(sql, params);

/** A pending entry, optionally with consent and photos. Returns its id and photo ids. */
async function makeEntry({ consent = true, note = 'A note', photos = 1, status = 'pending', child = false } = {}) {
  const { rows: [e] } = await q(`INSERT INTO field_entries (field_entry_client_id, project_id, location_id, field_entry_type, field_entry_date, field_entry_notes,
      field_entry_consent_recorded, field_entry_consent_names, field_entry_includes_child, field_entry_guardian_consent, field_entry_review_status, field_entry_captured_at, field_entry_synced_at)
    VALUES (gen_random_uuid(), $1, $2, 'people_served', '2026-12-01', $3, $4, $5, $6, $6, $7, now(), now() + ($8 * interval '1 second')) RETURNING field_entry_id`,
  [projectId, placeId, note, consent, consent ? 'Mary and John' : null, child, status, (seq += 1)]);   // each entry arrives one second after the last: a clear order
  await q(`INSERT INTO field_entry_metrics (field_entry_id, metric_type, metric_value) VALUES ($1, 'people_served', 12)`, [e.field_entry_id]);
  const photoIds = [];
  for (let i = 0; i < photos; i += 1) {
    const key = `photos/${crypto.randomUUID()}.jpg`; await store.put(key, JPEG);
    photoIds.push((await q(`INSERT INTO field_entry_photos (field_entry_id, client_photo_id, photo_s3_key, photo_bytes) VALUES ($1, gen_random_uuid(), $2, $3) RETURNING photo_id`,
      [e.field_entry_id, key, JPEG.length])).rows[0].photo_id);
  }
  return { id: e.field_entry_id, photoIds };
}
const statusOf = async (id) => (await q('SELECT field_entry_review_status AS s, field_entry_reviewed_by AS by, field_entry_reviewed_at AS at FROM field_entries WHERE field_entry_id = $1', [id])).rows[0];
const mapEntryCount = async () => { const j = JSON.parse((await browser(app.base).get('/api/map')).text); return JSON.stringify(j).match(/"entryCount":(\d+)/g)?.map((m) => Number(m.split(':')[1])).reduce((a, b) => a + b, 0) || 0; };
const decide = (who, id, action, extra = {}) => who.submit(`/admin/review/${id}`, `/admin/review/${id}/${action}`, extra);

before(async () => {
  if (skip) return;
  store = memoryStore();
  app = await startApp({ photoStore: store });
  for (const [email, role] of [['editor@srca.test', 'editor'], ['viewer@srca.test', 'viewer']]) {
    await q(`INSERT INTO users (user_email, user_password, user_first_name, user_last_name, user_role) VALUES ($1, $2, 'Test', $3, $4)`, [email, bcrypt.hashSync('Review-test-pw-1', 4), role, role]);
  }
  placeId = (await q(`INSERT INTO locations (location_town, location_province, location_latitude, location_longitude) VALUES ('Tetere', 'Guadalcanal', -9.4167, 160.2333) RETURNING location_id`)).rows[0].location_id;
  projectId = (await q(`INSERT INTO projects (pillar_code, location_id, project_name, project_status) VALUES ('education', $1, 'Tetere School', 'active') RETURNING project_id`, [placeId])).rows[0].project_id;
  admin = browser(app.base); await admin.login();
  editor = browser(app.base); await editor.login('editor@srca.test', 'Review-test-pw-1');
  viewer = browser(app.base); await viewer.login('viewer@srca.test', 'Review-test-pw-1');
});
after(async () => { if (app) await app.close(); });

test('the queue needs a sign-in, shows who is waiting, and lists the oldest pending entry first', { skip }, async () => {
  assert.equal((await browser(app.base).get('/admin/review')).status, 302);
  const first = await makeEntry({ note: 'first' }); const second = await makeEntry({ note: 'second' });
  const page = await editor.get('/admin/review');
  assert.equal(page.status, 200); assert.equal(attr(page.text, 'data-pending'), '2');
  assert.ok(page.text.indexOf(`Entry ${first.id}`) < page.text.indexOf(`Entry ${second.id}`), 'oldest first');
  assert.match(page.text, /Field Review \(2\)/, 'the sidebar says how many are waiting');
  assert.match((await editor.get('/admin/review?status=approved')).text, /No Entries Found/);
  assert.equal((await editor.get('/admin/review?status=nonsense')).status, 200, 'an unknown status falls back safely');
});

test('approve: the entry moves to approved, the reviewer and time are recorded, the audit log says who, and the next waiting entry opens', { skip }, async () => {
  const a = await makeEntry(); const b = await makeEntry();
  const r = await decide(editor, a.id, 'approve');
  assert.equal(r.status, 302);
  const row = await statusOf(a.id);
  assert.equal(row.s, 'approved'); assert.ok(row.by > 0); assert.ok(row.at);
  assert.equal((await q('SELECT user_email FROM users WHERE user_id = $1', [row.by])).rows[0].user_email, 'editor@srca.test');
  const log = (await q(`SELECT actor_email, detail FROM audit_log WHERE action = 'field_entry_approve' ORDER BY audit_id DESC LIMIT 1`)).rows[0];
  assert.equal(log.actor_email, 'editor@srca.test'); assert.match(log.detail, new RegExp(`entry ${a.id}`));
  assert.ok(r.location.endsWith(`/admin/review/${(await q(`SELECT field_entry_id AS id FROM field_entries WHERE field_entry_review_status = 'pending' ORDER BY field_entry_synced_at LIMIT 1`)).rows[0].id}`), 'goes to the next one waiting');
  assert.equal((await statusOf(b.id)).s, 'pending', 'the other entry is untouched');
});

test('reject records the reason in the audit log, and reopen sends it back to pending with no reviewer', { skip }, async () => {
  const e = await makeEntry();
  await decide(admin, e.id, 'reject', { reason: 'Photo is blurry' });
  assert.equal((await statusOf(e.id)).s, 'rejected');
  assert.match((await q(`SELECT detail FROM audit_log WHERE action = 'field_entry_reject' ORDER BY audit_id DESC LIMIT 1`)).rows[0].detail, /Photo is blurry/);
  await decide(admin, e.id, 'reopen', { reason: 'Mistake' });
  const row = await statusOf(e.id); assert.equal(row.s, 'pending'); assert.equal(row.by, null); assert.equal(row.at, null);
});

test('two people deciding at once: exactly one wins, the other is told it was already decided, and nobody overwrites anybody', { skip }, async () => {
  const e = await makeEntry();
  const other = browser(app.base); await other.login('editor@srca.test', 'Review-test-pw-1');
  const [x, y] = await Promise.all([decide(admin, e.id, 'approve'), decide(other, e.id, 'reject')]);
  const final = (await statusOf(e.id)).s; assert.ok(['approved', 'rejected'].includes(final));
  assert.equal((await q(`SELECT count(*)::int AS n FROM audit_log WHERE action IN ('field_entry_approve', 'field_entry_reject') AND detail LIKE $1`, [`entry ${e.id}%`])).rows[0].n, 1, 'only one decision was recorded');
  const loser = [x, y].find((r) => r.status === 302 && r.location === `/admin/review/${e.id}`);
  assert.ok(loser, 'the loser is sent back to the entry, not to the next one');
  assert.match((await (loser === x ? admin : other).get(`/admin/review/${e.id}`)).text, /already decided/);
  const again = await decide(admin, e.id, 'approve');                           // approving something already decided changes nothing
  assert.equal((await statusOf(e.id)).s, final); assert.equal(again.status, 302);
});

test('a viewer can read the queue but cannot decide or see photos; no CSRF token means no decision', { skip }, async () => {
  const e = await makeEntry();
  const page = await viewer.get(`/admin/review/${e.id}`);
  assert.equal(page.status, 200); assert.doesNotMatch(page.text, /\/approve"/); assert.doesNotMatch(page.text, /<img src="\/admin\/review\/photos/); assert.match(page.text, /Editors and admins can view them/);
  assert.equal((await decide(viewer, e.id, 'approve')).status, 403); assert.equal((await statusOf(e.id)).s, 'pending');
  assert.equal((await viewer.get(`/admin/review/photos/${e.photoIds[0]}`)).status, 403);
  assert.equal((await editor.post(`/admin/review/${e.id}/approve`, {})).status, 403, 'no token, no decision'); assert.equal((await statusOf(e.id)).s, 'pending');
});

test('photos: real JPEG bytes for editors, never for an entry without recorded consent or a stored file that is not a JPEG', { skip }, async () => {
  const ok = await makeEntry({ photos: 1 });
  const res = await fetch(`${app.base}/admin/review/photos/${ok.photoIds[0]}`, { headers: { cookie: [...editor.jar].map(([k, v]) => `${k}=${v}`).join('; ') } });
  assert.equal(res.status, 200); assert.equal(res.headers.get('content-type'), 'image/jpeg'); assert.match(res.headers.get('cache-control'), /no-store/);
  assert.deepEqual(Buffer.from(await res.arrayBuffer()), JPEG);
  const noConsent = await makeEntry({ consent: false, photos: 1 });
  assert.equal((await editor.get(`/admin/review/photos/${noConsent.photoIds[0]}`)).status, 404, 'no consent, no photo, for anyone');
  assert.equal((await admin.get(`/admin/review/photos/${noConsent.photoIds[0]}`)).status, 404);
  const fake = await makeEntry({ photos: 0 });
  const key = `photos/${crypto.randomUUID()}.jpg`; await store.put(key, Buffer.from('<html>not a photo</html>'));
  const pid = (await q(`INSERT INTO field_entry_photos (field_entry_id, client_photo_id, photo_s3_key, photo_bytes) VALUES ($1, gen_random_uuid(), $2, 24) RETURNING photo_id`, [fake.id, key])).rows[0].photo_id;
  assert.equal((await editor.get(`/admin/review/photos/${pid}`)).status, 404, 'only ever real JPEG bytes');
  assert.equal((await editor.get('/admin/review/photos/999999')).status, 404); assert.equal((await editor.get('/admin/review/photos/abc')).status, 404);
  assert.equal((await browser(app.base).get(`/admin/review/photos/${ok.photoIds[0]}`)).status, 302, 'signed out: sent to sign in');
});

test('what a person typed is shown as text, never run', { skip }, async () => {
  const e = await makeEntry({ note: '<script>alert(1)</script><img src=x onerror=alert(2)>' });
  const page = await editor.get(`/admin/review/${e.id}`);
  assert.doesNotMatch(page.text, /<script>alert\(1\)/); assert.doesNotMatch(page.text, /<img src=x/); assert.match(page.text, /&lt;script&gt;alert\(1\)/);
});

test('an entry shows its numbers, consent and place; a missing entry is a 404, not a crash', { skip }, async () => {
  const e = await makeEntry({ photos: 2, child: true });
  const page = await editor.get(`/admin/review/${e.id}`);
  for (const text of ['People Served', '12', 'Mary and John', 'A guardian&#39;s consent was recorded', 'Tetere School', 'Photos (2)']) assert.ok(page.text.includes(text), `missing: ${text}`);
  assert.equal((await editor.get('/admin/review/999999')).status, 404); assert.equal((await editor.get('/admin/review/not-a-number')).status, 404);
});

test('APPROVAL IS WHAT PUTS AN ENTRY ON THE PUBLIC MAP: pending and rejected never count, approved does, and reopening takes it off again', { skip }, async () => {
  const start = await mapEntryCount();
  const e = await makeEntry({ photos: 0 });
  assert.equal(await mapEntryCount(), start, 'pending does not count');
  await decide(editor, e.id, 'approve'); assert.equal(await mapEntryCount(), start + 1, 'approved counts');
  await decide(editor, e.id, 'reopen'); assert.equal(await mapEntryCount(), start, 'reopened: off the map again');
  await decide(editor, e.id, 'reject'); assert.equal(await mapEntryCount(), start, 'rejected does not count');
});
