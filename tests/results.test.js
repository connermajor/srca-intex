// tests/results.test.js: the public headline results (src/lib/results.js and the home and Accountability pages), against a real PostgreSQL.
// The rule from the client: public results are CALCULATED from APPROVED field entries, with an as-of date, never typed into a page.
// What matters: pending, rejected and not-required entries never count; nothing is counted twice with SR&C's baseline totals; an approval in the
// review queue changes the public numbers at once, and sending it back removes it again; and the page is honest about which number is which.
// Needs TEST_DATABASE_URL (this test wipes that database). Skipped otherwise.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startApp, browser, plainText, attr } = require('./helpers');
const { getHeadlineResults, getRecordedResults, BASELINE } = require('../src/lib/results');

const skip = process.env.TEST_DATABASE_URL ? false : 'TEST_DATABASE_URL is not set';
let app, admin, projectA, projectB, seq = 0;
const q = (sql, params) => app.pool.query(sql, params);

async function entry({ status = 'approved', date = '2026-12-02', type = 'people_served', people = null, project = projectA } = {}) {
  const { rows: [e] } = await q(`INSERT INTO field_entries (field_entry_client_id, project_id, field_entry_type, field_entry_date, field_entry_review_status, field_entry_captured_at, field_entry_synced_at)
    VALUES (gen_random_uuid(), $1, $2, $3, $4, now(), now() + ($5 * interval '1 second')) RETURNING field_entry_id`, [project, type, date, status, (seq += 1)]);
  if (people !== null) await q(`INSERT INTO field_entry_metrics (field_entry_id, metric_type, metric_value) VALUES ($1, 'people_served', $2)`, [e.field_entry_id, people]);
  return e.field_entry_id;
}
const home = async () => (await browser(app.base).get('/')).text;

before(async () => {
  if (skip) return;
  app = await startApp();
  projectA = (await q(`INSERT INTO projects (pillar_code, project_name, project_status) VALUES ('education', 'Results Test School', 'active') RETURNING project_id`)).rows[0].project_id;
  projectB = (await q(`INSERT INTO projects (pillar_code, project_name, project_status) VALUES ('basic_human_needs', 'Results Test Water', 'active') RETURNING project_id`)).rows[0].project_id;
  admin = browser(app.base); await admin.login();
});
after(async () => { if (app) await app.close(); });

test('with no approved entries the numbers are zero, and the page says so honestly instead of showing empty boxes', { skip }, async () => {
  const r = await getRecordedResults(app.pool);
  assert.deepEqual([r.entries, r.visits, r.peopleServed, r.projects], [0, 0, 0, 0]);
  const html = await home();
  assert.equal(attr(html, 'data-entries'), '0', 'the page carries the calculated count, and it is zero');
  assert.equal(attr(html, 'data-since'), '2026-11-30', 'counted from the baseline day');
  assert.match(plainText(html), /no entry has been approved/i, 'and it says so in words instead of showing empty boxes');
});

test('without a database connection only SR&C\'s baseline is returned (and nothing is invented)', { skip }, async () => {
  const r = await getHeadlineResults();
  assert.equal(r.recorded, null); assert.equal(r.items.length, BASELINE.items.length); assert.equal(r.asOf, '2026-11-30');
});

test('only APPROVED entries count: pending, rejected and not-required are ignored', { skip }, async () => {
  await entry({ status: 'approved', people: 10 });
  await entry({ status: 'pending', people: 1000 });
  await entry({ status: 'rejected', people: 1000 });
  await entry({ status: 'not_required', people: 1000 });
  const r = await getRecordedResults(app.pool);
  assert.equal(r.entries, 1); assert.equal(r.peopleServed, 10);
});

test('nothing is counted twice: entries dated on or before SR&C\'s baseline day are already in its totals', { skip }, async () => {
  const before = await getRecordedResults(app.pool);
  await entry({ date: '2026-11-30', people: 500 }); await entry({ date: '2026-11-15', people: 500 }); await entry({ date: '2026-12-01', people: 7 });
  const after = await getRecordedResults(app.pool);
  assert.equal(after.entries - before.entries, 1, 'only the one dated after the baseline day'); assert.equal(after.peopleServed - before.peopleServed, 7);
});

test('the numbers are added up correctly: entries, people served, visits and projects', { skip }, async () => {
  const before = await getRecordedResults(app.pool);
  await entry({ type: 'visit', project: projectB });                 // a visit has no people_served number
  await entry({ type: 'people_served', people: 25, project: projectB });
  await entry({ type: 'people_served', people: 3.4 });
  const after = await getRecordedResults(app.pool);
  assert.equal(after.entries - before.entries, 3); assert.equal(after.visits - before.visits, 1);
  assert.equal(after.peopleServed - before.peopleServed, 28, 'the people served from approved entries are summed (3.4 rounds with the total)');
  assert.equal(after.projects, 2, 'two different projects have approved entries');
});

test('the public pages show the calculated block, its as-of date, and label SR&C\'s program totals as SR&C\'s', { skip }, async () => {
  const html = await home(); const r = await getRecordedResults(app.pool);
  assert.equal(Number(attr(html, 'data-entries')), r.entries); assert.equal(Number(attr(html, 'data-people-served')), r.peopleServed); assert.equal(Number(attr(html, 'data-visits')), r.visits);
  assert.match(plainText(html), /approved/i, 'the calculated block says it counts only approved entries');
  assert.equal(attr(html, 'data-baseline-as-of'), '2026-11-30', 'SR&C\'s own totals keep their date');
  assert.match(plainText(html), /As of \w+ 2026/, 'and say "as of" in words');
  assert.ok(html.includes('977'), 'SR&C\'s baseline numbers are still shown');
  // The old Accountability page was folded into the home page's results section: the address still works and lands on the numbers.
  const acct = await browser(app.base).get('/accountability');
  assert.equal(acct.status, 302); assert.equal(acct.location, '/#results-h');
});

test('END TO END: approving an entry in the review queue changes the public numbers at once, and sending it back changes them again', { skip }, async () => {
  const id = await entry({ status: 'pending', people: 1000, project: projectA });
  const base = await getRecordedResults(app.pool);
  assert.equal((await admin.submit(`/admin/review/${id}`, `/admin/review/${id}/approve`, {})).status, 302);
  const approved = await getRecordedResults(app.pool);
  assert.equal(approved.entries, base.entries + 1); assert.equal(approved.peopleServed, base.peopleServed + 1000);
  assert.equal(Number(attr(await home(), 'data-people-served')), approved.peopleServed, 'the home page shows the new total');
  await admin.submit(`/admin/review/${id}`, `/admin/review/${id}/reopen`, {});
  assert.equal((await getRecordedResults(app.pool)).peopleServed, base.peopleServed, 'back to pending: off the public numbers');
  await admin.submit(`/admin/review/${id}`, `/admin/review/${id}/approve`, {}); await admin.submit(`/admin/review/${id}`, `/admin/review/${id}/reject`, {});
  assert.equal((await getRecordedResults(app.pool)).peopleServed, approved.peopleServed, 'approved again; a reject on an already-approved entry changes nothing (only pending entries can be rejected), so it still counts');
});
