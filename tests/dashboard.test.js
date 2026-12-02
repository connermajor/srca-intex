// tests/dashboard.test.js: the staff dashboard (/admin, an overview), the Metrics page (/admin/metrics) and their numbers (src/lib/metrics.js),
// against a real PostgreSQL.
// What matters: the headline counts only PENDING entries (approved, rejected and "not required" never count), the goal and the
// "this time last week" figure use the right time windows, the sync panel's 7-day windows are right, admin-only data stays admin-only,
// a viewer gets a read-only view, and the page needs a full sign-in (both steps when two-step is required).
// Needs TEST_DATABASE_URL (this test wipes that database). Skipped otherwise.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const { startApp, browser } = require('./helpers');
const { getReviewBacklog, getSyncHealth, getWaitingBreakdown } = require('../src/lib/metrics');

const skip = process.env.TEST_DATABASE_URL ? false : 'TEST_DATABASE_URL is not set';
const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date('2026-12-02T12:00:00Z');                  // a fixed "now" (a Wednesday), so no result depends on the clock
const ago = (days, hours = 0) => new Date(NOW.getTime() - days * DAY - hours * 3600 * 1000);
let app, projectId, waterProjectId;
const q = (sql, params) => app.pool.query(sql, params);

/** One field entry that arrived `synced` and was decided at `reviewed` (or never). */
async function entry({ status = 'pending', synced, captured, reviewed = null, project = projectId }) {
  await q(`INSERT INTO field_entries (field_entry_client_id, project_id, field_entry_type, field_entry_date, field_entry_review_status,
      field_entry_reviewed_at, field_entry_captured_at, field_entry_synced_at)
    VALUES (gen_random_uuid(), $1, 'visit', $2::timestamptz::date, $3, $4, $5, $2)`, [project, synced, status, reviewed, captured || synced]);
}

before(async () => {
  if (skip) return;
  app = await startApp();
  const place = (await q(`INSERT INTO locations (location_town, location_province) VALUES ('Tetere', 'Guadalcanal') RETURNING location_id`)).rows[0].location_id;
  projectId = (await q(`INSERT INTO projects (pillar_code, location_id, project_name) VALUES ('education', $1, 'Tetere School') RETURNING project_id`, [place])).rows[0].project_id;
  waterProjectId = (await q(`INSERT INTO projects (pillar_code, project_name) VALUES ('basic_human_needs', 'Auki Water') RETURNING project_id`)).rows[0].project_id;
  for (const role of ['editor', 'viewer']) {
    await q(`INSERT INTO users (user_email, user_password, user_first_name, user_last_name, user_role) VALUES ($1, $2, 'Test', $3, $3)`,
      [`${role}@dash.test`, bcrypt.hashSync('Dash-test-pw-1', 4), role]);
  }
});
after(async () => { if (app) await app.close(); });

test('the headline counts only pending entries, measures the goal and the oldest, and rebuilds last week from timestamps', { skip }, async () => {
  await entry({ synced: ago(1) });                                         // waiting, within the 3-day goal
  await entry({ synced: ago(5) });                                         // waiting, past the goal
  await entry({ synced: ago(8), project: waterProjectId });                // waiting, past the goal, and was waiting a week ago too
  await entry({ status: 'approved', synced: ago(10), reviewed: ago(2) });  // not waiting now; WAS waiting a week ago (decided since)
  await entry({ status: 'approved', synced: ago(10), reviewed: ago(9) });  // decided before last week: never counts
  await entry({ status: 'rejected', synced: ago(3), reviewed: ago(1) });   // decided this week; arrived after last week
  await entry({ status: 'not_required', synced: ago(20) });                // no review needed: never counts anywhere

  const b = await getReviewBacklog(app.pool, { now: NOW });
  assert.equal(b.waiting, 3, 'pending only: approved, rejected and not-required are not waiting');
  assert.equal(b.pastGoal, 2, 'waited more than 3 days');
  assert.equal(b.onTarget, false);
  assert.equal(b.oldestDays, 8);
  assert.equal(b.weekAgo, 2, 'the 8-day-old entry plus the one approved 2 days ago');
  assert.equal(b.change, 1);
  assert.equal(b.decided7d, 2, 'the approval 2 days ago and the rejection 1 day ago; the one 9 days ago is outside the window');
  assert.equal(b.goalDays, 3);
  assert.equal(b.asOf, NOW);

  const where = await getWaitingBreakdown(app.pool);
  assert.deepEqual(Object.fromEntries(where.byPillar.map((r) => [r.label, r.n])), { 'Clean Water and Shelter': 1, Education: 2, 'Job Creation': 0 },
    'every pillar is listed, even at zero');
  assert.deepEqual(where.byPlace.map((r) => [r.label, r.n]), [['Tetere, Guadalcanal', 2], ['No place recorded', 1]]);
});

test('with nothing waiting the headline is on goal and has no oldest entry', { skip }, async () => {
  await q('DELETE FROM field_entries');
  const none = await getReviewBacklog(app.pool, { now: NOW });
  assert.equal(none.waiting, 0); assert.equal(none.onTarget, true); assert.equal(none.oldestDays, null); assert.equal(none.weekAgo, 0);
});

test('sync health: the last 7 UTC days (today included) against the 7 before, with the delay from phone to server', { skip }, async () => {
  await entry({ synced: new Date('2026-12-02T01:00:00Z'), captured: new Date('2026-12-01T23:00:00Z') });   // today, 2 hours on the phone
  await entry({ synced: new Date('2026-12-02T03:00:00Z'), captured: new Date('2026-11-29T03:00:00Z') });   // today, 72 hours on the phone
  await entry({ synced: new Date('2026-11-26T00:30:00Z'), captured: new Date('2026-11-26T00:00:00Z') });   // 6 days ago: the window's first day
  await entry({ synced: new Date('2026-11-25T23:30:00Z') });                                                 // 7 days ago: the PREVIOUS window
  await entry({ synced: new Date('2026-11-19T00:00:00Z') });                                                 // 13 days ago: previous window
  await entry({ synced: new Date('2026-11-18T00:00:00Z') });                                                 // 14 days ago: in neither
  const s = await getSyncHealth(app.pool, { now: NOW });
  assert.equal(s.days.length, 7); assert.equal(s.days[0].day, '2026-11-26'); assert.equal(s.days[6].day, '2026-12-02');
  assert.deepEqual(s.days.map((d) => d.n), [1, 0, 0, 0, 0, 0, 2]);
  assert.equal(s.received, 3); assert.equal(s.previous, 2); assert.equal(s.change, 1);
  assert.equal(s.medianDelayHours, 2); assert.equal(s.maxDelayHours, 72);
  assert.equal(new Date(s.lastReceived).toISOString(), '2026-12-02T03:00:00.000Z');
  await q('DELETE FROM field_entries');
});

test('both pages need a sign-in; the Metrics page shows the headline, its as-of time, the panels and (for an admin) recent activity', { skip }, async () => {
  for (const path of ['/admin', '/admin/metrics']) {
    const anon = await browser(app.base).get(path);
    assert.equal(anon.status, 302, path); assert.equal(anon.location, '/login', path);
  }
  await entry({ synced: new Date(Date.now() - 5 * DAY) });                  // real clock here: the page uses "now"
  const admin = browser(app.base); await admin.login();
  const page = (await admin.get('/admin/metrics')).text;
  assert.match(page, /<h1>Metrics<\/h1>/);
  assert.match(page, /Field Entries Waiting for Review/);
  assert.match(page, /class="metric-hero-value">1</);
  assert.match(page, /1 past goal/);
  assert.match(page, /As of [A-Z][a-z]{2} \d+, \d{4}, .* UTC\. Calculated live/);
  assert.match(page, /href="\/admin\/review\?status=pending"/, 'the metric links to where the work happens');
  assert.match(page, /Review the Oldest First/);
  assert.match(page, /Where the Waiting Entries Are/); assert.match(page, /Field App Sync/); assert.match(page, /People Waiting on Us/);
  assert.match(page, /Account Security/); assert.match(page, /Recent Activity/); assert.match(page, /href="\/admin\/audit"/);
  assert.match(page, /href="\/admin\/metrics" aria-current="page"/, 'the sidebar marks Metrics as the current page');
  assert.doesNotMatch(page, /style="/, 'no inline styles (the Content-Security-Policy would block them)');
});

test('the dashboard is an overview: one card per section, the headline number linking to Metrics, and admin-only cards for admins', { skip }, async () => {
  const admin = browser(app.base); await admin.login();
  const dash = (await admin.get('/admin')).text;
  assert.match(dash, /<h1>Dashboard<\/h1>/);
  for (const id of ['ov-metrics', 'ov-crm', 'ov-projects', 'ov-review', 'ov-orgs', 'ov-users', 'ov-audit']) assert.match(dash, new RegExp(`id="${id}"`), id);
  assert.match(dash, /class="overview-count">1 <span>field entry waiting for review/);
  assert.match(dash, /href="\/admin\/metrics">See All Metrics/);
  assert.match(dash, /Follow-Ups Due This Week/); assert.match(dash, /At a Glance/);
  assert.doesNotMatch(dash, /Where the Waiting Entries Are|Field App Sync|Recent Activity/, 'the detailed panels live on the Metrics page');
  assert.doesNotMatch(dash, /style="/);
});

test('a viewer gets read-only pages with no admin cards or audit activity; an editor can act but sees no audit activity either', { skip }, async () => {
  const viewer = browser(app.base); await viewer.login('viewer@dash.test', 'Dash-test-pw-1');
  const v = (await viewer.get('/admin/metrics')).text;
  assert.equal((await viewer.get('/admin/metrics')).status, 200);
  assert.match(v, /Field Entries Waiting for Review/);
  assert.match(v, /See the Waiting Entries/); assert.doesNotMatch(v, /Review the Oldest First/);
  assert.match(v, /an editor or admin approves entries/);
  assert.doesNotMatch(v, /Recent Activity|Account Security/); assert.doesNotMatch(v, /href="\/admin\/(audit|users)"/);
  assert.doesNotMatch(v, /admin@|ta@preptip\.test/, 'no audit rows (with emails) leak to a viewer');
  const vd = (await viewer.get('/admin')).text;
  assert.doesNotMatch(vd, /id="ov-(users|audit)"/); assert.doesNotMatch(vd, /href="\/admin\/(audit|users)"/);
  assert.match(vd, /See the Waiting Entries/); assert.doesNotMatch(vd, /Mark Done|href="\/admin\/(crm|projects|partner_orgs)\/new"/, 'no buttons that change data');

  const editor = browser(app.base); await editor.login('editor@dash.test', 'Dash-test-pw-1');
  const e = (await editor.get('/admin/metrics')).text;
  assert.match(e, /Review the Oldest First/); assert.doesNotMatch(e, /Recent Activity/);
  assert.match((await editor.get('/admin')).text, /href="\/admin\/projects\/new"/, 'an editor can add from the dashboard');
});

test('when two-step sign-in is required, a correct password alone does not reach the dashboard or the metrics', { skip }, async () => {
  await app.close();
  app = await startApp({ mfa: true });
  const b = browser(app.base);
  const r = await b.login();
  assert.notEqual(r.location, '/admin', 'the password step sends you to the second step, not the dashboard');
  for (const path of ['/admin', '/admin/metrics']) {
    const res = await b.get(path);
    assert.equal(res.status, 302, path); assert.equal(res.location, '/login', path);
  }
});
