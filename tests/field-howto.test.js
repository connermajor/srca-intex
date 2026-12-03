// =====================================================================================================
// tests/field-howto.test.js: the field app how-to video stays OUT of the field app.
// The field app must load in under 1 MB on slow 3G (the brief), so the video lives on its own page (/field-help) and the app
// only links to it. These checks fail loudly if someone puts the video into the app shell, the service worker's saved files,
// or the app's scripts, or drops the captions. The page itself is checked with the real app when TEST_DATABASE_URL is set.
// =====================================================================================================
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { startApp, browser, attr } = require('./helpers');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const FIELD_FILES = fs.readdirSync(path.join(root, 'public', 'field')).filter((f) => /\.(html|js|css|webmanifest)$/.test(f));

test('no field app file (page, scripts, styles, service worker, manifest) loads or caches the video', () => {
  for (const file of FIELD_FILES) {
    const text = read(`public/field/${file}`);
    assert.doesNotMatch(text, /\.mp4|\.vtt|\/video\/|<video|<source/i, `public/field/${file} must not reference the video`);
  }
  // The service worker's saved list (SHELL) holds only /field/ paths.
  const shell = read('public/field/sw.js').match(/const SHELL = \[([\s\S]*?)\];/)[1].match(/'[^']+'/g).map((s) => s.slice(1, -1));
  assert.ok(shell.length > 0);
  for (const p of shell) assert.ok(p.startsWith('/field/'), `${p} is outside /field/`);
});

test('the field app links to the how-to page, which is outside /field/ (so the service worker never handles it)', () => {
  const html = read('public/field/index.html');
  const link = html.match(/<a [^>]*data-howto-link[^>]*>/);
  assert.ok(link, 'the home screen has the how-to link');
  const href = link[0].match(/href="([^"]+)"/)[1];
  assert.equal(href, '/field-help');
  assert.ok(!href.startsWith('/field/'));
});

test('the video files are small enough for the page and the captions file is valid WebVTT', () => {
  const bytes = fs.statSync(path.join(root, 'public', 'video', 'field-howto.mp4')).size;
  assert.ok(bytes < 6 * 1024 * 1024, `video is ${bytes} bytes`);
  const vtt = read('public/video/field-howto.vtt');
  assert.match(vtt, /^WEBVTT\r?\n/);
  assert.ok((vtt.match(/-->/g) || []).length >= 10, 'has caption cues');
  assert.doesNotMatch(vtt.replace(/&amp;|&lt;|&gt;/g, ''), /&/, 'a bare & breaks WebVTT');
});

test('/field-help: video waits for a tap (preload none), captions track on by default, transcript and size shown', { skip: !process.env.TEST_DATABASE_URL && 'set TEST_DATABASE_URL to run' }, async () => {
  const app = await startApp();
  try {
    const res = await browser(app.base).get('/field-help');
    assert.equal(res.status, 200);
    const video = res.text.match(/<video[\s\S]*?<\/video>/);
    assert.ok(video, 'the page has a video');
    assert.match(video[0], /preload="none"/);
    assert.match(video[0], /poster="\/video\/field-howto-poster\.jpg"/);
    assert.doesNotMatch(video[0], /autoplay/);
    const track = video[0].match(/<track [^>]*>/);
    assert.ok(track, 'the video has a captions track');
    assert.match(track[0], /kind="captions"/); assert.match(track[0], /srclang="en"/); assert.match(track[0], /\bdefault\b/);
    assert.equal(Number(attr(res.text, 'data-video-bytes')), fs.statSync(path.join(root, 'public', 'video', 'field-howto.mp4')).size);
    assert.ok(Number(attr(res.text, 'data-transcript-steps')) >= 10, 'the transcript has every chapter');
    // The files the page points at are served.
    const b = browser(app.base);
    for (const p of ['/video/field-howto.vtt', '/video/field-howto-poster.jpg']) assert.equal((await b.get(p)).status, 200, p);
  } finally { await app.close(); }
});
