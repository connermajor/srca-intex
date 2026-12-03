// tests/submission-zip.test.js: scripts/make-submission-zip.js, run on throwaway git repositories (no network).
// What matters: the zip holds exactly the tracked files under one folder; .env, node_modules and untracked files can never get in; a secret or an
// uncommitted change stops the build; a secret's VALUE is never printed; the screenshots are left out quietly. Skipped without git, zip and unzip.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const { buildSubmissionZip, scanText, isForbiddenPath } = require('../scripts/make-submission-zip');

const has = (cmd) => spawnSync('which', [cmd]).status === 0;
const skip = ['git', 'zip', 'unzip'].every(has) ? false : 'needs git, zip and unzip';
// Fake secrets are assembled at run time so this test file itself never contains one (the real scan would stop on it).
const FAKE_AWS_KEY = ['AKIA', 'IOSFODNN7', 'EXAMPLE'].join('');
const FAKE_GH = ['ghp', '_', 'a'.repeat(36)].join('');

function repo(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'srca-ziptest-'));
  const run = (...a) => execFileSync('git', a, { cwd: dir, stdio: 'pipe' });
  run('init', '-q'); run('config', 'user.email', 't@t.t'); run('config', 'user.name', 't');
  const base = { 'package.json': '{}', 'package-lock.json': '{}', 'server.js': 'x', 'README.md': 'r', 'AI-DISCLOSURE.md': 'a' };
  for (const [name, text] of Object.entries({ ...base, ...files })) { fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true }); fs.writeFileSync(path.join(dir, name), text); }
  run('add', '-A', '-f'); run('commit', '-q', '-m', 'x');
  return { dir, run, out: path.join(dir, 'dist'), done: () => fs.rmSync(dir, { recursive: true, force: true }) };
}
const listing = (zip) => execFileSync('unzip', ['-Z1', zip], { encoding: 'utf8' }).trim().split('\n');

test('the zip holds the tracked files under one folder, and nothing untracked can get in', { skip }, () => {
  const r = repo({ 'src/app.js': 'module.exports = 1;', 'public/logo.png': 'png' });
  try {
    fs.writeFileSync(path.join(r.dir, '.env'), `SESSION_SECRET=${'z'.repeat(40)}`);                // untracked: must not appear
    fs.mkdirSync(path.join(r.dir, 'node_modules/x'), { recursive: true }); fs.writeFileSync(path.join(r.dir, 'node_modules/x/i.js'), 'x');
    fs.mkdirSync(path.join(r.dir, 'docs/is404/evidence'), { recursive: true }); fs.writeFileSync(path.join(r.dir, 'docs/is404/evidence/shot.png'), 'x');
    const res = buildSubmissionZip({ root: r.dir, outDir: r.out, now: new Date('2026-12-03T00:00:00Z') });
    assert.match(path.basename(res.out), /^srca-intex-source-2026-12-03-[0-9a-f]{7,}\.zip$/);
    const names = listing(res.out);
    assert.ok(names.includes('srca-intex/package.json') && names.includes('srca-intex/src/app.js') && names.includes('srca-intex/public/logo.png'));
    assert.ok(names.every((n) => n.startsWith('srca-intex/')), 'everything under one folder');
    assert.ok(!names.some((n) => /\.env$|node_modules|evidence/.test(n)), 'no .env, node_modules or screenshots');
  } finally { r.done(); }
});

test('SAFETY: a secret in a tracked file stops the build, names the file and line, and never prints the value', { skip }, () => {
  for (const [what, secret] of [['AWS key', FAKE_AWS_KEY], ['GitHub token', FAKE_GH]]) {
    const r = repo({ 'src/config.js': `// ok\nconst k = '${secret}';\n` });
    try {
      assert.throws(() => buildSubmissionZip({ root: r.dir, outDir: r.out }), (err) => /src\/config\.js:2/.test(err.message) && !err.message.includes(secret), what);
      assert.ok(!fs.existsSync(r.out) || fs.readdirSync(r.out).length === 0, 'no zip was left behind');
    } finally { r.done(); }
  }
});

test('SAFETY: a tracked .env, key file or generated AWS file stops the build; .env.example is fine', { skip }, () => {
  for (const bad of ['.env', 'keys/server.key', 'infra/aws-resources.json', 'infra/email-dns-records.json']) {
    const r = repo({ [bad]: 'x' });
    try { assert.throws(() => buildSubmissionZip({ root: r.dir, outDir: r.out }), /must never be shared/, bad); } finally { r.done(); }
  }
  const ok = repo({ '.env.example': 'SESSION_SECRET=change-me' });
  try { assert.ok(listing(buildSubmissionZip({ root: ok.dir, outDir: ok.out }).out).includes('srca-intex/.env.example')); } finally { ok.done(); }
});

test('SAFETY: uncommitted changes to tracked files stop the build, unless --allow-dirty is given', { skip }, () => {
  const r = repo({ 'src/a.js': '1' });
  try {
    fs.writeFileSync(path.join(r.dir, 'src/a.js'), '2');
    assert.throws(() => buildSubmissionZip({ root: r.dir, outDir: r.out }), /uncommitted changes/);
    assert.ok(buildSubmissionZip({ root: r.dir, outDir: r.out, allowDirty: true }).out);
  } finally { r.done(); }
});

test('the IS 404 screenshots are left out quietly, even when tracked', { skip }, () => {
  const r = repo({ 'docs/is404/evidence/cloudformation-stack.png': 'x', 'docs/is404/handoff.md': 'h' });
  try { const names = listing(buildSubmissionZip({ root: r.dir, outDir: r.out }).out); assert.ok(names.includes('srca-intex/docs/is404/handoff.md')); assert.ok(!names.some((n) => n.includes('evidence'))); } finally { r.done(); }
});

test('scanText: key formats are errors; env-var names, placeholders and test fixtures are not', () => {
  assert.equal(scanText(`const k = "${FAKE_AWS_KEY}";`, 'src/a.js').errors.length, 1);
  assert.equal(scanText(['-----BEGIN RSA', 'PRIVATE KEY-----'].join(' '), 'src/a.js').errors.length, 1);
  const calm = scanText("const p = process.env.DATABASE_PASSWORD;\nconst s = 'SESSION_SECRET';\nconst example = { password: 'your-password-here' };", 'src/a.js');
  assert.deepEqual([calm.errors.length, calm.warnings.length], [0, 0]);
  assert.equal(scanText("const password = 'hunter2hunter2';", 'src/a.js').warnings.length, 1, 'a hard-coded password is flagged for a person to look at');
  assert.equal(scanText("const password = 'hunter2hunter2';", 'tests/auth.test.js').warnings.length, 0, 'but test fixtures are not');
  assert.equal(scanText("const TOKEN_FIELD = 'form_token'; const q = \"ALTER ROLE x PASSWORD :'app_password'\";", 'src/a.js').warnings.length, 0, 'a snake_case name is not a secret value');
});

test('isForbiddenPath', () => {
  for (const p of ['.env', 'a/.env.local', 'x.key', 'infra/aws-resources.json', 'node_modules/a/b.js', '.DS_Store']) assert.ok(isForbiddenPath(p), p);
  for (const p of ['database/certs/global-bundle.pem', '.env.example', 'src/env.js', 'docs/environment.md', 'public/js/site.js']) assert.ok(!isForbiddenPath(p), p);
});

test('a .pem of PUBLIC certificates is allowed (the database needs one), but a .pem holding a private key stops the build', { skip }, () => {
  const cert = repo({ 'database/certs/bundle.pem': '-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----\n' });
  try { assert.ok(listing(buildSubmissionZip({ root: cert.dir, outDir: cert.out }).out).includes('srca-intex/database/certs/bundle.pem')); } finally { cert.done(); }
  const priv = repo({ 'keys/server.pem': ['-----BEGIN RSA', 'PRIVATE KEY-----'].join(' ') + '\nMIIE\n' });
  try { assert.throws(() => buildSubmissionZip({ root: priv.dir, outDir: priv.out }), /keys\/server\.pem:1.*private key/); } finally { priv.done(); }
});
