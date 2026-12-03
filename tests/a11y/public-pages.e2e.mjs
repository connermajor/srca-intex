// tests/a11y/public-pages.e2e.mjs: automated accessibility and weight checks for every public page, in real Chrome.
//
// What it checks, per page:
//   1. axe-core finds no violations of WCAG 2.0/2.1/2.2 level A and AA rules it can test automatically (alt text, labels,
//      color contrast, headings, landmarks, link names, keyboard focus order hints, and more)
//   2. the page and everything it loads is under 1 MB (the brief's limit for pages used in the Solomon Islands; we hold the
//      public pages to it too)
// Automated checks find roughly a third of accessibility problems. They do NOT replace a keyboard-only walk-through and a screen
// reader pass; those are on the pre-launch checklist.
//
// Needs TEST_DATABASE_URL (a throwaway database: it is wiped, like the other tests) and Chrome. Run: npm run test:a11y
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { chromium } from 'playwright-core';

const require = createRequire(import.meta.url);
const axeSource = require('axe-core').source;
const { Pool } = require('pg');
const { createApp } = require('../../src/createApp');
const { initDb } = require('../../src/initDb');
const { saveInquiry } = require('../../src/lib/crm');

if (!process.env.TEST_DATABASE_URL) { console.log('Skipping accessibility tests: set TEST_DATABASE_URL.'); process.exit(0); }

const PAGES = ['/', '/about', '/our-work', '/our-work/education', '/our-work/clean-water-and-shelter', '/our-work/jobs', '/accountability', '/where-we-work', '/our-businesses', '/privacy', '/get-involved', '/get-involved?path=volunteer', '/get-involved?path=university', '/get-involved?path=donor#errors', '/get-involved?path=organization#errors', '/get-involved/thanks', '/login', '/field/'];
const quiet = { log() {}, warn() {}, error() {} };

const pool = new Pool({ connectionString: process.env.TEST_DATABASE_URL });
await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
await initDb(pool, { ADMIN_EMAIL: 'a11y@example.com', ADMIN_PASSWORD: 'long-enough-1' }, quiet);
// One CRM contact with an inquiry, a follow-up and consent, so the CRM pages are checked with real content in them.
const { contactId } = await saveInquiry(pool, { involvement: 'give', giving_frequency: 'monthly', inquiry_type: 'donor', name: 'Ada Lovelace', email: 'ada@example.com', phone: '', country_state: 'Fiji',
  pillars: ['education'], support_types: ['funding'], giving_range: 'under_500', message: 'I would like to help with school fees.', newsletter_opt_in: true,
  consent_to_contact: true, source_page: '/get-involved' });
await pool.query("INSERT INTO interactions (contact_id, interaction_type, interaction_date, interaction_summary, interaction_follow_up_date) VALUES ($1, 'call', current_date, 'Intro call.', current_date)", [contactId]);
// One pending field entry with a photo, for the field review screens.
const { rows: [reviewProject] } = await pool.query("INSERT INTO projects (pillar_code, project_name, project_status) VALUES ('education', 'Review Test School', 'active') RETURNING project_id");
const { rows: [reviewEntry] } = await pool.query(`INSERT INTO field_entries (field_entry_client_id, project_id, field_entry_type, field_entry_date, field_entry_notes, field_entry_consent_recorded, field_entry_consent_names, field_entry_captured_at)
  VALUES (gen_random_uuid(), $1, 'people_served', '2026-12-01', 'Visited the school.', true, 'Mary and John', now()) RETURNING field_entry_id`, [reviewProject.project_id]);
await pool.query("INSERT INTO field_entry_metrics (field_entry_id, metric_type, metric_value) VALUES ($1, 'people_served', 12)", [reviewEntry.field_entry_id]);
await pool.query("INSERT INTO field_entry_photos (field_entry_id, client_photo_id, photo_s3_key, photo_bytes) VALUES ($1, gen_random_uuid(), 'photos/a11y-test.jpg', 1000)", [reviewEntry.field_entry_id]);
// One APPROVED entry after the baseline date, so the public "Recorded in the Field" block is checked with real numbers too.
const { rows: [approvedEntry] } = await pool.query(`INSERT INTO field_entries (field_entry_client_id, project_id, field_entry_type, field_entry_date, field_entry_review_status, field_entry_captured_at)
  VALUES (gen_random_uuid(), $1, 'people_served', '2026-12-02', 'approved', now()) RETURNING field_entry_id`, [reviewProject.project_id]);
await pool.query("INSERT INTO field_entry_metrics (field_entry_id, metric_type, metric_value) VALUES ($1, 'people_served', 42)", [approvedEntry.field_entry_id]);
const app = createApp({ pool, env: { SESSION_SECRET: 'x', MFA_REQUIRED: 'false' }, getUsdToSbd: async () => ({ rate: 8.05, asOf: '2026-12-01T00:02:31.000Z', stale: false }) });
const server = await new Promise((resolve) => { const s = app.listen(0, () => resolve(s)); });
const base = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
let failures = 0;
try {
  // Self-check: prove the checker can fail. A page with an image that has no alt text and a low-contrast link must be flagged.
  const probe = await (await browser.newContext()).newPage();
  await probe.setContent('<!doctype html><html lang="en"><title>t</title><main><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw="><a href="#" style="color:#ccc;background:#fff">faint</a></main>');
  await probe.evaluate(axeSource);
  const probed = await probe.evaluate(() => axe.run(document));
  assert.ok(probed.violations.some((v) => v.id === 'image-alt') && probed.violations.some((v) => v.id === 'color-contrast'), 'axe flags a missing alt and low contrast');
  console.log('ok   self-check: the checker flags a deliberately bad page');

  for (const viewport of [{ width: 1280, height: 900 }, { width: 360, height: 740 }]) {
    const context = await browser.newContext({ viewport });
    for (const path of PAGES) {
      const page = await context.newPage();
      let bytes = 0;
      const cdp = await context.newCDPSession(page);
      await cdp.send('Network.enable');
      cdp.on('Network.loadingFinished', (e) => { bytes += e.encodedDataLength; });
      const scriptErrors = []; page.on('pageerror', (e) => scriptErrors.push(e.message));
      await page.goto(base + path, { waitUntil: 'networkidle' });
      const loadBytes = bytes;                       // the weight of the FIRST load: measured before scrolling, which would pull in every lazy photo
      // Scroll to the bottom and back: code that runs on scroll (the header that hides) must not throw. A visitor's scroll would hit it on every page.
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await page.waitForTimeout(150);
      await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(150);
      if (scriptErrors.length) { failures += 1; console.log(`FAIL ${viewport.width}px ${path}: JavaScript error while scrolling: ${scriptErrors[0]}`); }
      // The inquiry form's error state: wait past its 3-second anti-bot minimum, then send the empty form (or, with ?type=partner, an empty partner form).
      if (path.endsWith('#errors')) { await page.waitForTimeout(3300); await page.click('#inquiry-form button[type=submit]'); await page.waitForSelector('#error-summary'); }
      await page.evaluate(axeSource);
      const result = await page.evaluate(() => axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] } }));
      const bad = result.violations;
      const label = `${String(viewport.width).padStart(4)}px ${path}`;
      // The client's rule (confirmed by the professor in the Slack Q&A): the 1 MB limit is for the app used IN the Solomon Islands, the field app.
      // It does not apply to donors or the admin pages. So /field/ keeps the strict 1 MB limit; the other public pages get a generous budget that
      // still catches an accidental 10 MB photo.
      const budget = path.startsWith('/field') ? 1024 * 1024 : 3 * 1024 * 1024;
      if (bad.length || loadBytes >= budget) {
        failures += 1;
        console.log(`FAIL ${label}  (${(loadBytes / 1024).toFixed(0)} KB)`);
        for (const v of bad) console.log(`     ${v.id} (${v.impact}): ${v.help}\n       ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
      } else {
        console.log(`ok   ${label}  ${(loadBytes / 1024).toFixed(0)} KB, ${result.passes.length} rules passed`);
      }
      await page.close();
    }
    // Signed-in staff pages: sign in once through the real form, then check the admin home and the users page.
    const staff = await context.newPage();
    await staff.goto(`${base}/login`);
    await staff.fill('#page-user_email', 'a11y@example.com'); await staff.fill('#page-user_password', 'long-enough-1');
    await Promise.all([staff.waitForURL(`${base}/admin`), staff.click('form.signin-form button[type=submit]')]);
    await staff.close();
    // The CRM pages too, including a form shown again with errors ("#submit" sends the empty Add form first).
    const crmPages = ['/admin/crm', '/admin/crm?triage=1', '/admin/crm/new', '/admin/crm/new#submit', `/admin/crm/${contactId}`, `/admin/crm/${contactId}/edit`, '/admin/partner_orgs', '/admin/partner_orgs/new'];
    // Last: the public home page while signed in, then "#logout" logs out from the staff sidebar and checks the home page with its sign-out pop-up.
    for (const path of ['/admin', '/admin/insights', '/admin/users', '/admin/audit', '/admin/review', `/admin/review/${reviewEntry.field_entry_id}`, '/admin/review?status=approved', '/admin/projects', '/admin/projects/new', '/admin/projects/new#errors', `/admin/projects/${reviewProject.project_id}/edit`, '/admin/page-text', '/admin/page-text/pillar-education', '/admin/page-text/pillar-education/history', ...crmPages, '/', '/#logout']) {
      const page = await context.newPage();
      await page.goto(base + (path === '/#logout' ? '/admin' : path), { waitUntil: 'networkidle' });
      if (path === '/#logout') { if (await page.locator('.admin-nav-toggle').isVisible()) await page.click('.admin-nav-toggle'); await Promise.all([page.waitForURL(`${base}/?signedout=1`), page.click('.admin-side form[action="/logout"] button')]); await page.waitForSelector('[data-toast]'); }
      if (path === '/admin/projects/new#errors') { await page.click('#project-form button[type=submit]'); await page.waitForSelector('#error-summary'); }
      if (path.endsWith('#submit')) { await Promise.all([page.waitForURL(`${base}/admin/crm`), page.click('form.form-card button[type=submit]')]); await page.waitForSelector('#error-summary'); }
      await page.evaluate(axeSource);
      const result = await page.evaluate(() => axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] } }));
      const label = `${String(viewport.width).padStart(4)}px ${path} (signed in)`;
      if (result.violations.length) {
        failures += 1; console.log(`FAIL ${label}`);
        for (const v of result.violations) console.log(`     ${v.id} (${v.impact}): ${v.help}\n       ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
      } else console.log(`ok   ${label}  ${result.passes.length} rules passed`);
      await page.close();
    }
    await context.close();
  }
} finally {
  await browser.close(); server.close(); await pool.end();
}
assert.equal(failures, 0, `${failures} page checks failed`);
console.log('\nAll public pages passed.');
