// tests/our-businesses.test.js: the public Our Businesses page (/our-businesses) and the About additions, against a real PostgreSQL.
// What matters (strict): a business's figures come only from APPROVED entries and show their own date; pending and rejected figures and planned businesses never reach the
// page; with no data the page still tells the truth (the pilot plan, no invented numbers); the page and About never print anything the client has not told us as a fact.
// Wording and layout are NOT asserted: tests read data-* markers. Needs TEST_DATABASE_URL (wipes that database). Skipped otherwise.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startApp, browser, plainText, attr } = require('./helpers');

const skip = process.env.TEST_DATABASE_URL ? false : 'TEST_DATABASE_URL is not set';
let app, visitor, cafe, seq = 0;
const q = (sql, params) => app.pool.query(sql, params);
const count = (html, marker) => (html.match(new RegExp(`${marker}=`, 'g')) || []).length;

async function entry(project, { status = 'approved', date = '2026-12-02', metrics = {} } = {}) {
  const { rows: [e] } = await q(`INSERT INTO field_entries (field_entry_client_id, project_id, field_entry_type, field_entry_date, field_entry_review_status, field_entry_consent_recorded, field_entry_consent_names,
      field_entry_includes_child, field_entry_guardian_consent, field_entry_latitude, field_entry_longitude, field_entry_captured_at, field_entry_synced_at)
    VALUES (gen_random_uuid(), $1, 'business_metrics', $2, $3, true, 'Test Person', false, false, -9.1234, 159.5678, now(), now() + ($4 * interval '1 second')) RETURNING field_entry_id`, [project, date, status, (seq += 1)]);
  for (const [k, v] of Object.entries(metrics)) await q('INSERT INTO field_entry_metrics (field_entry_id, metric_type, metric_value) VALUES ($1, $2, $3)', [e.field_entry_id, k, v]);
}

before(async () => {
  if (skip) return;
  app = await startApp(); visitor = browser(app.base);
});
after(async () => { if (app) await app.close(); });

test('with no business published, the page still works and shows the pilot plan, with no invented numbers', { skip }, async () => {
  const r = await visitor.get('/our-businesses');
  assert.equal(r.status, 200);
  assert.equal(attr(r.text, 'data-businesses'), '0'); assert.ok(r.text.includes('data-no-businesses'));
  assert.equal(count(r.text, 'data-business'), 0, 'no business cards');
  assert.deepEqual([...r.text.matchAll(/data-pilot="([a-z]+)"/g)].map((m) => m[1]), ['cafe', 'farming', 'her'], 'the three pilots from the client briefing');
  const words = plainText(r.text);
  assert.doesNotMatch(words, /\b\d+ (employees|people employed)\b/i, 'no staff count appears when nothing was recorded');
});

test('SAFETY: a planned business, and any business with only pending or rejected entries, shows no figures', { skip }, async () => {
  const place = (await q(`INSERT INTO locations (location_town, location_province) VALUES ('Honiara', 'Guadalcanal') RETURNING location_id`)).rows[0].location_id;
  const planned = (await q(`INSERT INTO projects (pillar_code, location_id, project_name, project_status) VALUES ('job_creation', $1, 'Secret Planned Idea', 'planned') RETURNING project_id`, [place])).rows[0].project_id;
  cafe = (await q(`INSERT INTO projects (pillar_code, location_id, project_name, project_status, project_start_date) VALUES ('job_creation', $1, 'Honiara Café', 'active', '2026-03-01') RETURNING project_id`, [place])).rows[0].project_id;
  await entry(planned, { metrics: { employees: 99 } });
  await entry(cafe, { status: 'pending', metrics: { employees: 77, monthly_revenue: 777777 } });
  await entry(cafe, { status: 'rejected', metrics: { employees: 88 } });
  const r = await visitor.get('/our-businesses');
  assert.equal(attr(r.text, 'data-businesses'), '1', 'only the active café is listed');
  assert.ok(!r.text.includes('Secret Planned Idea'), 'a planned business is not public');
  const card = r.text.slice(r.text.indexOf(`data-business="${cafe}"`), r.text.indexOf('</article>', r.text.indexOf(`data-business="${cafe}"`)));
  assert.equal(attr(card, 'data-employees'), '', 'pending and rejected counts never appear'); assert.equal(attr(card, 'data-revenue'), '');
  assert.ok(!/77|88|99/.test(plainText(card).replace(/\b(19|20)\d\d\b/g, '')), 'none of the unapproved numbers leaked into the text');
});

test('figures come from the latest APPROVED report, and each shows its own date', { skip }, async () => {
  await entry(cafe, { date: '2026-10-01', metrics: { employees: 4, monthly_revenue: 9000 } });
  await entry(cafe, { date: '2026-11-01', metrics: { employees: 6 } });
  const r = await visitor.get('/our-businesses');
  const card = r.text.slice(r.text.indexOf(`data-business="${cafe}"`), r.text.indexOf('</article>', r.text.indexOf(`data-business="${cafe}"`)));
  assert.equal(attr(card, 'data-employees'), '6'); assert.equal(attr(card, 'data-revenue'), '9000');
  const words = plainText(card);
  assert.match(words, /November 1, 2026/, 'the staff count shows its own date'); assert.match(words, /October 1, 2026/, 'and the revenue shows an older one');
  assert.match(words, /March 1, 2026/, 'the start date comes from the project');
  assert.doesNotMatch(words, /\d+\s?%/, 'no percentage toward self-sustaining is shown, because costs are not recorded');
});

test('the nav and footer link to the page, and About shows legal status, leadership and partners with "to be confirmed" where SR&C has not told us', { skip }, async () => {
  const home = (await visitor.get('/')).text;
  assert.ok(home.includes('href="/our-businesses"'));
  const about = (await visitor.get('/about')).text;
  assert.ok(about.includes('data-about="legal"') && about.includes('data-about="leadership"'));
  assert.equal(attr(about, 'data-partners'), '4');
  assert.match(plainText(about), /to be confirmed by SR&C/i, 'what we do not know is marked, not invented');
  assert.match(plainText(about), /Orchard Charities/); assert.match(plainText(about), /Possible partner/, 'World Vision is shown as possible, not as a current partner');
});
