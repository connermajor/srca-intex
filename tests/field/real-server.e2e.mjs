// tests/field/real-server.e2e.mjs: the client's acceptance test against the REAL server and a REAL database (not the stand-in):
//   sign in, put the phone in airplane mode, record 10 entries with photos, reconnect, and count what is in the database.
//
// Run:  TEST_DATABASE_URL=postgres://... npm run test:field:real   (wipes that database; needs Google Chrome or Edge)
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { chromium } from 'playwright-core';
import { waitForProjects, recordEntry, sendNow, makeBigPhoto, goHome } from './ui.mjs';

if (!process.env.TEST_DATABASE_URL) { console.log('skipped: TEST_DATABASE_URL is not set'); process.exit(0); }
const require = createRequire(import.meta.url);
const { startApp, ADMIN } = require('../helpers.js');
const { memoryStore } = require('../../src/lib/photo-store.js');

const store = memoryStore();
const app = await startApp({ photoStore: store });
const projectId = (await app.pool.query(`INSERT INTO projects (pillar_code, project_name, project_status) VALUES ('education', 'WASH Station, Honiara', 'active') RETURNING project_id`)).rows[0].project_id;
const adminId = (await app.pool.query('SELECT user_id FROM users WHERE user_email = $1', [ADMIN.email])).rows[0].user_id;
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || 'chrome', headless: true }).catch(() => chromium.launch({ channel: 'msedge', headless: true }));
const step = async (name, fn) => { await fn(); console.log(`ok  ${name}`); };
const count = async (sql) => (await app.pool.query(sql)).rows[0].n;

try {
  const context = await browser.newContext({ permissions: ['geolocation'], geolocation: { latitude: -9.4333, longitude: 159.95 } });
  const page = await context.newPage();
  page.on('pageerror', (e) => { throw e; });
  page.on('console', (m) => { if (m.type() === 'error') console.log('browser console error:', m.text()); });   // an error inside an async handler would otherwise be silent

  await step('sign in from the field app link, land back on the app, and save the project list on the phone', async () => {
    await page.goto(`${app.base}/field/`);
    await page.goto(`${app.base}/login?next=/field/`);
    await page.fill('input[name=user_email]', ADMIN.email);
    await page.fill('input[name=user_password]', ADMIN.password);
    await Promise.all([page.waitForURL('**/field/'), page.click('button[type=submit]')]);
    await page.waitForFunction(() => navigator.serviceWorker.controller || false, null, { timeout: 10000 }).catch(async () => {
      await page.reload();
      await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 10000 });
    });
    await waitForProjects(page);
  });

  await context.setOffline(true);                            // airplane mode

  await makeBigPhoto(page);

  await step('airplane mode: 10 entries with photos are saved on the phone; the server has seen none', async () => {
    for (let i = 1; i <= 10; i += 1) {
      await recordEntry(page, { target: `project:${projectId}`, metrics: { people_served: i }, photo: true, consentNames: 'Mary and John' });
      await page.waitForFunction((n) => document.querySelectorAll('#entry-list li').length === n, i);
    }
    assert.equal(await count('SELECT count(*)::int AS n FROM field_entries'), 0, 'nothing reached the database while offline');
  });

  await step('reconnect: all 10 entries and 10 photos arrive in the real database, once each', async () => {
    await context.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    for (let attempt = 0; attempt < 10; attempt += 1) {
      await sendNow(page);
      await page.waitForTimeout(500);
      if (await page.locator('#entry-list li[data-status="synced"][data-photos-left="0"]').count() === 10) break;
    }
    assert.equal(await page.locator('#entry-list li[data-status="synced"][data-photos-left="0"]').count(), 10, 'the app shows all 10 as fully sent');
    assert.equal(await count('SELECT count(*)::int AS n FROM field_entries'), 10, 'exactly 10 entries in the database');
    assert.equal(await count('SELECT count(DISTINCT field_entry_client_id)::int AS n FROM field_entries'), 10, 'no duplicates');
    assert.equal(await count('SELECT count(*)::int AS n FROM field_entry_photos'), 10, 'exactly 10 photos');
    assert.equal(store.files.size, 10, 'and 10 stored files (no stray copies)');
    assert.equal(await count(`SELECT count(*)::int AS n FROM field_entries WHERE field_entry_recorded_by = ${adminId} AND field_entry_review_status = 'pending'`), 10, 'recorded by the signed-in person, waiting for review');
    assert.equal(await count('SELECT count(DISTINCT metric_value)::int AS n FROM field_entry_metrics'), 10, 'the 10 different numbers (1 to 10) all arrived');
    const sizes = [...store.files.values()].map((b) => b.length);
    assert.ok(sizes.every((n) => n > 1000 && n <= 200 * 1024), `photos were shrunk before sending (sizes: ${sizes.join(', ')})`);
    assert.ok([...store.files.values()].every((b) => b[0] === 0xff && b[1] === 0xd8), 'and they are real JPEGs');
  });
  // ---- adding a project or business from the phone, with no signal --------------------------------------------------------------
  await context.setOffline(true);
  await step('airplane mode: add a NEW business from the app, record an entry for it, and the server knows nothing yet', async () => {
    await page.reload(); await page.waitForSelector('h1');
    await goHome(page); await page.click('#go-new'); await page.click('a[href="#/add-project"]');
    await page.click('#np-save');
    assert.match(await page.locator('#np-error').innerText(), /Enter the name/, 'a name is required');
    await page.fill('#np-name', 'Gizo Shave Ice'); await page.click('#np-save');
    assert.match(await page.locator('#np-error').innerText(), /Choose the pillar/);
    await page.click('#np-pillars [data-np-pillar="job_creation"]'); await page.fill('#np-town', 'Gizo'); await page.click('#np-save');
    assert.match(await page.locator('#np-error').innerText(), /both the town and the province/);
    await page.fill('#np-province', 'Western'); await page.click('#np-save');
    await page.waitForSelector('#h-photos', { timeout: 8000 });                  // saved on the phone; the next step after the project is photos
    // Step back to check what was chosen: the new business itself (a temporary "local:" one until the server knows it), with its pillar.
    await page.click('[data-screen="photos"] [data-back]');
    // Screens draw after the address changes, so WAIT for the chosen state instead of reading it at once (a fixed read was flaky in CI).
    await page.waitForSelector('#project-list [aria-pressed="true"]', { timeout: 5000 });
    const chosen = page.locator('#project-list [aria-pressed="true"]');
    assert.match(await chosen.getAttribute('data-target'), /^local:[0-9a-f-]{36}$/, 'the new business is chosen for the next entry');
    assert.equal(await chosen.getAttribute('data-label'), 'Gizo Shave Ice');
    assert.equal(await chosen.getAttribute('data-pillar'), 'job_creation', 'the pillar chosen when adding it goes with it');
    await chosen.click();
    await page.click('#photos-next');
    // A business shows its three number boxes; leaving them empty records a visit.
    // Screens draw after the address changes, so WAIT for the numbers screen instead of reading it at once (an instant read was flaky in CI).
    await page.waitForSelector('#row-employees', { state: 'visible', timeout: 5000 });       // a business is asked for business numbers
    assert.equal(await page.locator('#row-people_served').isVisible(), false);
    await page.click('#numbers-form [type=submit]');
    await page.click('#save-entry'); await page.waitForSelector('#h-saved');
    await page.waitForFunction(() => document.querySelectorAll('#entry-list li').length === 11);
    assert.equal(await count(`SELECT count(*)::int AS n FROM projects WHERE project_name = 'Gizo Shave Ice'`), 0, 'nothing reached the server while offline');
    assert.equal(await count('SELECT count(*)::int AS n FROM field_entries'), 10);
  });

  await step('reconnect: the business is added FIRST (planned, no map position), then the entry arrives pointing at it, and the list shows the real one', async () => {
    await context.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    for (let attempt = 0; attempt < 10; attempt += 1) {
      await sendNow(page); await page.waitForTimeout(500);
      if (await count('SELECT count(*)::int AS n FROM field_entries') === 11) break;
    }
    assert.equal(await count('SELECT count(*)::int AS n FROM field_entries'), 11);
    const project = (await app.pool.query(`SELECT p.project_id, p.project_status, p.pillar_code, l.location_town, l.location_province, l.location_latitude FROM projects p JOIN locations l USING (location_id) WHERE project_name = 'Gizo Shave Ice'`)).rows;
    assert.equal(project.length, 1, 'exactly one, however many times the phone tried');
    assert.deepEqual([project[0].project_status, project[0].pillar_code, project[0].location_town, project[0].location_province, project[0].location_latitude], ['planned', 'job_creation', 'Gizo', 'Western', null]);
    assert.equal(await count(`SELECT count(*)::int AS n FROM field_entries WHERE project_id = ${project[0].project_id}`), 1, 'the entry belongs to the new business');
    await page.waitForFunction(() => !document.querySelector('#project-list [data-target^="local:"]'), null, { timeout: 8000 });
    assert.ok(await page.locator(`#project-list [data-target="business:${project[0].project_id}"]`).count(), 'the list now holds the real business, not the temporary one');
    // asking again with the same name, from the same phone, must not make a second one
    await goHome(page); await page.click('#go-new'); await page.click('a[href="#/add-project"]');
    await page.fill('#np-name', 'GIZO SHAVE ICE'); await page.click('#np-pillars [data-np-pillar="job_creation"]'); await page.click('#np-save');
    await page.waitForSelector('#h-photos', { timeout: 8000 });
    for (let attempt = 0; attempt < 6; attempt += 1) { await sendNow(page); await page.waitForTimeout(400); }
    // Online, it reached the server at once, and the choice must carry over to the real business instead of being forgotten.
    await page.evaluate(() => { window.location.hash = '#/project'; });
    await page.waitForFunction((id) => document.querySelector(`#project-list [data-target="business:${id}"]`)?.getAttribute('aria-pressed') === 'true', project[0].project_id, { timeout: 8000 });
    assert.equal(await count(`SELECT count(*)::int AS n FROM projects WHERE lower(project_name) = 'gizo shave ice'`), 1, 'the same name, even in capitals, is the same business');
  });

  // ---- not signed in: the app says so clearly, instead of showing an empty list -------------------------------------------------------
  await step('not signed in: a clear notice with a Sign In link at the top, and the entries stay safe on the phone', async () => {
    await context.clearCookies();
    await page.reload(); await page.waitForSelector('h1');
    await page.waitForSelector('#signin-notice:not([hidden])', { timeout: 8000 });
    const notice = await page.locator('#signin-notice').innerText();
    assert.match(notice, /not signed in/); assert.match(notice, /Home Screen app keeps its own sign-in/);
    assert.equal(await page.locator('#signin-notice a').getAttribute('href'), '/login?next=/field/');
    assert.ok(await page.locator('#entry-list li').count() >= 11, 'the saved entries are still listed');
  });
  await context.close();
  console.log('\nAll real-server field checks passed.');
} finally {
  await browser.close();
  await app.close();
}
