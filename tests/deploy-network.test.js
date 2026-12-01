// tests/deploy-network.test.js: exercises infra/deploy-network.ps1 with a stand-in for the AWS command line tool (tests/powershell/aws),
// so the script's safety behavior is proven without touching AWS: it must show the account, ask before changing anything, change nothing
// in -CheckOnly mode, clean up after a failed attempt, and demand the typed stack name before deleting.
//
// Needs PowerShell 7 (`pwsh`). It is on GitHub's Linux test machines. Locally it is skipped when `pwsh` is not installed;
// to use a copy that is not on your PATH, set PWSH=/path/to/pwsh.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const which = (cmd) => { const r = spawnSync(process.platform === 'win32' ? 'where' : 'which', [cmd], { encoding: 'utf8' }); return r.status === 0 ? r.stdout.split('\n')[0].trim() : null; };
const PWSH = process.env.PWSH || which('pwsh');
const root = path.join(__dirname, '..');
const skip = PWSH ? false : 'PowerShell (pwsh) is not installed';

/** A fresh sandbox: a copy of the script and template (so the saved outputs file never lands in the repo), the fake aws, and its state folder. */
function sandbox() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'srca-ps-'));
  fs.mkdirSync(path.join(dir, 'infra')); fs.mkdirSync(path.join(dir, 'bin'));
  for (const f of ['deploy-network.ps1', 'srca-network.yaml']) fs.copyFileSync(path.join(root, 'infra', f), path.join(dir, 'infra', f));
  fs.copyFileSync(path.join(__dirname, 'powershell', 'aws'), path.join(dir, 'bin', 'aws')); fs.chmodSync(path.join(dir, 'bin', 'aws'), 0o755);
  const state = path.join(dir, 'state'); fs.mkdirSync(state);
  const flag = (name, on = true) => (on ? fs.writeFileSync(path.join(state, name), '') : fs.rmSync(path.join(state, name), { force: true }));
  const run = (args = [], input = '') => {
    const r = spawnSync(PWSH, ['-NoProfile', '-File', path.join(dir, 'infra', 'deploy-network.ps1'), ...args],
      { input, encoding: 'utf8', cwd: dir, env: { ...process.env, PATH: `${path.join(dir, 'bin')}${path.delimiter}${process.env.PATH}`, FAKE_AWS_STATE: state } });
    return { code: r.status, out: `${r.stdout}${r.stderr}`.replace(/\x1b\[[0-9;]*m/g, '') };
  };
  const calls = () => (fs.existsSync(path.join(state, 'calls.log')) ? fs.readFileSync(path.join(state, 'calls.log'), 'utf8') : '');
  const setStatus = (s) => fs.writeFileSync(path.join(state, 'status'), `${s}\n`);
  const outputsFile = path.join(dir, 'infra', 'network-outputs.json');
  return { run, calls, flag, setStatus, outputsFile, dir };
}

test('deploy script: -CheckOnly shows the account and Region and changes nothing', { skip }, () => {
  const s = sandbox(); const r = s.run(['-CheckOnly']);
  assert.equal(r.code, 0); assert.match(r.out, /Account:\s+123456789012/); assert.match(r.out, /Region:\s+us-west-2/); assert.match(r.out, /nothing was changed/i);
  assert.doesNotMatch(s.calls(), /cloudformation deploy/);
});

test('deploy script: a fresh deploy creates the stack, tags it, and saves the IDs', { skip }, () => {
  const s = sandbox(); const r = s.run(['-Yes']);
  assert.equal(r.code, 0, r.out); assert.match(r.out, /\(create\)/); assert.match(r.out, /CREATE_COMPLETE/); assert.match(r.out, /VPC_ID="vpc-0abc123"/);
  assert.match(s.calls(), /cloudformation deploy .*--stack-name srca-network .*--tags Course=IS404 Application=SRCA/);
  const saved = JSON.parse(fs.readFileSync(s.outputsFile, 'utf8'));
  assert.equal(saved.outputs.VpcId, 'vpc-0abc123'); assert.equal(saved.account, '123456789012');
  assert.doesNotMatch(JSON.stringify(saved), /secret|password|key/i, 'nothing credential-like is saved');
  const second = s.run(['-Yes']);
  assert.match(second.out, /\(update\)/, 'running it again updates instead of failing');
});

test('deploy script: answering anything but y at the prompt changes nothing', { skip }, () => {
  const s = sandbox(); const r = s.run([], 'n\n');
  assert.equal(r.code, 0); assert.match(r.out, /Cancelled\. Nothing was changed/); assert.doesNotMatch(s.calls(), /cloudformation deploy/);
});

test('deploy script: a failed deploy explains why, and the next run offers to clean up and retry', { skip }, () => {
  const s = sandbox(); s.flag('failnext');
  const failed = s.run(['-Yes']);
  assert.equal(failed.code, 1); assert.match(failed.out, /The deploy failed/); assert.match(failed.out, /PublicSubnet1: The CIDR/);
  s.flag('failnext', false);
  const refused = s.run(['-Yes'], 'wrong\n');
  assert.match(refused.out, /Cancelled/); assert.equal((s.calls().match(/cloudformation deploy/g) || []).length, 1, 'declining the cleanup deploys nothing');
  const retried = s.run(['-Yes'], 'srca-network\n');
  assert.equal(retried.code, 0, retried.out); assert.match(retried.out, /Deleted\./); assert.match(retried.out, /CREATE_COMPLETE/);
});

test('deploy script: -Delete needs the stack name typed exactly, and does nothing if there is no stack', { skip }, () => {
  const s = sandbox();
  assert.match(s.run(['-Delete']).out, /no stack named/);
  s.setStatus('CREATE_COMPLETE');
  assert.match(s.run(['-Delete'], 'nope\n').out, /Cancelled/); assert.doesNotMatch(s.calls(), /delete-stack/);
  const gone = s.run(['-Delete'], 'srca-network\n');
  assert.equal(gone.code, 0); assert.match(gone.out, /Deleted\./); assert.match(s.calls(), /delete-stack --stack-name srca-network/);
});

test('deploy script: not signed in, or a bad template, stops early with a plain explanation', { skip }, () => {
  const a = sandbox(); a.flag('nologin');
  const noLogin = a.run(['-Yes']); assert.equal(noLogin.code, 1); assert.match(noLogin.out, /did not accept your sign-in/); assert.doesNotMatch(a.calls(), /cloudformation/);
  const b = sandbox(); b.flag('badtemplate');
  const bad = b.run(['-Yes']); assert.equal(bad.code, 1); assert.match(bad.out, /template is not valid/); assert.doesNotMatch(b.calls(), /deploy/);
});

test('deploy script: it never prints or stores credentials, and only ever names the one stack', { skip }, () => {
  const s = sandbox(); const r = s.run(['-Yes']);
  assert.doesNotMatch(r.out, /AKIA|aws_secret|SecretAccessKey|SessionToken/i);
  const names = [...s.calls().matchAll(/--stack-name (\S+)/g)].map((m) => m[1]);
  assert.ok(names.length > 0 && names.every((n) => n === 'srca-network'), `every command named only srca-network, got ${[...new Set(names)]}`);
});
