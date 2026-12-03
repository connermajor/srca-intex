// =====================================================================================================
// scripts/make-submission-zip.js: builds the source-code zip we submit for IS 403.   Run:  npm run submission-zip
//
// WHY A SCRIPT: the night we submit is the worst time to find a .env, a key, a 200 MB node_modules or a missing file inside the zip.
// So the zip is built from what git TRACKS (never from the folder), after checks, and then checked again from the inside.
//
//   1. Refuses to run if tracked files have uncommitted changes (the zip must match a commit we can point to). --allow-dirty overrides, loudly.
//   2. Takes exactly the files `git ls-files` lists: .env, node_modules, dist and the generated AWS files are untracked, so they cannot get in. The IS 404 screenshots are left out on purpose.
//   3. Refuses if a tracked file is one that must never be shared (.env, *.pem, *.key, aws-resources.json ...).
//   4. Scans every text file for secrets: key formats (AWS access keys, private keys, GitHub, Slack and API tokens) STOP the build; anything that merely looks
//      like "password = '...'" outside tests/ is listed as a warning. It prints file and line, NEVER the value.
//   5. Puts everything under one folder (srca-intex/) so it unzips tidily, writes dist/srca-intex-source-<date>-<commit>.zip, then lists the zip back to check.
//   --verify  unzips it somewhere else, runs `npm ci` and the unit tests from the unzipped copy, to prove the zip works on its own (about a minute; needs the network).
// =====================================================================================================
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

/** Files that must never be in a shared zip, by name. Checked on the path git tracks. A .pem is NOT here: ours is Amazon's public certificate bundle (the database
 *  connection needs it), and a .pem that holds a PRIVATE key is caught by the content scan below instead. */
const FORBIDDEN_PATH = [
  /(^|\/)\.env(\..*)?$/i, /\.(key|p12|pfx|jks)$/i, /(^|\/)id_(rsa|ed25519|ecdsa)(\.pub)?$/, /(^|\/)node_modules\//, /(^|\/)dist\//,
  /(^|\/)aws-resources\.json$/, /(^|\/)network-outputs\.json$/, /(^|\/)email-dns-records\.(json|txt)$/, /(^|\/)\.DS_Store$/,
];
// Not secrets, just not part of the code we hand in (the IS 404 screenshots go in the IS 404 PDF, and they show the AWS account number). Left out quietly.
const LEFT_OUT = [/(^|\/)docs\/is404\/evidence\//, /(^|\/)docs\/is404\/handoff-DRAFT\.pdf$/];
const ALLOWED_ENV_EXAMPLE = /(^|\/)\.env\.example$/;
const isForbiddenPath = (p) => !ALLOWED_ENV_EXAMPLE.test(p) && FORBIDDEN_PATH.some((re) => re.test(p));

// Formats that are secrets on sight. A match stops the build.
const SECRET_FORMATS = [
  ['an AWS access key id', /\b(AKIA|ASIA)[0-9A-Z]{16}\b/],
  ['a private key', /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY(?: BLOCK)?-----/],
  ['a GitHub token', /\bgh[pousr]_[A-Za-z0-9]{30,}\b|\bgithub_pat_[A-Za-z0-9_]{40,}\b/],
  ['a Slack token', /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/],
  ['an API key (sk-...)', /\bsk-(?:ant-|live-|proj-)?[A-Za-z0-9_-]{24,}\b/],
  ['a Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/],
  ['an AWS secret access key', /aws_secret_access_key\s*[=:]\s*['"]?[A-Za-z0-9/+=]{30,}/i],
];
// Looks like an assignment of a real-looking secret. Only a warning: code that READS env vars, and test fixtures, are fine.
const SUSPECT_ASSIGNMENT = /\b(password|passwd|secret|token|api[_-]?key|private[_-]?key)\w*\s*[:=]\s*['"]([^'"\s${}<>]{10,})['"]/i;
const PLACEHOLDER = /(example|your[_-]|placeholder|changeme|xxxx|\*{3,}|<[^>]+>|replace|dummy|sample|test-only|not-a-real)/i;

/** Scan one text file's content. Returns { errors: [{line, what}], warnings: [{line, what}] }. Never returns the secret itself. */
function scanText(text, file) {
  const errors = []; const warnings = [];
  const lines = String(text).split('\n');
  const inTests = /(^|\/)tests?\//.test(file) || /\.test\.[cm]?js$/.test(file);
  lines.forEach((content, i) => {
    for (const [what, re] of SECRET_FORMATS) if (re.test(content)) errors.push({ line: i + 1, what });
    if (!inTests) {
      const m = SUSPECT_ASSIGNMENT.exec(content);
      // A snake_case word (form_token, app_password) is a name, not a value. A real-looking value still gets flagged.
      if (m && !PLACEHOLDER.test(m[2]) && !PLACEHOLDER.test(content) && !/^[a-z]+(_[a-z0-9]+)+$/.test(m[2])) warnings.push({ line: i + 1, what: `a value assigned to "${m[1]}" (check it is not a real secret)` });
    }
  });
  return { errors, warnings };
}

const BINARY_EXT = /\.(png|jpe?g|gif|webp|ico|pdf|pptx|xlsx|zip|woff2?|ttf|otf|mp4|mov|svgz)$/i;

function git(root, args) { return execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }); }

/**
 * Build the zip. Returns { out, files, commit, warnings }. Throws an Error with a plain message when something must stop the build.
 * @param {{ root: string, outDir?: string, allowDirty?: boolean, now?: Date }} options
 */
function buildSubmissionZip({ root, outDir = path.join(root, 'dist'), allowDirty = false, now = new Date() }) {
  const dirty = git(root, ['status', '--porcelain', '--untracked-files=no']).trim();
  if (dirty && !allowDirty) throw new Error(`There are uncommitted changes to tracked files, so the zip would not match any commit:\n${dirty.split('\n').slice(0, 10).join('\n')}\nCommit them (or run with --allow-dirty if you really mean it).`);
  const commit = git(root, ['rev-parse', '--short', 'HEAD']).trim();
  const tracked = git(root, ['ls-files', '-z']).split('\0').filter(Boolean).filter((f) => fs.existsSync(path.join(root, f))).filter((f) => !LEFT_OUT.some((re) => re.test(f)));
  if (!tracked.length) throw new Error('git lists no files here. Run this from the project folder.');

  const forbidden = tracked.filter(isForbiddenPath);
  if (forbidden.length) throw new Error(`These tracked files must never be shared, so the zip was not built:\n${forbidden.join('\n')}`);

  const errors = []; const warnings = [];
  for (const file of tracked) {
    if (BINARY_EXT.test(file)) continue;
    const data = fs.readFileSync(path.join(root, file));
    if (data.includes(0)) continue;                                   // a binary file with an unfamiliar extension
    const r = scanText(data.toString('utf8'), file);
    r.errors.forEach((e) => errors.push(`${file}:${e.line}  looks like ${e.what}`));
    r.warnings.forEach((w) => warnings.push(`${file}:${w.line}  ${w.what}`));
  }
  if (errors.length) throw new Error(`Possible secrets found, so the zip was not built (file:line; the value is not shown):\n${errors.join('\n')}`);

  // Stage the files under one folder, then zip that folder.
  const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'srca-zip-'));
  const top = 'srca-intex';
  try {
    for (const file of tracked) {
      const to = path.join(stage, top, file);
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.copyFileSync(path.join(root, file), to);
    }
    fs.mkdirSync(outDir, { recursive: true });
    const out = path.join(outDir, `srca-intex-source-${now.toISOString().slice(0, 10)}-${commit}.zip`);
    fs.rmSync(out, { force: true });
    execFileSync('zip', ['-r', '-X', '-q', out, top], { cwd: stage });

    // Check it from the inside.
    const listing = execFileSync('unzip', ['-Z1', out], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).trim().split('\n').filter((n) => !n.endsWith('/'));
    const bad = listing.filter((n) => isForbiddenPath(n.replace(/^srca-intex\//, '')));
    if (bad.length) { fs.rmSync(out, { force: true }); throw new Error(`The finished zip contains files that must not be shared: ${bad.join(', ')}`); }
    for (const must of ['package.json', 'package-lock.json', 'server.js', 'README.md', 'AI-DISCLOSURE.md']) {
      if (!listing.includes(`${top}/${must}`)) { fs.rmSync(out, { force: true }); throw new Error(`The finished zip is missing ${must}.`); }
    }
    return { out, files: listing.length, commit, warnings, bytes: fs.statSync(out).size };
  } finally { fs.rmSync(stage, { recursive: true, force: true }); }
}

/** Unzip somewhere else, install, and run the unit tests there. Throws if any step fails. */
function verifyZip(zipPath) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'srca-verify-'));
  try {
    execFileSync('unzip', ['-q', zipPath, '-d', dir]);
    const app = path.join(dir, 'srca-intex');
    for (const [label, cmd, args] of [['npm ci', 'npm', ['ci', '--no-audit', '--no-fund']], ['unit tests', 'npm', ['test']]]) {
      console.log(`  verify: ${label} in the unzipped copy ...`);
      const r = spawnSync(cmd, args, { cwd: app, encoding: 'utf8', env: { ...process.env, TEST_DATABASE_URL: '' } });
      if (r.status !== 0) throw new Error(`${label} FAILED in the unzipped copy:\n${(r.stdout + r.stderr).split('\n').slice(-25).join('\n')}`);
    }
    console.log('  verify: the zip installs and its tests pass on their own.');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

function main() {
  const args = process.argv.slice(2);
  const root = path.join(__dirname, '..');
  let result;
  try { result = buildSubmissionZip({ root, allowDirty: args.includes('--allow-dirty') }); }
  catch (err) { console.error(`\nSTOPPED: ${err.message}\n`); process.exit(1); }
  const branch = git(root, ['rev-parse', '--abbrev-ref', 'HEAD']).trim();
  console.log(`Created ${path.relative(root, result.out)}`);
  console.log(`  ${result.files} files, ${(result.bytes / 1024 / 1024).toFixed(1)} MB, from commit ${result.commit} on branch ${branch}`);
  if (branch !== 'main') console.log(`  NOTE: this is not the main branch. For the submission, build from an up-to-date main (git checkout main && git pull).`);
  if (result.warnings.length) console.log(`\n  ${result.warnings.length} line(s) to look at (they are probably fine, but check they are not real secrets):\n${result.warnings.slice(0, 20).map((w) => `    ${w}`).join('\n')}`);
  if (args.includes('--verify')) { try { verifyZip(result.out); } catch (err) { console.error(`\nSTOPPED: ${err.message}\n`); process.exit(1); } }
  else console.log('\n  Tip: add --verify to also unzip it elsewhere, install, and run the tests from the zip alone.');
}

if (require.main === module) main();
module.exports = { buildSubmissionZip, scanText, isForbiddenPath, verifyZip, LEFT_OUT };
