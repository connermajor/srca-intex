// Small tests that need no database: validation, text formatting and the database settings.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { validateForm, isWebUrl } = require('../src/lib/validate');
const { renderBody, escapeHtml, clip } = require('../src/lib/format');
const { buildPoolConfig } = require('../src/db');
const { TABLES } = require('../src/lib/tables');
const { createLoginLimiter } = require('../src/middleware');

test('only http and https web addresses are accepted', () => {
  assert.equal(isWebUrl('https://kahoot.com/'), true);
  for (const bad of ['javascript:alert(1)', 'ftp://x.com', 'kahoot.com', '', 'data:text/html,hi']) assert.equal(isWebUrl(bad), false, bad);
});

test('validateForm trims, lowercases emails, enforces limits and keeps a blank password on edit', () => {
  const f = TABLES.users.fields;
  const ok = validateForm(f, { user_first_name: ' A ', user_last_name: 'B', user_email: ' X@Y.COM ', user_password: 'longenough' });
  assert.deepEqual(ok.errors, {}); assert.equal(ok.values.user_email, 'x@y.com'); assert.equal(ok.values.user_first_name, 'A');
  assert.match(validateForm(f, { user_first_name: 'A', user_last_name: 'B', user_email: 'bad', user_password: 'longenough' }).errors.user_email, /valid email/);
  assert.match(validateForm(f, { user_first_name: 'A'.repeat(61), user_last_name: 'B', user_email: 'a@b.co', user_password: 'longenough' }).errors.user_first_name, /60 characters/);
  const edit = validateForm(f, { user_first_name: 'A', user_last_name: 'B', user_email: 'a@b.co', user_password: '' }, true);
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
