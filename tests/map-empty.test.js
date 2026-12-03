// tests/map-empty.test.js: Where We Work shows the map even before there is a single place to pin. Needs TEST_DATABASE_URL (this test wipes that database). Skipped otherwise.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startApp, browser, plainText } = require('./helpers');

const skip = process.env.TEST_DATABASE_URL ? false : 'TEST_DATABASE_URL is not set';
let app;
before(async () => { if (!skip) app = await startApp(); });
after(async () => { if (app) await app.close(); });

test('with no places at all, the home page leaves out the map and Where We Work carries it, with an honest empty-state message', { skip }, async () => {
  assert.equal(JSON.parse((await browser(app.base).get('/api/map')).text).sites.length, 0, 'the database really has no places');
  const home = (await browser(app.base).get('/')).text;
  assert.ok(!home.includes('data-map-root'), 'the homepage leaves out the map');
  assert.ok(!home.includes('leaflet.js'), 'the homepage does not load the map library');
  const where = (await browser(app.base).get('/where-we-work')).text;
  assert.ok(where.includes('data-map-root'), 'Where We Work has the map layout');
  assert.ok(where.includes('id="map"'), 'Where We Work has the map element the script draws into');
  assert.ok(where.includes('data-no-places'), 'Where We Work identifies the empty map state');
  assert.match(plainText(where), /planned pilots & upcoming rollouts/i);
  assert.match(plainText(where), /pilot plan below outlines the next steps/i);
  assert.match(where, /leaflet\.js/, 'Where We Work loads the map library');
});

test('once a place has approved work, the same page lists it and the "no places" note goes away', { skip }, async () => {
  const { rows: [loc] } = await app.pool.query(`INSERT INTO locations (location_town, location_province, location_latitude, location_longitude) VALUES ('Tetere', 'Guadalcanal', -9.4167, 160.2333) RETURNING location_id`);
  const { rows: [proj] } = await app.pool.query(`INSERT INTO projects (pillar_code, location_id, project_name, project_status) VALUES ('education', $1, 'Map Test School', 'active') RETURNING project_id`, [loc.location_id]);
  // A place is pinned only once it has approved field work (src/lib/map-data.js).
  await app.pool.query(`INSERT INTO field_entries (field_entry_client_id, project_id, field_entry_type, field_entry_date, field_entry_consent_recorded, field_entry_review_status, field_entry_captured_at)
    VALUES (gen_random_uuid(), $1, 'visit', '2026-11-20', false, 'approved', now())`, [proj.project_id]);
  const html = (await browser(app.base).get('/where-we-work')).text;
  assert.ok(html.includes('data-map-root')); assert.ok(!html.includes('data-no-places'), 'the empty note is gone'); assert.match(plainText(html), /Tetere/);
});
