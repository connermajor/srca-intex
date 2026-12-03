// tests/map-cards.test.js: the project cards on the Where We Work map, and the public description behind them.
// What must hold:
//   - a card is a PROJECT with approved work at a place on the map; its numbers are calculated from its approved entries only;
//   - its cover photo is from an approved entry with consent, never from an unapproved entry or one without consent;
//   - single entries are never shown: no notes, no consent names, no exact days;
//   - the description comes from the Projects form, only editors and admins can write it, and contact details are refused.
// checkPublicText runs with no database. The rest needs TEST_DATABASE_URL (this test wipes that database). Skipped otherwise.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const { checkPublicText } = require('../src/lib/public-text');

test('checkPublicText: blank is "none"; too long, email addresses and phone numbers are refused; spaces are tidied', () => {
  const check = (v) => checkPublicText(v, { max: 400, label: 'Public Description' });
  assert.deepEqual(check(undefined), { ok: true, value: null });
  assert.deepEqual(check('   '), { ok: true, value: null });
  assert.deepEqual(check('  Rain tanks   at the\nschool. '), { ok: true, value: 'Rain tanks at the school.' });
  assert.equal(check('x'.repeat(401)).ok, false);
  assert.equal(check('Contact mere@example.com').ok, false);
  assert.equal(check('Ring +677 749 1023 to visit').ok, false);
  assert.equal(check({ evil: true }).ok, false);
  assert.equal(check('Two tanks for 120 people since 2026.').ok, true, 'ordinary numbers are fine');
});

const skip = process.env.TEST_DATABASE_URL ? false : 'TEST_DATABASE_URL is not set';
let app, editor, viewer, q, helpers;
const ids = {};

before(async () => {
  if (skip) return;
  helpers = require('./helpers');
  app = await helpers.startApp();
  q = (sql, params) => app.pool.query(sql, params);
  for (const [email, role] of [['editor@srca.test', 'editor'], ['viewer@srca.test', 'viewer']]) {
    await q(`INSERT INTO users (user_email, user_password, user_first_name, user_last_name, user_role) VALUES ($1, $2, 'Test', $3, $4)`, [email, bcrypt.hashSync('Cards-test-pw-1', 4), role, role]);
  }
  editor = helpers.browser(app.base); await editor.login('editor@srca.test', 'Cards-test-pw-1');
  viewer = helpers.browser(app.base); await viewer.login('viewer@srca.test', 'Cards-test-pw-1');

  const place = async (town, lat, lng) => (await q(`INSERT INTO locations (location_town, location_province, location_latitude, location_longitude) VALUES ($1, 'Malaita', $2, $3) RETURNING location_id`, [town, lat, lng])).rows[0].location_id;
  const project = async (pillar, loc, name) => (await q(`INSERT INTO projects (pillar_code, location_id, project_name, project_status) VALUES ($1, $2, $3, 'active') RETURNING project_id`, [pillar, loc, name])).rows[0].project_id;
  ids.water = await project('basic_human_needs', await place('Auki', -8.77, 160.70), 'Auki Water Tanks');
  ids.stall = await project('job_creation', await place("Malu'u", -8.35, 160.64), "Malu'u Market Stall");
  ids.typedOnly = await project('education', await place('Tetere', -9.41, 160.23), 'Tetere Typed-In School');   // only pending work: no card
  ids.unplaced = await project('education', await place('No Position Village', null, null), 'Unplaced School');
  let n = 0;
  const entry = async (name, proj, { status = 'approved', consent = true, photo = true, day = '2026-11-20', metrics = {} } = {}) => {
    const { rows: [e] } = await q(`INSERT INTO field_entries (field_entry_client_id, project_id, location_id, field_entry_type, field_entry_date, field_entry_notes,
        field_entry_consent_recorded, field_entry_consent_names, field_entry_review_status, field_entry_reviewed_at, field_entry_captured_at)
      VALUES (gen_random_uuid(), $1, (SELECT location_id FROM projects WHERE project_id = $1), 'people_served', $2, 'Private note about Joseph Kele at home', $3, $4, $5::text,
              CASE WHEN $5::text = 'approved' THEN now() END, now()) RETURNING field_entry_id`,
    [proj, day, consent, consent ? 'Joseph Kele' : null, status]);
    for (const [k, v] of Object.entries(metrics)) await q('INSERT INTO field_entry_metrics (field_entry_id, metric_type, metric_value) VALUES ($1, $2, $3)', [e.field_entry_id, k, v]);
    if (photo) {
      ids[`${name}Photo`] = (await q(`INSERT INTO field_entry_photos (field_entry_id, client_photo_id, photo_s3_key, photo_bytes) VALUES ($1, gen_random_uuid(), $2, 1000) RETURNING photo_id`,
        [e.field_entry_id, `photos/${name}-${n += 1}.jpg`])).rows[0].photo_id;
    }
    ids[name] = e.field_entry_id;
  };
  await entry('older', ids.water, { day: '2026-10-05', metrics: { people_served: 30 } });
  await entry('newer', ids.water, { day: '2026-11-28', metrics: { people_served: 12 } });
  await entry('newestNoConsent', ids.water, { day: '2026-11-30', consent: false, metrics: { people_served: 5 } });   // counts, but its photo is not public
  await entry('pending', ids.water, { status: 'pending', day: '2026-12-01', metrics: { people_served: 1000 } });
  await entry('rejected', ids.water, { status: 'rejected', metrics: { people_served: 2000 } });
  await entry('stallOct', ids.stall, { day: '2026-10-15', photo: false, metrics: { monthly_revenue: 3900, employees: 3 } });
  await entry('stallNov', ids.stall, { day: '2026-11-15', photo: false, metrics: { monthly_revenue: 4200, employees: 4 } });
  await entry('unplaced', ids.unplaced);
  await entry('typedPending', ids.typedOnly, { status: 'pending' });
});
after(async () => { if (app) await app.close(); });

const getText = async (path) => (await helpers.browser(app.base).get(path)).text;
const mapJson = async () => { const text = await getText('/api/map'); return { text, map: JSON.parse(text) }; };

test('a card is a project with approved work at a place on the map; numbers come from approved entries only', { skip }, async () => {
  const { map } = await mapJson();
  assert.deepEqual(map.projects.map((p) => p.id).sort(), [ids.water, ids.stall].sort(), 'no card for a project with only pending work, or with no map position');
  const water = map.projects.find((p) => p.id === ids.water);
  assert.equal(water.entryCount, 3, 'older, newer and the approved entry without consent');
  assert.deepEqual(water.metrics.map((m) => [m.type, m.value]), [['people_served', 47]], 'pending (1000) and rejected (2000) never count');
  assert.equal(water.latestMonth, '2026-11');
  // Business figures: the latest month's value, not a sum over months.
  const stall = map.projects.find((p) => p.id === ids.stall);
  assert.deepEqual(stall.metrics.map((m) => [m.type, m.value, m.latest]), [['employees', 4, true], ['monthly_revenue', 4200, true]]);
  assert.equal(stall.photo, null, 'no shared photo: the card has none');
});

test('the cover and the swipe-through photos are the ones the public may see, and nothing private reaches the page or the JSON', { skip }, async () => {
  const { map, text } = await mapJson();
  const water = map.projects.find((p) => p.id === ids.water);
  assert.equal(water.photo.id, ids.newerPhoto, 'newest CONSENTED photo (the newer entry without consent is skipped)');
  assert.equal(water.photoCount, 2);
  assert.deepEqual(water.photos.map((ph) => ph.id), [ids.newerPhoto, ids.olderPhoto], 'the viewer swipes through consented, approved photos only, newest first');
  const page = await getText('/where-we-work');
  for (const out of [text, page]) {
    assert.doesNotMatch(out, /Joseph|Kele|Private note|Tetere Typed-In School|Unplaced School/, 'no notes, consent names, or projects without approved work on the map');
    assert.doesNotMatch(out, /2026-11-28|2026-10-05|2026-11-30/, 'no exact day');
    assert.doesNotMatch(out, new RegExp(`/where-we-work/photos/(${ids.newestNoConsentPhoto}|${ids.pendingPhoto}|${ids.rejectedPhoto})"`), 'no photo without consent or approval');
  }
  assert.equal(helpers.attr(page, 'data-projects'), '2');
});

test('the public description is written on the Projects form by an editor, shows on the card as text, and refuses contact details', { skip }, async () => {
  const form = (desc) => ({ project_name: 'Auki Water Tanks', pillar_code: 'basic_human_needs', project_status: 'active', location_town: 'Auki', location_province: 'Malaita', project_public_description: desc });
  const editPage = `/admin/projects/${ids.water}/edit`;
  assert.equal((await viewer.submit('/admin/projects', `/admin/projects/${ids.water}`, form('Viewer words'))).status, 403);

  const refused = await editor.submit(editPage, `/admin/projects/${ids.water}`, form('Call 677 749 1023 for a visit'));
  assert.equal(refused.status, 422);
  assert.equal((await mapJson()).map.projects.find((p) => p.id === ids.water).description, null, 'nothing saved');

  const saved = await editor.submit(editPage, `/admin/projects/${ids.water}`, form('Rain tanks and taps at the school, so <b>families</b> have clean water.'));
  assert.equal(saved.status, 302);
  assert.equal((await mapJson()).map.projects.find((p) => p.id === ids.water).description, 'Rain tanks and taps at the school, so <b>families</b> have clean water.');
  assert.ok((await getText('/where-we-work')).includes('so &lt;b&gt;families&lt;/b&gt; have'), 'shown as text, never as markup');
  assert.match((await editor.get(editPage)).text, /Rain tanks and taps/, 'the form shows the saved description');
});
