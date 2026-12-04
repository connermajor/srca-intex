// =====================================================================================================
// tests/map.test.js: the public "Our Work" map (/our-work, GET /api/map, and its photo route).
// The privacy rules under test: only APPROVED entries count, only photos whose entry has CONSENT are shown, and no
// personal information (consent names, notes, staff) ever reaches the public page or the JSON.
// Needs TEST_DATABASE_URL (a throwaway database; it is wiped).
// =====================================================================================================
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startApp, browser, plainText } = require('./helpers');

if (!process.env.TEST_DATABASE_URL) {
  console.log('Skipping map tests: set TEST_DATABASE_URL to a throwaway PostgreSQL database to run them.');
  process.exit(0);
}

// A fake photo store: every key returns a tiny JPEG, except keys containing "notjpeg", which return HTML bytes.
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const photoStore = { async get(key) { return key.includes('notjpeg') ? Buffer.from('<html>not a photo</html>') : JPEG; } };

let ctx;
const ids = {};
before(async () => {
  ctx = await startApp({ photoStore });
  const q = (sql, params) => ctx.pool.query(sql, params);
  const { rows: [loc] } = await q(`INSERT INTO locations (location_town, location_province, location_latitude, location_longitude)
    VALUES ('Tetere', 'Guadalcanal', -9.4167, 160.2333) RETURNING location_id`);
  // A place with no coordinates must never appear on the map.
  const { rows: [noCoords] } = await q(`INSERT INTO locations (location_town, location_province) VALUES ('Nowhere', 'Isabel') RETURNING location_id`);
  const { rows: [proj] } = await q(`INSERT INTO projects (pillar_code, location_id, project_name, project_status)
    VALUES ('education', $1, 'Tetere School Fees', 'active') RETURNING project_id`, [loc.location_id]);
  await q(`INSERT INTO projects (pillar_code, location_id, project_name, project_status) VALUES ('job_creation', $1, 'Hidden Project', 'active')`, [noCoords.location_id]);

  // Four entries at the same place: approved with consent, approved WITHOUT consent, pending, rejected.
  const entry = async (name, status, consent, notes) => {
    const { rows: [e] } = await q(`INSERT INTO field_entries (field_entry_client_id, project_id, field_entry_type, field_entry_date, field_entry_notes,
        field_entry_consent_recorded, field_entry_consent_names, field_entry_review_status, field_entry_captured_at)
      VALUES (gen_random_uuid(), $1, 'visit', '2026-11-20', $2, $3, $4, $5, now()) RETURNING field_entry_id`,
    [proj.project_id, notes, consent, consent ? `Consent Person ${name}` : null, status]);
    await q(`INSERT INTO field_entry_metrics (field_entry_id, metric_type, metric_value) VALUES ($1, 'students_registered', 10)`, [e.field_entry_id]);
    const { rows: [ph] } = await q(`INSERT INTO field_entry_photos (field_entry_id, client_photo_id, photo_s3_key, photo_bytes)
      VALUES ($1, gen_random_uuid(), $2, 1000) RETURNING photo_id`, [e.field_entry_id, `photos/${name}.jpg`]);
    ids[name] = ph.photo_id;
    return e.field_entry_id;
  };
  await entry('approvedConsent', 'approved', true, 'Secret note mentioning Mere Tome');
  await entry('approvedNoConsent', 'approved', false, 'Another private note');
  await entry('pending', 'pending', true, 'Pending note');
  await entry('rejected', 'rejected', true, 'Rejected note');
  // An approved, consented entry whose stored file is not really a JPEG: the photo route must refuse it.
  const bad = await entry('notjpeg', 'approved', true, null);
  ids.notjpegEntry = bad;
});
after(async () => { await ctx.close(); });

test('GET /api/map counts only approved entries and lists only consented photos', async () => {
  const res = await browser(ctx.base).get('/api/map');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /application\/json/);
  const map = JSON.parse(res.text);
  assert.ok(map.asOf && !Number.isNaN(Date.parse(map.asOf)), 'carries an as-of date');

  assert.deepEqual(map.sites.map((s) => s.name), ['Tetere'], 'a place without coordinates is left off');
  const [site] = map.sites;
  assert.equal(site.entryCount, 3, 'approvedConsent + approvedNoConsent + notjpeg; pending and rejected do not count');
  assert.deepEqual(site.metrics.map((m) => [m.type, m.value]), [['students_registered', 30]], 'metrics are summed over approved entries only');
  assert.deepEqual(site.pillars, ['education']);

  // The project card's cover is a photo from an approved entry WITH consent; the photo route (below) serves only those.
  const [card] = map.projects;
  assert.ok([ids.approvedConsent, ids.notjpeg].includes(card.photo.id), 'the cover is a consented photo from an approved entry');
  assert.equal(card.photoCount, 2, 'only the two consented, approved photos count as shared');
  assert.deepEqual(card.photos.map((ph) => ph.id).sort(), [ids.approvedConsent, ids.notjpeg].sort(), 'the photo viewer gets only those two');
  assert.doesNotMatch(res.text, /2026-11-20/, 'the exact day of an entry is never published');

  // No personal information or free text anywhere in the public JSON.
  assert.doesNotMatch(res.text, /Consent Person|Secret note|Mere Tome|private note|approvedConsent\.jpg/, 'no consent names, notes or storage keys');
});

test('the photo route serves consented photos only, and only real JPEG bytes', async () => {
  const b = browser(ctx.base);
  const ok = await fetch(`${ctx.base}/where-we-work/photos/${ids.approvedConsent}`);
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('content-type'), 'image/jpeg');
  assert.deepEqual(Buffer.from(await ok.arrayBuffer()), JPEG);

  for (const name of ['approvedNoConsent', 'pending', 'rejected', 'notjpeg']) {
    assert.equal((await b.get(`/where-we-work/photos/${ids[name]}`)).status, 404, name);
  }
  assert.equal((await b.get('/where-we-work/photos/999999')).status, 404);
  assert.equal((await b.get('/where-we-work/photos/abc')).status, 404);

  // Un-approving an entry hides its photo at once (the route checks on every request).
  await ctx.pool.query(`UPDATE field_entries SET field_entry_review_status = 'pending'
    WHERE field_entry_id = (SELECT field_entry_id FROM field_entry_photos WHERE photo_id = $1)`, [ids.approvedConsent]);
  assert.equal((await b.get(`/where-we-work/photos/${ids.approvedConsent}`)).status, 404);
  await ctx.pool.query(`UPDATE field_entries SET field_entry_review_status = 'approved'
    WHERE field_entry_id = (SELECT field_entry_id FROM field_entry_photos WHERE photo_id = $1)`, [ids.approvedConsent]);
});

test('the Our Work page lists the places without JavaScript and shows no personal information', async () => {
  const res = await browser(ctx.base).get('/our-work');
  assert.equal(res.status, 200);
  assert.equal((res.text.match(/<h1\b/g) || []).length, 1, 'one main heading');
  for (const slug of ['education', 'clean-water-and-shelter', 'jobs']) assert.match(res.text, new RegExp(`href="/our-work/${slug}"`), `links to the ${slug} pillar page`);
  assert.match(res.text, /href="#site-\d+"/, 'the list links to each place');
  assert.match(res.text, /Tetere School Fees/);
  assert.match(plainText(res.text), /as of /i);
  assert.match(res.text, new RegExp(`/where-we-work/photos/(${ids.approvedConsent}|${ids.notjpeg})"`), 'the card shows a consented cover photo');
  assert.doesNotMatch(res.text, new RegExp(`/where-we-work/photos/${ids.approvedNoConsent}"`));
  assert.doesNotMatch(res.text, /Consent Person|Secret note|Mere Tome/);
  const mapSection = res.text.slice(res.text.indexOf('id="places-heading"'), res.text.indexOf('id="businesses-section"'));
  assert.doesNotMatch(mapSection, /Hidden Project/, 'a project without coordinates is not exposed on the map');
  assert.match(res.text, /aria-current="page">Our Work</, 'the main nav marks the page');
  // The CSP lets the map tiles load from OpenStreetMap and nothing else new.
  assert.match(res.headers.get('content-security-policy'), /img-src[^;]*https:\/\/tile\.openstreetmap\.org/);
});
