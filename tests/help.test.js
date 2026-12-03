// tests/help.test.js: the staff Help page (/admin/help) with the how-to video.
// What matters: signed-out visitors are sent to sign in; any signed-in role can watch; the video never autoplays, loads nothing
// until Play (preload="none"), has a poster and an English captions track that is on by default; the transcript is on the page.
// Wording and layout are not checked (see CLAUDE.md). Needs TEST_DATABASE_URL (this test wipes that database). Skipped otherwise.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const { startApp, browser, attr } = require('./helpers');
const { transcript } = require('../src/lib/help-video');

const skip = process.env.TEST_DATABASE_URL ? false : 'TEST_DATABASE_URL is not set';
let app;

before(async () => {
  if (skip) return;
  app = await startApp();
  await app.pool.query(`INSERT INTO users (user_email, user_password, user_first_name, user_last_name, user_role) VALUES ('viewer@help.test', $1, 'Test', 'Viewer', 'viewer')`,
    [bcrypt.hashSync('Help-test-pw-1', 4)]);
});
after(async () => { if (app) await app.close(); });

test('signed-out visitors are sent to sign in', { skip }, async () => {
  const res = await browser(app.base).get('/admin/help');
  assert.equal(res.status, 302);
  assert.match(res.location, /\/login/);
});

test('a viewer can watch: no autoplay, preload none, a poster, and English captions on by default', { skip }, async () => {
  const b = browser(app.base);
  await b.login('viewer@help.test', 'Help-test-pw-1');
  const res = await b.get('/admin/help');
  assert.equal(res.status, 200);
  assert.notEqual(attr(res.text, 'data-help-video'), null, 'the video block is on the page');
  const video = res.text.match(/<video\b[^>]*>/)[0];
  assert.match(video, /\scontrols[\s>]/);
  assert.match(video, /preload="none"/);
  assert.match(video, /poster="[^"]+"/);
  assert.doesNotMatch(video, /autoplay/i, 'the video must never start on its own');
  const track = res.text.match(/<track\b[^>]*>/)[0];
  assert.match(track, /kind="captions"/);
  assert.match(track, /srclang="en"/);
  assert.match(track, /\sdefault[\s>]/);
  assert.equal(Number(attr(res.text, 'data-chapters')), transcript().length, 'every chapter of the transcript is printed');
  assert.ok(transcript().length > 0);
});

test('the Help page is linked from the sidebar and the dashboard', { skip }, async () => {
  const b = browser(app.base);
  await b.login();
  const res = await b.get('/admin');
  assert.ok((res.text.match(/href="\/admin\/help"/g) || []).length >= 2);
});
