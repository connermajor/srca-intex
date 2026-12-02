// tests/field/real-server.e2e.mjs: the client's acceptance test against the REAL server and a REAL database (not the stand-in):
//   sign in, put the phone in airplane mode, record 10 entries with photos, reconnect, and count what is in the database.
//
// Run:  TEST_DATABASE_URL=postgres://... npm run test:field:real   (wipes that database; needs Google Chrome or Edge)
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { chromium } from 'playwright-core';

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
    await page.waitForFunction(() => document.querySelectorAll('#target option').length > 1);
  });

  await context.setOffline(true);                            // airplane mode

  await page.evaluate(async () => {
    const canvas = document.createElement('canvas'); canvas.width = 3000; canvas.height = 2000;
    const ctx = canvas.getContext('2d'); const img = ctx.createImageData(3000, 2000);
    for (let i = 0; i < img.data.length; i += 4) { const v = (Math.random() * 255) | 0; img.data[i] = v; img.data[i + 1] = 255 - v; img.data[i + 2] = (i / 4000) & 255; img.data[i + 3] = 255; }
    ctx.putImageData(img, 0, 0);
    window.__bigPhoto = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.95));
  });

  await step('airplane mode: 10 entries with photos are saved on the phone; the server has seen none', async () => {
    for (let i = 1; i <= 10; i += 1) {
      await page.selectOption('#target', `project:${projectId}`);
      await page.selectOption('#pillar', 'education');
      await page.selectOption('#entry-type', 'people_served');
      await page.fill('#people_served', String(i));
      await page.evaluate(() => {
        const input = document.getElementById('photos'); const dt = new DataTransfer();
        dt.items.add(new File([window.__bigPhoto], 'photo.jpg', { type: 'image/jpeg' }));
        input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
      });
      await page.waitForSelector('#photo-list li');
      await page.check('#consent'); await page.fill('#consent-names', 'Mary and John');
      await page.click('button[type=submit]');
      await page.waitForFunction((n) => document.querySelectorAll('#entry-list li').length === n, i);
      assert.equal(await page.locator('#form-error').innerText(), '');
    }
    assert.equal(await count('SELECT count(*)::int AS n FROM field_entries'), 0, 'nothing reached the database while offline');
  });

  await step('reconnect: all 10 entries and 10 photos arrive in the real database, once each', async () => {
    await context.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    for (let attempt = 0; attempt < 10; attempt += 1) {
      await page.click('#send-now');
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
  await context.close();
  console.log('\nAll real-server field checks passed.');
} finally {
  await browser.close();
  await app.close();
}
