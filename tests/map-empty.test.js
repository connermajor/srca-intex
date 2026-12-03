// tests/map-empty.test.js: the interactive map must be on the page even before there is a single place to pin (as on a brand-new live site).
// A hidden map made the finished site look unfinished. Needs TEST_DATABASE_URL (this test wipes that database). Skipped otherwise.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startApp, browser, plainText } = require('./helpers');

const skip = process.env.TEST_DATABASE_URL ? false : 'TEST_DATABASE_URL is not set';
let app;
before(async () => { if (!skip) app = await startApp(); });
after(async () => { if (app) await app.close(); });

test('with no places at all, the home page and the Where We Work page still carry the map, and say honestly that there are no places yet', { skip }, async () => {
  assert.equal(JSON.parse((await browser(app.base).get('/api/map')).text).sites.length, 0, 'the database really has no places');
  for (const path of ['/', '/where-we-work']) {
    const html = (await browser(app.base).get(path)).text;
    assert.ok(html.includes('data-map-root'), `${path} has the map layout`);
    assert.ok(html.includes('id="map"'), `${path} has the map element the script draws into`);
    assert.ok(html.includes('data-no-places'), `${path} explains that there are no places yet`);
    assert.match(plainText(html), /no places yet/i);
    assert.match(html, /leaflet\.js/, `${path} loads the map library`);
  }
});

test('once there is a place, the same page lists it and the "no places" note goes away', { skip }, async () => {
  const { rows: [loc] } = await app.pool.query(`INSERT INTO locations (location_town, location_province, location_latitude, location_longitude) VALUES ('Tetere', 'Guadalcanal', -9.4167, 160.2333) RETURNING location_id`);
  await app.pool.query(`INSERT INTO projects (pillar_code, location_id, project_name, project_status) VALUES ('education', $1, 'Map Test School', 'active')`, [loc.location_id]);
  const html = (await browser(app.base).get('/where-we-work')).text;
  assert.ok(html.includes('data-map-root')); assert.ok(!html.includes('data-no-places'), 'the empty note is gone'); assert.match(plainText(html), /Tetere/);
});
