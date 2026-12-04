// tests/admin-search.test.js: the admin clean-up of December 2026.
//   * Page Text (the editor for the pillar pages' words) is gone from the admin: no menu link, no routes, no role rules. The public pillar
//     pages keep working with their built-in words (src/lib/content.js). The page_versions table is left alone (no schema change).
//   * The admin list search (views/admin/list.ejs: Users, Organizations) shows results as you type (public/js/live-search.js), and still
//     works as a plain GET form with a Search button when JavaScript is off.
// Strict about roles and behavior, loose about wording. Needs TEST_DATABASE_URL (wiped) for the end-to-end parts.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const bcrypt = require('bcryptjs');
const tables = require('../src/lib/tables');
const { PILLARS } = require('../src/lib/content');

test('Page Text is gone from the code: no routes file, no views, no role rules', () => {
  const root = path.join(__dirname, '..');
  assert.equal(fs.existsSync(path.join(root, 'src/routes/page-text.js')), false);
  assert.equal(fs.existsSync(path.join(root, 'views/admin/page-text')), false);
  assert.equal(tables.PAGE_TEXT_ACCESS, undefined, 'no role rules for a section that no longer exists');
  // The table itself stays (no schema change): its migration is still there.
  assert.ok(fs.existsSync(path.join(root, 'db/migrations/004_page_versions.sql')));
});

const skip = process.env.TEST_DATABASE_URL ? false : 'TEST_DATABASE_URL is not set';
let app, admin, editor, viewer;

before(async () => {
  if (skip) return;
  const { startApp, browser } = require('./helpers');
  app = await startApp();
  for (const role of ['editor', 'viewer']) {
    await app.pool.query(`INSERT INTO users (user_email, user_password, user_first_name, user_last_name, user_role) VALUES ($1, $2, 'Test', $3, $3)`,
      [`${role}@search.test`, bcrypt.hashSync('Search-test-pw-1', 4), role]);
  }
  admin = browser(app.base); await admin.login();
  editor = browser(app.base); await editor.login('editor@search.test', 'Search-test-pw-1');
  viewer = browser(app.base); await viewer.login('viewer@search.test', 'Search-test-pw-1');
});
after(async () => { if (app) await app.close(); });

test('Page Text: every old address is a 404 for every role, and no admin page links to it', { skip }, async () => {
  for (const who of [admin, editor, viewer]) {
    for (const p of ['/admin/page-text', '/admin/page-text/pillar-education', '/admin/page-text/pillar-education/history']) {
      assert.equal((await who.get(p)).status, 404, p);
    }
    assert.doesNotMatch((await who.get('/admin')).text, /href="\/admin\/page-text/, 'no sidebar or dashboard link');
  }
  const save = await editor.submit('/admin/users', '/admin/page-text/pillar-education/publish', { summary: 'x', lead: 'x', body: 'x' });
  assert.equal(save.status, 404, 'publishing is not possible any more');
});

test('the public pillar pages still work, with their built-in words, even if old published text is in the database', { skip }, async () => {
  const { browser, plainText } = require('./helpers');
  // A version published before the editor was removed must not override the built-in words (nobody could change it back).
  await app.pool.query(`INSERT INTO page_versions (page_key, version_number, version_status, page_summary, page_lead, page_body, published_at)
    VALUES ('pillar-education', 1, 'published', 'OLD SUMMARY', 'OLD LEAD SENTENCE', 'OLD BODY', now())`);
  const visitor = browser(app.base);
  for (const p of PILLARS) {
    const res = await visitor.get(`/our-work/${p.slug}`);
    assert.equal(res.status, 200, p.slug);
    assert.ok(plainText(res.text).includes(plainText(p.lead)), `${p.slug} shows its built-in lead`);
    assert.doesNotMatch(res.text, /OLD LEAD SENTENCE/);
  }
  assert.equal((await visitor.get('/')).status, 200);
  assert.equal((await visitor.get('/about')).status, 200);
});

test('live search: the list page is a GET form with a Search button (works without JavaScript) and marks the parts the script swaps', { skip }, async () => {
  const html = (await admin.get('/admin/users')).text;
  assert.match(html, /<form[^>]*method="get"[^>]*action="\/admin\/users"[^>]*data-live-search/);
  assert.match(html, /<input[^>]*name="q"[^>]*type="search"/);
  assert.match(html, /<button[^>]*type="submit"/, 'a real Search button for no-JS');
  assert.match(html, /data-live-results/);
  assert.match(html, /role="status"[^>]*data-live-count/, 'the count is a polite status region, so new results are announced');
  assert.match(html, /live-search\.js/);
});

test('live search: the server filters by ?q= exactly as before, and the swapped region holds only the matches', { skip }, async () => {
  const page = (await admin.get('/admin/users?q=editor%40search')).text;
  const region = page.slice(page.indexOf('data-live-results'));
  assert.match(region, /editor@search\.test/);
  assert.doesNotMatch(region, /viewer@search\.test/);
  assert.match(page, /<a[^>]*href="\/admin\/users"[^>]*data-live-clear(?![^>]*hidden)/, 'with a search, the Clear link is shown');
  assert.match((await admin.get('/admin/users')).text, /data-live-clear hidden/, 'without one, it is hidden');
  // Roles are unchanged: the users list (and so its search) is admin-only.
  assert.equal((await editor.get('/admin/users?q=a')).status, 403);
  assert.equal((await viewer.get('/admin/users?q=a')).status, 403);
  assert.equal((await viewer.get('/admin/crm/organizations?q=a')).status, 200, 'a viewer can still search organizations');
});
