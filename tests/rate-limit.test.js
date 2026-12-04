// tests/rate-limit.test.js: the request limits (src/lib/rate-limit.js, RATE_LIMITS in src/createApp.js).
// Strict about behaviour: a limit trips after N requests and opens again after its window; it is shared by every server (it lives in
// PostgreSQL); a forged X-Forwarded-For cannot dodge it; two different visitors behind the load balancer are NOT lumped together; the
// stored key is a hash, never an address; and a phone flushing a day's queue (10 entries with photos, each possibly sent twice) is never
// limited. Loose about wording: only status codes, headers and the database are checked.
// Needs TEST_DATABASE_URL (this test wipes that database). The unit tests at the top run without it.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { startApp, browser, ADMIN } = require('./helpers');
const { createApp, RATE_LIMITS } = require('../src/createApp');
const { createPgLoginLimiter, trustProxySetting } = require('../src/lib/rate-limit');
const { memoryStore } = require('../src/lib/photo-store');

const skip = process.env.TEST_DATABASE_URL ? false : 'TEST_DATABASE_URL is not set';
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
const ALB = '10.0.1.25';                        // the load balancer's private address, as nginx appends it

/** A sign-in attempt "through the load balancer": nginx (127.0.0.1) passes on X-Forwarded-For = <whatever the visitor sent>, <visitor>, <ALB>. */
const loginFrom = (base, xff) => fetch(`${base}/login`, {
  method: 'POST', redirect: 'manual',
  headers: { 'content-type': 'application/x-www-form-urlencoded', 'x-forwarded-for': xff },
  body: new URLSearchParams({ user_email: 'nobody@example.com', user_password: 'wrong-password' }),
}).then(async (res) => { await res.text(); return res; });

// ------------------------------------------------------------------------------------------------------------------ the rules on their own
test('trust proxy: by default only our own hops (loopback, private ranges) are trusted, and "true" (trust the visitor) is refused', () => {
  assert.equal(trustProxySetting({}), 'loopback, linklocal, uniquelocal');
  assert.equal(trustProxySetting({ TRUST_PROXY: 'true' }), 'loopback, linklocal, uniquelocal');
  assert.equal(trustProxySetting({ TRUST_PROXY: '2' }), 2);
  assert.equal(trustProxySetting({ TRUST_PROXY: '10.20.0.0/16' }), '10.20.0.0/16');
});

test('the field limit is generous enough for a phone flushing a whole day', () => {
  // 10 entries, each with up to 20 photos (MAX_PHOTOS_PER_ENTRY), everything sent twice, plus the lookups: far under the limit.
  assert.ok(RATE_LIMITS.field.max >= 2 * 10 * (1 + 20) + 10);
  assert.ok(RATE_LIMITS.auth.max < RATE_LIMITS.inquiry.max * 10 && RATE_LIMITS.auth.max <= 50, 'sign-in stays strict');
});

// ------------------------------------------------------------------------------------------------------------------ through the real app
let app;
before(async () => {
  if (skip) return;
  app = await startApp({ photoStore: memoryStore(), rateLimits: { auth: { max: 3, windowMs: 2000 }, admin: { max: 4 } } });
});
after(async () => { if (app) await app.close(); });

test('the sign-in limit trips after N requests with a 429 and Retry-After, then opens again after its window', { skip }, async () => {
  const who = '203.0.113.10';
  for (let i = 1; i <= 3; i += 1) assert.equal((await loginFrom(app.base, `${who}, ${ALB}`)).status, 302, `attempt ${i} is answered normally`);
  const limited = await loginFrom(app.base, `${who}, ${ALB}`);
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get('retry-after')) >= 1, 'it says when to come back');
  await sleep(2100);
  assert.equal((await loginFrom(app.base, `${who}, ${ALB}`)).status, 302, 'the window ended, so the visitor may try again');
});

test('a forged X-Forwarded-For cannot dodge the limit: only the address the load balancer saw counts', { skip }, async () => {
  const real = '203.0.113.20';
  const forged = () => `198.51.100.${crypto.randomInt(1, 254)}`;
  for (let i = 0; i < 3; i += 1) assert.equal((await loginFrom(app.base, `${forged()}, ${real}, ${ALB}`)).status, 302);
  assert.equal((await loginFrom(app.base, `${forged()}, ${real}, ${ALB}`)).status, 429, 'a new made-up address in front changes nothing');
  assert.equal((await loginFrom(app.base, `10.9.9.9, ${real}, ${ALB}`)).status, 429, 'nor does a made-up private address');
});

test('two visitors behind the same load balancer get separate limits (the old "trust one hop" setting lumped everyone together)', { skip }, async () => {
  for (let i = 0; i < 4; i += 1) await loginFrom(app.base, `203.0.113.30, ${ALB}`);
  assert.equal((await loginFrom(app.base, `203.0.113.30, ${ALB}`)).status, 429);
  assert.equal((await loginFrom(app.base, `203.0.113.31, ${ALB}`)).status, 302, 'a different visitor is not blocked by the first one');
});

test('the limit is shared by every server: hits on two app instances add up, and only a hash is stored', { skip }, async () => {
  // A second instance on the same database, like the second server in the other Availability Zone.
  const second = createApp({ pool: app.pool, env: { SESSION_SECRET: 'test-secret', MFA_REQUIRED: 'false' }, rateLimits: { auth: { max: 3, windowMs: 60_000 } } });
  const server = await new Promise((resolve) => { const s = second.listen(0, () => resolve(s)); });
  try {
    const secondBase = `http://127.0.0.1:${server.address().port}`;
    const who = `203.0.113.40, ${ALB}`;
    assert.equal((await loginFrom(app.base, who)).status, 302);
    assert.equal((await loginFrom(secondBase, who)).status, 302);
    assert.equal((await loginFrom(app.base, who)).status, 302);
    assert.equal((await loginFrom(secondBase, who)).status, 429, 'the fourth request is refused even though this server saw only one before');
  } finally { server.close(); }
  const keys = (await app.pool.query('SELECT rl_key FROM rate_limits')).rows.map((r) => r.rl_key);
  assert.ok(keys.length > 0);
  assert.ok(keys.every((k) => !/203\.0\.113|10\.0\.1\.25|::ffff/.test(k)), 'no address is stored, only an HMAC');
});

test('the wrong-password lockout in PostgreSQL is shared by every server, and a success clears it', { skip }, async () => {
  const a = createPgLoginLimiter(app.pool, { max: 3, windowMs: 60_000, secret: 'test-secret' });
  const b = createPgLoginLimiter(app.pool, { max: 3, windowMs: 60_000, secret: 'test-secret' });   // "another server"
  const key = '203.0.113.50|someone@example.com';
  await a.fail(key); await b.fail(key);
  assert.equal(await a.blocked(key), false);
  await a.fail(key);
  assert.equal(await b.blocked(key), true, 'three failures, counted on two servers, lock it');
  await b.clear(key);
  assert.equal(await a.blocked(key), false);
  assert.ok((await app.pool.query('SELECT rl_key FROM rate_limits')).rows.every((r) => !r.rl_key.includes('someone@example.com')));
});

test('if the rate_limits table is missing (a migration not run yet on AWS), sign-in still works: the limits fail open', { skip }, async () => {
  await app.pool.query('ALTER TABLE rate_limits RENAME TO rate_limits_away');
  const quiet = console.error; console.error = () => {};
  try {
    assert.equal((await loginFrom(app.base, `203.0.113.60, ${ALB}`)).status, 302);
    const lock = createPgLoginLimiter(app.pool, { max: 1, secret: 'x' });
    await lock.fail('k'); assert.equal(await lock.blocked('k'), false);
  } finally {
    console.error = quiet;
    await app.pool.query('ALTER TABLE rate_limits_away RENAME TO rate_limits');
  }
});

test('staff saves are limited per person with a 429; reading pages is never counted', { skip }, async () => {
  const staff = browser(app.base);
  assert.equal((await staff.login(ADMIN.email, ADMIN.password)).status, 302);
  for (let i = 0; i < 10; i += 1) assert.equal((await staff.get('/admin')).status, 200, 'GETs are free');
  const statuses = [];
  for (let i = 0; i < 5; i += 1) statuses.push((await staff.submit('/admin/users', '/admin/users/999999/reset-mfa', {})).status);
  assert.ok(statuses.slice(0, 4).every((s) => s !== 429), JSON.stringify(statuses));
  assert.equal(statuses[4], 429, 'the fifth save in the window is refused');
});

test('field sync: a phone sending 10 entries with 3 photos each, everything twice, is never limited, and nothing is lost or doubled', { skip }, async () => {
  const projectId = (await app.pool.query(`INSERT INTO projects (pillar_code, project_name, project_status) VALUES ('education', 'Limit Test School', 'active') RETURNING project_id`)).rows[0].project_id;
  const phone = browser(app.base); await phone.login();
  const cookie = () => [...phone.jar].map(([k, v]) => `${k}=${v}`).join('; ');
  const csrf = (await (await fetch(`${app.base}/api/field/lookups`, { headers: { cookie: cookie() } })).json()).csrf;
  const send = (method, path, body, type) => fetch(`${app.base}${path}`, { method, headers: { cookie: cookie(), 'x-csrf-token': csrf, 'content-type': type }, body })
    .then(async (res) => { await res.text(); return res.status; });
  const entries = Array.from({ length: 10 }, () => ({
    client_id: crypto.randomUUID(), target: `project:${projectId}`, entry_type: 'visit', entry_date: new Date().toISOString().slice(0, 10),
    location: null, location_missing: true, metrics: {}, note: 'Queued offline.', consent: { recorded: true, names: 'Mary', includes_child: false, guardian_consent: false },
    photo_count: 3, recorded_at: new Date().toISOString(),
  }));
  const before = (await app.pool.query('SELECT count(*)::int AS n FROM field_entries')).rows[0].n;
  const statuses = [];
  for (const entry of entries) {
    statuses.push(await send('POST', '/api/field/entries', JSON.stringify(entry), 'application/json'));
    statuses.push(await send('POST', '/api/field/entries', JSON.stringify(entry), 'application/json'));     // the retry after a dropped signal
    for (let p = 0; p < 3; p += 1) {
      const photoId = crypto.randomUUID(); const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), crypto.randomBytes(2000)]);
      statuses.push(await send('PUT', `/api/field/entries/${entry.client_id}/photos/${photoId}`, jpeg, 'image/jpeg'));
      statuses.push(await send('PUT', `/api/field/entries/${entry.client_id}/photos/${photoId}`, jpeg, 'image/jpeg'));
    }
  }
  assert.equal(statuses.length, 80);
  assert.ok(!statuses.includes(429), 'never rate limited');
  assert.ok(statuses.every((s) => s === 200 || s === 201), JSON.stringify(statuses.filter((s) => s !== 200 && s !== 201)));
  assert.equal((await app.pool.query('SELECT count(*)::int AS n FROM field_entries')).rows[0].n - before, 10, 'exactly 10 entries');
  assert.equal((await app.pool.query('SELECT count(*)::int AS n FROM field_entry_photos p JOIN field_entries e USING (field_entry_id) WHERE e.project_id = $1', [projectId])).rows[0].n, 30, 'exactly 30 photos');
});

test('when the field limit IS reached the phone gets JSON it can retry, not a web page', { skip }, async () => {
  const tight = await startApp({ rateLimits: { field: { max: 2 } } });
  try {
    const phone = browser(tight.base); await phone.login();
    const cookie = [...phone.jar].map(([k, v]) => `${k}=${v}`).join('; ');
    for (let i = 0; i < 2; i += 1) assert.equal((await fetch(`${tight.base}/api/field/lookups`, { headers: { cookie } })).status, 200);
    const res = await fetch(`${tight.base}/api/field/lookups`, { headers: { cookie } });
    assert.equal(res.status, 429); assert.match(res.headers.get('content-type'), /json/);
    assert.ok((await res.json()).error);
  } finally { await tight.close(); }
});
