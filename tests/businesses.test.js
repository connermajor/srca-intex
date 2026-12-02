// tests/businesses.test.js: the data behind the public "Our Businesses" page (src/lib/businesses.js), against a real PostgreSQL.
// The rules under test: only businesses (job_creation projects) that are active, paused or completed; every figure from APPROVED entries only, the latest one, with
// its own date; a photo only when it is approved with recorded consent; and no names, notes or GPS readings in what the page receives.
// Needs TEST_DATABASE_URL (this test wipes that database). Skipped otherwise.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { startApp } = require('./helpers');
const { getBusinesses, getBusiness, slugify } = require('../src/lib/businesses');

const skip = process.env.TEST_DATABASE_URL ? false : 'TEST_DATABASE_URL is not set';
let app, cafe, farm, planned, school, seq = 0;
const q = (sql, params) => app.pool.query(sql, params);

async function entry(project, { status = 'approved', date = '2026-12-02', metrics = {}, consent = true, child = false, guardian = false, photo = false, notes = null } = {}) {
  const { rows: [e] } = await q(`INSERT INTO field_entries (field_entry_client_id, project_id, field_entry_type, field_entry_date, field_entry_review_status, field_entry_consent_recorded,
      field_entry_consent_names, field_entry_includes_child, field_entry_guardian_consent, field_entry_notes, field_entry_latitude, field_entry_longitude, field_entry_captured_at, field_entry_synced_at)
    VALUES (gen_random_uuid(), $1, 'business_metrics', $2, $3, $4, $5, $6, $7, $8, -9.1234, 159.5678, now(), now() + ($9 * interval '1 second')) RETURNING field_entry_id`,
  [project, date, status, consent, consent ? 'Secret Person Name' : null, child, guardian, notes, (seq += 1)]);
  for (const [k, v] of Object.entries(metrics)) await q('INSERT INTO field_entry_metrics (field_entry_id, metric_type, metric_value) VALUES ($1, $2, $3)', [e.field_entry_id, k, v]);
  if (photo) await q(`INSERT INTO field_entry_photos (field_entry_id, client_photo_id, photo_s3_key, photo_bytes) VALUES ($1, gen_random_uuid(), $2, 1000)`, [e.field_entry_id, `photos/${crypto.randomUUID()}.jpg`]);
  return e.field_entry_id;
}

before(async () => {
  if (skip) return;
  app = await startApp();
  const place = (await q(`INSERT INTO locations (location_town, location_province) VALUES ('Honiara', 'Guadalcanal') RETURNING location_id`)).rows[0].location_id;
  const make = async (name, pillar, status, loc = null, start = null) => (await q(`INSERT INTO projects (pillar_code, location_id, project_name, project_status, project_start_date) VALUES ($1, $2, $3, $4, $5) RETURNING project_id`, [pillar, loc, name, status, start])).rows[0].project_id;
  cafe = await make('Honiara Café & Bakery', 'job_creation', 'active', place, '2026-03-01');
  farm = await make('Guadalcanal Farm', 'job_creation', 'completed');
  planned = await make('Brand New Idea', 'job_creation', 'planned');
  school = await make('A School Project', 'education', 'active');
});
after(async () => { if (app) await app.close(); });

test('only SR&C businesses that are active, paused or completed are listed (planned ones and other pillars stay off)', { skip }, async () => {
  const names = (await getBusinesses(app.pool)).map((b) => b.name);
  assert.deepEqual(names, ['Guadalcanal Farm', 'Honiara Café & Bakery']);
  assert.equal(await getBusiness(app.pool, planned), null, 'a planned business is not public yet, even by its id');
  assert.equal(await getBusiness(app.pool, school), null, 'and an education project is not a business');
  assert.equal(await getBusiness(app.pool, 999999), null);
});

test('a business with no approved entries still has a profile, with empty figures and honest zeros', { skip }, async () => {
  const b = await getBusiness(app.pool, cafe);
  assert.equal(b.name, 'Honiara Café & Bakery'); assert.equal(b.statusLabel, 'Active'); assert.deepEqual(b.place, { town: 'Honiara', province: 'Guadalcanal' });
  assert.equal(b.startDate, '2026-03-01'); assert.match(b.startLabel, /March 1, 2026/);
  assert.deepEqual([b.employees, b.hours, b.monthlyRevenueSbd, b.photo, b.lastEntryLabel], [null, null, null, null, null]); assert.equal(b.approvedEntries, 0);
  assert.equal((await getBusiness(app.pool, farm)).place, null, 'no place yet is fine');
  assert.match(b.slug, /^\d+-honiara-cafe-and-bakery$/, 'a readable, safe address part');
});

test('figures come from the LATEST APPROVED report of each, each with its own date; pending and rejected reports never count', { skip }, async () => {
  await entry(cafe, { date: '2026-10-01', metrics: { employees: 4, monthly_revenue: 9000 } });
  await entry(cafe, { date: '2026-11-01', metrics: { employees: 6, hours: 480 } });
  await entry(cafe, { date: '2026-12-01', status: 'pending', metrics: { employees: 60, monthly_revenue: 90000 } });
  await entry(cafe, { date: '2026-12-02', status: 'rejected', metrics: { employees: 600 } });
  const b = await getBusiness(app.pool, cafe);
  assert.equal(b.employees.value, 6); assert.equal(b.employees.asOf, '2026-11-01'); assert.match(b.employees.asOfLabel, /November 1, 2026/);
  assert.equal(b.hours.value, 480);
  assert.equal(b.monthlyRevenueSbd.value, 9000, 'revenue was last reported in October, so that is its date, not November\'s');
  assert.equal(b.monthlyRevenueSbd.asOf, '2026-10-01'); assert.equal(b.approvedEntries, 2); assert.match(b.lastEntryLabel, /November 1, 2026/);
});

test('approving an entry changes the profile, and sending it back changes it again', { skip }, async () => {
  const id = await entry(farm, { status: 'pending', date: '2026-12-02', metrics: { employees: 12 } });
  assert.equal((await getBusiness(app.pool, farm)).employees, null);
  await q(`UPDATE field_entries SET field_entry_review_status = 'approved' WHERE field_entry_id = $1`, [id]);
  assert.equal((await getBusiness(app.pool, farm)).employees.value, 12);
  await q(`UPDATE field_entries SET field_entry_review_status = 'pending' WHERE field_entry_id = $1`, [id]);
  assert.equal((await getBusiness(app.pool, farm)).employees, null);
});

test('a photo is offered only for an approved entry with recorded consent (and a guardian when a child is in it)', { skip }, async () => {
  const shop = (await q(`INSERT INTO projects (pillar_code, project_name, project_status) VALUES ('job_creation', 'Photo Shop', 'active') RETURNING project_id`)).rows[0].project_id;
  await entry(shop, { photo: true, consent: false });                                 // approved but no consent
  await entry(shop, { photo: true, status: 'pending' });                              // consent but not approved
  await entry(shop, { photo: true, child: true, guardian: false, consent: true, date: '2026-12-02' }).catch(() => null);   // the database refuses a child without a guardian
  assert.equal((await getBusiness(app.pool, shop)).photo, null, 'none of those may be shown');
  await entry(shop, { photo: true, date: '2026-12-01' });
  const photo = (await getBusiness(app.pool, shop)).photo;
  assert.match(photo.url, /^\/where-we-work\/photos\/\d+$/, 'the same checked-on-every-request photo address the map uses'); assert.match(photo.alt, /Photo Shop/);
});

test('nothing private reaches the page: no consent names, notes or GPS readings', { skip }, async () => {
  const shop = (await q(`SELECT project_id FROM projects WHERE project_name = 'Photo Shop'`)).rows[0].project_id;
  await entry(shop, { notes: 'Guardian paid half, Mere Tome', photo: true });
  const json = JSON.stringify(await getBusinesses(app.pool));
  for (const secret of ['Secret Person Name', 'Mere Tome', 'Guardian paid', '-9.1234', '159.5678']) assert.ok(!json.includes(secret), `leaked: ${secret}`);
});

test('slugify makes a safe, readable address part', () => {
  assert.equal(slugify('Honiara Café & Bakery'), 'honiara-cafe-and-bakery'); assert.equal(slugify('  <script>alert(1)</script> '), 'script-alert-1-script'); assert.equal(slugify('日本'), '');
});
