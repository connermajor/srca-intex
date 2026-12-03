// tests/page-text.test.js: editable page text (src/lib/site-pages.js, /admin/page-text): drafts, publishing and history, against a real PostgreSQL.
// What matters (strict): visitors never see a draft; publishing is what changes the public page; old versions are kept and can come back only as a draft;
// there is never more than one draft or one live version of a page; only editors and admins change anything; nothing an editor types can become markup;
// an unreadable database still leaves the public pages standing; every change is audited. Wording and layout are NOT asserted.
// Needs TEST_DATABASE_URL (this test wipes that database). Skipped otherwise.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const { startApp, browser } = require('./helpers');
const sp = require('../src/lib/site-pages');

const skip = process.env.TEST_DATABASE_URL ? false : 'TEST_DATABASE_URL is not set';
const KEY = 'pillar-education';
const BASE = `/admin/page-text/${KEY}`;
let app, admin, editor, viewer, visitor;
const q = (sql, params) => app.pool.query(sql, params);
const text = (extra = {}) => ({ summary: 'MARK-SUMMARY-1 Fees paid.', lead: 'MARK-LEAD-1 A child in school.', body: '## MARK-HEAD-1\nMARK-BODY-1 We pay school fees.\n\n- MARK-BULLET-1', note: 'first words', ...extra });
const save = (who, fields, key = KEY) => who.submit(`/admin/page-text/${key}`, `/admin/page-text/${key}/save`, fields);
const publish = (who, fields, key = KEY) => who.submit(`/admin/page-text/${key}`, `/admin/page-text/${key}/publish`, fields);
const rows = async (key = KEY) => (await q('SELECT version_number AS n, version_status AS s FROM page_versions WHERE page_key = $1 ORDER BY version_number', [key])).rows;
const publicPage = async () => (await visitor.get('/our-work/education')).text;

// ------------------------------------------------------------------------------------------------------------------ the rules on their own
test('validatePageText: good text passes and is cleaned; every mistake is named', () => {
  const ok = sp.validatePageText({ summary: '  A   short one ', lead: 'Lead.', body: 'Line one\r\n\r\nLine two\u0000', note: ' n ' });
  assert.deepEqual(ok.errors, {}); assert.equal(ok.values.summary, 'A short one'); assert.equal(ok.values.body, 'Line one\n\nLine two'); assert.equal(ok.values.note, 'n');
  for (const [field, bad] of [['summary', ''], ['summary', 'x'.repeat(301)], ['lead', '  '], ['lead', 'x'.repeat(601)], ['body', ''], ['body', 'x'.repeat(8001)], ['note', 'x'.repeat(201)]]) {
    assert.ok(sp.validatePageText({ ...text(), [field]: bad }).errors[field], `${field} ${bad.length}`);
  }
  assert.ok(Object.keys(sp.validatePageText(undefined).errors).length >= 3, 'nothing at all is rejected, not a crash');
});

test('every built-in page text already passes the rules, so the first edit can start from it', () => {
  for (const page of sp.PAGES) assert.deepEqual(sp.validatePageText({ ...page.defaults, note: '' }).errors, {}, page.key);
});

test('mergePillars: published text replaces the built-in words for that page only, and never the title or address', () => {
  const { PILLARS } = require('../src/lib/content');
  const merged = sp.mergePillars(PILLARS, { [KEY]: { summary: 'S', lead: 'L', body: 'B', version: 3 } });
  const edu = merged.find((p) => p.slug === 'education');
  assert.deepEqual([edu.summary, edu.lead, edu.body], ['S', 'L', 'B']);
  assert.equal(edu.title, PILLARS[0].title); assert.equal(edu.slug, 'education');
  assert.deepEqual(merged.filter((p) => p.slug !== 'education'), PILLARS.filter((p) => p.slug !== 'education'));
});

test('DOWN: if the database cannot be read, the public text falls back to the built-in text instead of failing', async () => {
  const { PILLARS } = require('../src/lib/content');
  const lines = [];
  const broken = { query: async () => { throw new Error('connection refused'); } };
  assert.equal(await sp.livePillars(broken, { error: (m) => lines.push(m) }), PILLARS);
  assert.equal(lines.length, 1);
});

// ------------------------------------------------------------------------------------------------------------------ through the real app
before(async () => {
  if (skip) return;
  app = await startApp();
  for (const [email, role] of [['editor@srca.test', 'editor'], ['viewer@srca.test', 'viewer']]) {
    await q(`INSERT INTO users (user_email, user_password, user_first_name, user_last_name, user_role) VALUES ($1, $2, 'Test', $3, $4)`, [email, bcrypt.hashSync('Page-test-pw-1', 4), role, role]);
  }
  admin = browser(app.base); await admin.login();
  editor = browser(app.base); await editor.login('editor@srca.test', 'Page-test-pw-1');
  viewer = browser(app.base); await viewer.login('viewer@srca.test', 'Page-test-pw-1');
  visitor = browser(app.base);
});
after(async () => { if (app) await app.close(); });

test('ACCESS: signing in is required; a viewer can read but not change; unknown pages are 404 before any query', { skip }, async () => {
  assert.equal((await browser(app.base).get('/admin/page-text')).status, 302);
  assert.notEqual((await visitor.post(`${BASE}/save`, text())).status, 200);
  assert.equal((await viewer.get('/admin/page-text')).status, 200);
  assert.equal((await viewer.get(BASE)).status, 200);
  assert.equal((await viewer.get(`${BASE}/history`)).status, 200);
  assert.equal((await save(viewer, text())).status, 403);
  assert.equal((await publish(viewer, text())).status, 403);
  assert.equal((await viewer.post(`${BASE}/discard`, {})).status, 403);
  assert.equal((await viewer.post(`${BASE}/restore/1`, {})).status, 403);
  assert.equal((await admin.get('/admin/page-text/pillar-nonsense')).status, 404);
  assert.equal((await admin.get("/admin/page-text/pillar-education'%20OR%201=1")).status, 404);
  assert.equal((await rows()).length, 0, 'nothing was saved by anyone who was refused');
  assert.match((await editor.get('/admin')).text, /href="\/admin\/page-text"/, 'the sidebar links to it');
});

test('a page with nothing saved shows its built-in text (an empty database still renders every page)', { skip }, async () => {
  for (const slug of ['education', 'clean-water-and-shelter', 'jobs']) assert.equal((await visitor.get(`/our-work/${slug}`)).status, 200);
  assert.equal((await visitor.get('/')).status, 200); assert.equal((await visitor.get('/about')).status, 200);
});

test('SAVING A DRAFT: kept privately, visitors still see the old text, and it is audited', { skip }, async () => {
  const r = await save(editor, text());
  assert.equal(r.status, 302); assert.equal(r.location, BASE);
  assert.deepEqual(await rows(), [{ n: 1, s: 'draft' }]);
  assert.doesNotMatch(await publicPage(), /MARK-/, 'a draft is invisible to visitors');
  assert.doesNotMatch((await visitor.get('/')).text, /MARK-SUMMARY-1/);
  const form = (await editor.get(BASE)).text;
  assert.match(form, /MARK-BODY-1/, 'the form starts from the draft'); assert.match(form, /id="page-preview"/);
  assert.equal(attrOf(form, 'data-has-draft'), 'yes');
  assert.match((await q(`SELECT detail FROM audit_log WHERE action = 'page_draft_saved' ORDER BY audit_id DESC LIMIT 1`)).rows[0].detail, /pillar-education.*draft version 1/);
});

test('SAVING AGAIN edits the same draft: still one draft, still version 1', { skip }, async () => {
  await save(editor, text({ body: '## MARK-HEAD-1\nMARK-BODY-1b we pay fees' }));
  assert.deepEqual(await rows(), [{ n: 1, s: 'draft' }]);
  assert.match((await q('SELECT page_body FROM page_versions WHERE page_key = $1', [KEY])).rows[0].page_body, /MARK-BODY-1b/);
});

test('PUBLISHING makes the draft live: the pillar page, the home page card and the About page all use it', { skip }, async () => {
  const r = await publish(editor, text({ body: '## MARK-HEAD-1\nMARK-BODY-1 We pay school fees.\n\n- MARK-BULLET-1' }));
  assert.equal(r.status, 302);
  assert.deepEqual(await rows(), [{ n: 1, s: 'published' }]);
  const page = await publicPage();
  for (const m of ['MARK-LEAD-1', 'MARK-HEAD-1', 'MARK-BODY-1', 'MARK-BULLET-1']) assert.match(page, new RegExp(m), m);
  assert.match((await visitor.get('/')).text, /MARK-SUMMARY-1/, 'the home page card uses the published summary');
  const state = await editor.get(BASE); assert.equal(attrOf(state.text, 'data-has-draft'), 'no'); assert.equal(attrOf(state.text, 'data-live-version'), '1');
  assert.match((await q(`SELECT detail FROM audit_log WHERE action = 'page_published' ORDER BY audit_id DESC LIMIT 1`)).rows[0].detail, /version 1/);
  const other = await visitor.get('/our-work/jobs'); assert.doesNotMatch(other.text, /MARK-/, 'other pages are untouched');
});

test('A SECOND PUBLISH: version 2 is live, version 1 is kept as replaced, and there is exactly one live version', { skip }, async () => {
  await publish(admin, text({ summary: 'MARK-SUMMARY-2 x', lead: 'MARK-LEAD-2 y', body: 'MARK-BODY-2 only this now', note: 'rewrote it' }));
  assert.deepEqual(await rows(), [{ n: 1, s: 'replaced' }, { n: 2, s: 'published' }]);
  const page = await publicPage(); assert.match(page, /MARK-BODY-2/); assert.doesNotMatch(page, /MARK-BODY-1/);
  const hist = (await editor.get(`${BASE}/history`)).text;
  assert.match(hist, /data-version="1" data-status="replaced"/); assert.match(hist, /data-version="2" data-status="published"/); assert.match(hist, /rewrote it/);
});

test('RESTORING an old version copies it into the draft only: visitors see no change until it is published', { skip }, async () => {
  const v1 = (await q(`SELECT page_version_id AS id FROM page_versions WHERE page_key = $1 AND version_number = 1`, [KEY])).rows[0].id;
  const r = await editor.submit(`${BASE}/history`, `${BASE}/restore/${v1}`, {});
  assert.equal(r.status, 302);
  assert.deepEqual(await rows(), [{ n: 1, s: 'replaced' }, { n: 2, s: 'published' }, { n: 3, s: 'draft' }]);
  assert.match((await q('SELECT page_body, version_note FROM page_versions WHERE page_key = $1 AND version_number = 3', [KEY])).rows[0].page_body, /MARK-BODY-1/);
  assert.equal((await q('SELECT version_note AS n FROM page_versions WHERE page_key = $1 AND version_number = 3', [KEY])).rows[0].n, 'Restored from version 1');
  assert.match(await publicPage(), /MARK-BODY-2/, 'still version 2 for visitors');
  assert.equal((await editor.submit(`${BASE}/history`, `${BASE}/restore/999999`, {})).status, 404, 'a version that is not this page\'s is refused');
  assert.equal((await editor.submit(`${BASE}/history`, `/admin/page-text/pillar-jobs/restore/${v1}`, {})).status, 404, 'a version id from ANOTHER page cannot be copied into this one');
});

test('DISCARDING removes the draft and nothing else', { skip }, async () => {
  const r = await editor.submit(BASE, `${BASE}/discard`, {});
  assert.equal(r.status, 302);
  assert.deepEqual(await rows(), [{ n: 1, s: 'replaced' }, { n: 2, s: 'published' }]);
  assert.match(await publicPage(), /MARK-BODY-2/);
  assert.match((await q(`SELECT detail FROM audit_log WHERE action = 'page_draft_discarded' ORDER BY audit_id DESC LIMIT 1`)).rows[0].detail, /pillar-education/);
});

test('MISTAKES: the form comes back with errors and what was typed, and nothing is saved or published', { skip }, async () => {
  const before = await rows();
  for (const send of [save, publish]) {
    const bad = await send(editor, text({ summary: '', body: 'x'.repeat(8001) }));
    assert.equal(bad.status, 422); assert.match(bad.text, /id="error-summary"/); assert.match(bad.text, /href="#f-summary"/); assert.match(bad.text, /href="#f-body"/);
  }
  assert.deepEqual(await rows(), before);
  assert.match(await publicPage(), /MARK-BODY-2/);
});

test('SAFETY: markup an editor types is shown as text, never run, on the public page and in the admin preview', { skip }, async () => {
  const evil = '<script>window.__pwned=1</script><img src=x onerror=alert(1)> & "quotes"';
  await publish(editor, text({ summary: `S ${evil}`, lead: `L ${evil}`, body: `## H ${evil}\nP ${evil}\n\n- B ${evil}` }));
  const page = await publicPage(); const home = (await visitor.get('/')).text;
  for (const html of [page, home]) { assert.doesNotMatch(html, /<script>window\.__pwned/); assert.doesNotMatch(html, /<img src=x/); }
  assert.match(page, /&lt;script&gt;window\.__pwned=1&lt;\/script&gt;/);
  const preview = (await editor.get(BASE)).text; assert.doesNotMatch(preview, /<script>window\.__pwned/); assert.doesNotMatch(preview, /<img src=x/);
});

test('TWO EDITORS: saving at the same moment can never leave two drafts or two live versions', { skip }, async () => {
  const key = 'pillar-jobs';
  const results = await Promise.allSettled([1, 2, 3, 4].map((i) => sp.saveDraft(app.pool, key, { summary: `s${i}`, lead: `l${i}`, body: `b${i}`, note: '' }, null)));
  assert.ok(results.some((r) => r.status === 'fulfilled'), 'at least one save won');
  for (const r of results.filter((x) => x.status === 'rejected')) assert.equal(r.reason.code, '23505', 'the loser gets the database\'s duplicate error, which the route turns into a plain message');
  const drafts = (await rows(key)).filter((r) => r.s === 'draft'); assert.equal(drafts.length, 1);
  await Promise.allSettled([sp.publishDraft(app.pool, key, null), sp.publishDraft(app.pool, key, null)]);
  assert.equal((await rows(key)).filter((r) => r.s === 'published').length, 1);
});

test('A VERSION CANNOT BE LEFT HALF-DONE: the database refuses a second draft or live version even when code is wrong', { skip }, async () => {
  const insert = (n, status) => q(`INSERT INTO page_versions (page_key, version_number, page_summary, page_lead, page_body, version_status, published_at) VALUES ('pillar-education', $1, 's', 'l', 'b', $2, ${status === 'draft' ? 'NULL' : 'now()'})`, [n, status]);
  await assert.rejects(insert(50, 'published'), /page_versions_one_published/);
  await insert(51, 'draft'); await assert.rejects(insert(52, 'draft'), /page_versions_one_draft/);
  await assert.rejects(q(`INSERT INTO page_versions (page_key, version_number, page_summary, page_lead, page_body, version_status) VALUES ('pillar-jobs', 90, 's', 'l', 'b', 'published')`), /published_has_time/);
});

function attrOf(html, name) { const m = String(html).match(new RegExp(`${name}="([^"]*)"`)); return m ? m[1] : null; }
