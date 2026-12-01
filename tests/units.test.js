// Small tests that need no database: validation, text formatting and the database settings.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { validateForm, isWebUrl } = require('../src/lib/validate');
const { renderBody, escapeHtml, clip } = require('../src/lib/format');
const { buildPoolConfig } = require('../src/db');
const { TABLES } = require('../src/lib/tables');
const { createLoginLimiter } = require('../src/middleware');
const totp = require('../src/lib/totp');
const secretbox = require('../src/lib/secretbox');
const { createFxClient } = require('../src/lib/fx');

test('only http and https web addresses are accepted', () => {
  assert.equal(isWebUrl('https://kahoot.com/'), true);
  for (const bad of ['javascript:alert(1)', 'ftp://x.com', 'kahoot.com', '', 'data:text/html,hi']) assert.equal(isWebUrl(bad), false, bad);
});

test('validateForm trims, lowercases emails, enforces limits and keeps a blank password on edit', () => {
  const f = TABLES.users.fields;
  const ok = validateForm(f, { user_first_name: ' A ', user_last_name: 'B', user_email: ' X@Y.COM ', user_password: 'longenough', user_role: 'viewer' });
  assert.deepEqual(ok.errors, {}); assert.equal(ok.values.user_email, 'x@y.com'); assert.equal(ok.values.user_first_name, 'A');
  assert.match(validateForm(f, { user_first_name: 'A', user_last_name: 'B', user_email: 'bad', user_password: 'longenough', user_role: 'viewer' }).errors.user_email, /valid email/);
  assert.match(validateForm(f, { user_first_name: 'A'.repeat(61), user_last_name: 'B', user_email: 'a@b.co', user_password: 'longenough', user_role: 'viewer' }).errors.user_first_name, /60 characters/);
  const edit = validateForm(f, { user_first_name: 'A', user_last_name: 'B', user_email: 'a@b.co', user_password: '', user_role: 'viewer' }, true);
  assert.deepEqual(edit.errors, {}); assert.equal('user_password' in edit.values, false);
});

test('article text is escaped before it becomes HTML', () => {
  assert.equal(escapeHtml(`<a href="x">&'`), '&lt;a href=&quot;x&quot;&gt;&amp;&#39;');
  assert.equal(renderBody('## Hi <b>\nText\n\n- a\n- b'), '<h2>Hi &lt;b&gt;</h2>\n<p>Text</p>\n<ul><li>a</li><li>b</li></ul>'.replace('\n<p>Text</p>', '\n<p>Text</p>'));
  assert.equal(clip('abcdefghij', 5), 'abcd…');
});

test('database settings: IS 404 style variables, DATABASE_URL, and TLS defaults', () => {
  const local = buildPoolConfig({ DATABASE_HOST: 'localhost', DATABASE_NAME: 'x', DATABASE_USER: 'u', DATABASE_PASSWORD: 'p' });
  assert.equal(local.ssl, false); assert.equal(local.port, 5432);
  const aws = buildPoolConfig({ DATABASE_HOST: 'mydb.cluster.us-west-2.rds.amazonaws.com', DATABASE_PORT: '5433', DATABASE_NAME: 'x', DATABASE_USER: 'u', DATABASE_PASSWORD: 'p' });
  assert.deepEqual(aws.ssl, { rejectUnauthorized: false }); assert.equal(aws.port, 5433);
  const strict = buildPoolConfig({ DATABASE_HOST: 'db.example.com', DATABASE_TLS_MODE: 'verify-full', DATABASE_NAME: 'x', DATABASE_USER: 'u', DATABASE_PASSWORD: 'p' });
  assert.equal(strict.ssl.rejectUnauthorized, true); assert.match(strict.ssl.ca, /BEGIN CERTIFICATE/);
  assert.equal(buildPoolConfig({ DATABASE_URL: 'postgres://u:p@localhost:5432/d' }).ssl, false);
  assert.throws(() => buildPoolConfig({ DATABASE_HOST: 'h', DATABASE_TLS_MODE: 'maybe' }), /DATABASE_TLS_MODE/);
});

test('connection strings: POSTGRES_URL fallback, sslmode comes only from our setting, small pools on Vercel', () => {
  const neon = buildPoolConfig({ DATABASE_URL: 'postgres://u:p@ep-cool-123-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require' });
  assert.deepEqual(neon.ssl, { rejectUnauthorized: false });
  assert.doesNotMatch(neon.connectionString, /sslmode/, 'the URL no longer decides encryption');
  assert.match(neon.connectionString, /channel_binding=require/, 'other URL options are kept');
  const viaVercel = buildPoolConfig({ POSTGRES_URL: 'postgres://postgres.abc:p@aws-0-us-east-1.pooler.supabase.com:6543/postgres' });
  assert.deepEqual(viaVercel.ssl, { rejectUnauthorized: false }); assert.match(viaVercel.connectionString, /:6543\/postgres$/);
  assert.equal(buildPoolConfig({ DATABASE_URL: 'postgres://u:p@localhost/d' }).max, 10);
  assert.equal(buildPoolConfig({ DATABASE_URL: 'postgres://u:p@localhost/d', VERCEL: '1' }).max, 3);
  assert.equal(buildPoolConfig({ DATABASE_URL: 'postgres://a:b@localhost/x', POSTGRES_URL: 'postgres://c:d@elsewhere/y' }).connectionString.includes('localhost'), true, 'DATABASE_URL wins');
});

test('the login limiter blocks after the limit and forgets after the window', () => {
  const l = createLoginLimiter({ max: 2, windowMs: 1000 });
  l.fail('k', 0); assert.equal(l.blocked('k', 1), false); l.fail('k', 2); assert.equal(l.blocked('k', 3), true);
  assert.equal(l.blocked('k', 5000), false); assert.equal(l.blocked('other', 3), false);
});

test('one-time codes match the official RFC 6238 test values', () => {
  // RFC 6238 appendix B uses the secret "12345678901234567890" (SHA-1). Its table lists 8-digit codes; ours are the last 6 digits.
  const secret = totp.base32Encode(Buffer.from('12345678901234567890'));
  const expected = [[59, '287082'], [1111111109, '081804'], [1111111111, '050471'], [1234567890, '005924'], [2000000000, '279037'], [20000000000, '353130']];
  for (const [seconds, code] of expected) assert.equal(totp.totp(secret, seconds * 1000), code, `time ${seconds}`);
  assert.equal(totp.base32Decode(secret).toString(), '12345678901234567890', 'base32 round trip');
});

test('code checking: allows one step of clock drift, refuses a reused or old code, refuses junk', () => {
  const secret = totp.generateSecret();
  const now = 1_700_000_000_000;
  const code = totp.totp(secret, now);
  const step = totp.verifyTotp(secret, code, { timeMs: now });
  assert.equal(step, totp.stepAt(now));
  assert.equal(totp.verifyTotp(secret, code, { timeMs: now + 30000 }), step, 'still accepted one step later (slow typing / phone clock)');
  assert.equal(totp.verifyTotp(secret, code, { timeMs: now + 90000 }), null, 'refused when too old');
  assert.equal(totp.verifyTotp(secret, code, { timeMs: now, lastStep: step }), null, 'the same code cannot be used twice');
  for (const junk of ['', 'abcdef', '12345', '1234567', '000000 0']) assert.equal(totp.verifyTotp(secret, junk, { timeMs: now }), null, junk);
});

test('recovery codes: right shape, hashed to compare, spaces and case do not matter', () => {
  const codes = totp.generateRecoveryCodes(10);
  assert.equal(new Set(codes).size, 10);
  for (const c of codes) assert.match(c, /^[A-Z2-7]{5}-[A-Z2-7]{5}$/);
  assert.equal(totp.hashRecovery(codes[0]), totp.hashRecovery(codes[0].toLowerCase().replace('-', ' ')));
  assert.notEqual(totp.hashRecovery(codes[0]), totp.hashRecovery(codes[1]));
  assert.equal(totp.looksLikeRecovery('123456'), false);
  assert.equal(totp.hashRecovery('OO5CY-ABCDE'), totp.hashRecovery('005CY-ABCDE'), 'a typed zero is read as the letter O');
});

test('secret box: round trip works; a changed value or a different key is refused', () => {
  const env = { MFA_ENCRYPTION_KEY: 'key-one' };
  const packed = secretbox.encrypt('JBSWY3DPEHPK3PXP', env);
  assert.doesNotMatch(packed, /JBSWY3DPEHPK3PXP/);
  assert.equal(secretbox.decrypt(packed, env), 'JBSWY3DPEHPK3PXP');
  assert.notEqual(secretbox.encrypt('JBSWY3DPEHPK3PXP', env), packed, 'a fresh random IV every time');
  const parts = packed.split('.'); parts[3] = Buffer.from('tampered!!!!').toString('base64');
  assert.throws(() => secretbox.decrypt(parts.join('.'), env));
  assert.throws(() => secretbox.decrypt(packed, { MFA_ENCRYPTION_KEY: 'key-two' }));
});

// ---- the exchange-rate client (an external API): every outcome, with a fake network and a fake clock ---------------------
const goodBody = (rate = 8.05, extra = {}) => ({ result: 'success', rates: { SBD: rate }, time_last_update_unix: 1_700_000_000, time_next_update_unix: 1_700_086_400, ...extra });
const reply = (body, status = 200) => async () => new Response(JSON.stringify(body), { status });
const clock = (start = 1_700_000_100_000) => { let t = start; return { now: () => t, advance: (ms) => { t += ms; } }; };

test('exchange rate: reads the Solomon Islands dollar rate and says when it was updated', async () => {
  const fx = createFxClient({ fetchImpl: reply(goodBody(8.05)), now: clock().now });
  assert.deepEqual(await fx.getUsdToSbd(), { rate: 8.05, asOf: new Date(1_700_000_000_000).toISOString(), stale: false });
});

test('exchange rate: asks the service at most once an hour, and again after the cache runs out', async () => {
  const c = clock(); let calls = 0;
  const fx = createFxClient({ fetchImpl: async () => { calls += 1; return new Response(JSON.stringify(goodBody(8 + calls / 100)), { status: 200 }); }, now: c.now });
  await fx.getUsdToSbd(); await fx.getUsdToSbd(); await fx.getUsdToSbd();
  assert.equal(calls, 1, 'three page views, one request');
  c.advance(25 * 60 * 60 * 1000);
  const again = await fx.getUsdToSbd();
  assert.equal(calls, 2); assert.equal(again.rate, 8.02);
});

test('exchange rate: a rate-limit answer (429) means wait 20 minutes; meanwhile the last good rate is shown, marked old', async () => {
  const c = clock(); let calls = 0; let mode = 'ok';
  const fx = createFxClient({ fetchImpl: async () => { calls += 1; return mode === 'ok' ? new Response(JSON.stringify(goodBody()), { status: 200 }) : new Response('slow down', { status: 429 }); }, now: c.now });
  await fx.getUsdToSbd();
  c.advance(25 * 60 * 60 * 1000); mode = 'limited';
  const stale = await fx.getUsdToSbd();
  assert.equal(stale.stale, true); assert.equal(stale.rate, 8.05); assert.equal(calls, 2);
  c.advance(10 * 60 * 1000); await fx.getUsdToSbd();
  assert.equal(calls, 2, 'no new request during the 20 minute wait');
  c.advance(11 * 60 * 1000); mode = 'ok'; const back = await fx.getUsdToSbd();
  assert.equal(calls, 3); assert.equal(back.stale, false);
});

test('exchange rate: nonsense from the outside is refused, never shown', async () => {
  for (const body of [{ result: 'error' }, goodBody(0), goodBody(-3), goodBody(1e9), goodBody('8.05'), goodBody(NaN), { result: 'success', rates: {} }, { result: 'success' }, null, 'text']) {
    const fx = createFxClient({ fetchImpl: reply(body), now: clock().now });
    assert.equal(await fx.getUsdToSbd(), null, `refused: ${JSON.stringify(body)}`);
  }
  const broken = createFxClient({ fetchImpl: async () => new Response('<html>not json</html>', { status: 200 }), now: clock().now });
  assert.equal(await broken.getUsdToSbd(), null, 'unreadable reply');
});

test('exchange rate: a service that is down or too slow gives "unavailable", quickly, and never throws', async () => {
  const down = createFxClient({ fetchImpl: async () => { throw new Error('ENOTFOUND'); }, now: clock().now });
  assert.equal(await down.getUsdToSbd(), null);
  const never = createFxClient({ fetchImpl: (url, { signal }) => new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(new Error('aborted')))), timeoutMs: 25, now: clock().now });
  const started = Date.now();
  assert.equal(await never.getUsdToSbd(), null);
  assert.ok(Date.now() - started < 1000, 'gave up after the short timeout');
  const serverError = createFxClient({ fetchImpl: reply({}, 500), now: clock().now });
  assert.equal(await serverError.getUsdToSbd(), null);
});

test('exchange rate: two pages asking at the same moment share one request', async () => {
  let calls = 0;
  const fx = createFxClient({ fetchImpl: async () => { calls += 1; await new Promise((r) => setTimeout(r, 20)); return new Response(JSON.stringify(goodBody()), { status: 200 }); }, now: clock().now });
  const [a, b] = await Promise.all([fx.getUsdToSbd(), fx.getUsdToSbd()]);
  assert.equal(calls, 1); assert.deepEqual(a, b);
});
