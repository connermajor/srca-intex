// tests/field/offline.e2e.mjs: proves the client's acceptance test, in a real browser:
//   "record 10 entries with photos in airplane mode, reconnect, and see all of them with nothing lost or duplicated"
// plus the two speed rules for in-country pages: under 1 MB on first load, readable within 5 seconds on slow 3G.
//
// Run:  npm run test:field        (needs Google Chrome or Microsoft Edge installed; it drives it with playwright-core)
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { startStub } from './stub-server.mjs';
import { waitForProjects, recordEntry, sendNow, makeBigPhoto } from './ui.mjs';

const stub = await startStub();
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || 'chrome', headless: true }).catch(() => chromium.launch({ channel: 'msedge', headless: true }));
const results = [];
const step = async (name, fn) => { await fn(); results.push(name); console.log(`ok  ${name}`); };

try {
  // ------------------------------------------------------------------------------------------------
  // Part 1: the 10-entries-in-airplane-mode test, with a flaky connection on the way back.
  // ------------------------------------------------------------------------------------------------
  const context = await browser.newContext({ permissions: ['geolocation'], geolocation: { latitude: -9.4333, longitude: 159.95 } });
  const page = await context.newPage();
  page.on('pageerror', (e) => { throw e; });

  await step('first visit online: app loads, the project list is saved on the phone', async () => {
    await page.goto(`${stub.base}/field/`);
    await page.waitForFunction(() => navigator.serviceWorker.controller || false, null, { timeout: 10000 }).catch(async () => {
      await page.reload();                                   // the first load is not controlled until the worker claims the page
      await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 10000 });
    });
    await waitForProjects(page);
  });

  await context.setOffline(true);                            // airplane mode

  await step('airplane mode: reloading still opens the app and shows the saved project list', async () => {
    await page.reload();
    await page.waitForSelector('h1');
    assert.match(await page.locator('h1').innerText(), /field/i, 'the app opens with its heading');
    await waitForProjects(page);
    assert.equal(await page.getAttribute('#net-status', 'data-online'), 'false', 'the header shows Offline');
  });

  await makeBigPhoto(page);
  const bigBytes = await page.evaluate(() => window.__bigPhoto.size);
  assert.ok(bigBytes > 1_000_000, `test photo should be large (was ${bigBytes} bytes)`);

  await step('airplane mode: 10 entries with photos are saved on the phone, photos shrunk below 200 KB', async () => {
    for (let i = 1; i <= 10; i += 1) {
      await recordEntry(page, { target: 'project:1', metrics: { people_served: i }, photo: true, consentNames: 'Mary and John' });
      await page.waitForFunction((n) => document.querySelectorAll('#entry-list li').length === n, i);
    }
    const stored = await page.evaluate(async () => {
      const db = await new Promise((r) => { const q = indexedDB.open('srca-field'); q.onsuccess = () => r(q.result); });
      const all = (s) => new Promise((r) => { const q = db.transaction(s).objectStore(s).getAll(); q.onsuccess = () => r(q.result); });
      return { entries: (await all('entries')).length, photos: (await all('photos')).map((p) => p.size) };
    });
    assert.equal(stored.entries, 10);
    assert.equal(stored.photos.length, 10);
    assert.ok(Math.max(...stored.photos) <= 200 * 1024, `largest stored photo was ${Math.max(...stored.photos)} bytes`);
    assert.equal(stub.state.entries.size, 0, 'nothing reached the server while offline');
  });

  await step('reconnect with a flaky server (3 answers lost after saving): all 10 arrive once, with their photos', async () => {
    stub.state.dropResponses = 3;                            // server saves the entry, then the connection is cut: the phone must retry
    await context.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    // The first run stops at the first lost answer; later runs (button or the 30 s timer) finish the job. Press the button like staff would.
    for (let attempt = 0; attempt < 8; attempt += 1) {
      await sendNow(page);
      await page.waitForTimeout(400);
      const left = await page.locator('#entry-list li:not([data-status="synced"]), #entry-list li:not([data-photos-left="0"])').count();
      if (left === 0) break;
    }
    assert.equal(await page.locator('#entry-list li[data-status="synced"][data-photos-left="0"]').count(), 10, 'all 10 show as fully sent');
    assert.equal(stub.state.entries.size, 10, 'exactly 10 distinct entries on the server (no duplicates)');
    assert.equal(stub.state.photos.size, 10, 'exactly 10 photos on the server');
    assert.ok(stub.state.posts > 10, `retries happened (server saw ${stub.state.posts} POSTs for 10 entries)`);
    const ids = [...stub.state.entries.values()].map((e) => e.client_id);
    assert.equal(new Set(ids).size, 10);
    // No type or pillar question: a people count on a project makes a "people_served" entry, and the pillar is the project's own.
    for (const e of stub.state.entries.values()) {
      assert.equal(e.entry_type, 'people_served'); assert.equal(e.pillar, 'basic_human_needs');
      assert.equal(e.consent.recorded, true, 'photos still need consent');
    }
  });

  // ------------------------------------------------------------------------------------------------
  // Part 2: speed rules, measured on a COLD load (nothing cached) under Chrome's "Slow 3G" settings.
  // ------------------------------------------------------------------------------------------------

  await step('Send Now shows it is working: the button says Sending (and its icon spins), then a clear result appears', async () => {
    await page.evaluate(() => { window.location.hash = '#/sync'; });
    await page.click('#send-now');
    assert.equal(await page.locator('#send-now').getAttribute('aria-busy'), 'true', 'the button is marked busy straight after the tap');
    assert.match(await page.locator('#send-label').innerText(), /Sending/i, 'and its words change to Sending');
    assert.equal(await page.locator('#send-now').isDisabled(), true, 'and it cannot be pressed twice');
    await page.waitForFunction(() => document.querySelector('#send-now').getAttribute('aria-busy') === 'false', null, { timeout: 8000 });
    assert.match(await page.locator('#send-label').innerText(), /Send Now/i, 'it goes back to Send Now');
    assert.match(await page.locator('#sync-line').innerText(), /Nothing was waiting|Done\. Sent/i, 'and a result is written for the person to read');
  });
  await context.close();
  await step('cold load on slow 3G: under 1 MB and readable within 5 seconds', async () => {
    const cold = await browser.newContext(); const coldPage = await cold.newPage();
    const cdp = await cold.newCDPSession(coldPage);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 400, downloadThroughput: (400 * 1024) / 8, uploadThroughput: (400 * 1024) / 8 });
    let bytes = 0; cdp.on('Network.loadingFinished', (e) => { bytes += e.encodedDataLength; });
    const started = Date.now();
    await coldPage.goto(`${stub.base}/field/`, { waitUntil: 'commit' });
    await coldPage.waitForSelector('h1', { timeout: 10000 });
    await coldPage.waitForSelector('#go-new');                // the home screen's buttons are on screen
    const readableMs = Date.now() - started;
    await coldPage.waitForLoadState('load');
    await coldPage.waitForFunction(() => document.body.dataset.current === 'home');   // the script has run
    const fullyLoadedMs = Date.now() - started;
    console.log(`    slow 3G cold load: readable in ${readableMs} ms, scripts running in ${fullyLoadedMs} ms, ${(bytes / 1024).toFixed(1)} KB transferred`);
    assert.ok(fullyLoadedMs < 5000, `scripts running in ${fullyLoadedMs} ms`);
    assert.ok(readableMs < 5000, `readable in ${readableMs} ms`);
    assert.ok(bytes < 1024 * 1024, `${bytes} bytes transferred`);
    await cold.close();
  });

  // ------------------------------------------------------------------------------------------------
  // Part 3: a session that expired. The entry must stay safe on the phone and a working sign-in link must appear.
  // ------------------------------------------------------------------------------------------------
  await step('expired session: the entry stays queued and a Sign In link back to the field app appears', async () => {
    const ctx3 = await browser.newContext(); const p3 = await ctx3.newPage();
    await p3.goto(`${stub.base}/field/`);
    await waitForProjects(p3);
    stub.state.signedOut = true;
    await recordEntry(p3, { target: 'project:1' });
    await p3.evaluate(() => { window.location.hash = '#/sync'; });
    await p3.waitForSelector('#signin-link:not([hidden])', { timeout: 8000 });
    assert.equal(await p3.getAttribute('#signin-link', 'href'), '/login?next=/field/');
    assert.match(await p3.locator('#sync-line').innerText(), /sign in again/i);
    assert.equal(await p3.getAttribute('#sync-count', 'data-waiting'), '1', 'the entry is still waiting on the phone');
    stub.state.signedOut = false;
    await ctx3.close();
  });

  console.log(`\n${results.length} field-app checks passed`);
} catch (err) {
  console.error('\nFAILED:', err.message);
  process.exitCode = 1;
} finally {
  await browser.close();
  await stub.close();
}
