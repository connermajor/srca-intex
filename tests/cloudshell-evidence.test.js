// tests/cloudshell-evidence.test.js: infra/cloudshell-evidence.sh, run against stand-in `aws` and `curl` programs (no AWS, no network).
// What matters: it makes exactly TWO changes (re-saving the configuration), never prints a secret value, stops instead of printing a saved
// configuration that holds a plain-text secret, and still prints every labeled section when one command fails. Skipped on Windows (it is a CloudShell script).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const skip = process.platform === 'win32' ? 'a bash script' : false;
const SCRIPT = path.join(__dirname, '..', 'infra', 'cloudshell-evidence.sh');

function run({ savedConfig, failEverythingElse = false }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'evidence-'));
  const log = path.join(dir, 'calls.log');
  fs.writeFileSync(path.join(dir, 'aws'), `#!/usr/bin/env bash
echo "$*" >> "${log}"
case "$*" in
  *"sts get-caller-identity"*) echo 111122223333;;
  *"EnvironmentId"*) echo e-abc123;;
  *"s3 cp"*) cat > "$4" <<'CFG'
${savedConfig}
CFG
  ;;
  *) ${failEverythingElse ? 'echo "An error occurred (AccessDenied)" >&2; exit 254' : 'echo "stub output"'};;
esac
`, { mode: 0o755 });
  fs.writeFileSync(path.join(dir, 'curl'), '#!/usr/bin/env bash\necho "HTTP/2 200"\n', { mode: 0o755 });
  const r = spawnSync('bash', [SCRIPT], { env: { ...process.env, PATH: `${dir}:${process.env.PATH}` }, encoding: 'utf8' });
  const calls = fs.readFileSync(log, 'utf8').split('\n').filter(Boolean);
  fs.rmSync(dir, { recursive: true, force: true });
  return { out: r.stdout + r.stderr, calls };
}
const GOOD = 'OptionSettings:\n  aws:elasticbeanstalk:application:environmentsecrets:\n    DATABASE_PASSWORD: arn:aws:secretsmanager:us-west-2:1:secret:x:password\n    SESSION_SECRET: arn:aws:secretsmanager:us-west-2:1:secret:y:SESSION_SECRET';

test('prints every labeled section, and the saved configuration when it holds only names and Secrets Manager references', { skip }, () => {
  const { out } = run({ savedConfig: GOOD });
  for (const letter of ['A', 'B', 'C', 'D', 'E', 'F']) assert.match(out, new RegExp(`== ${letter}\\. `), `section ${letter}`);
  assert.match(out, /begin saved configuration/); assert.match(out, /arn:aws:secretsmanager/);
});

test('SAFETY: the only changes it makes are deleting and re-saving the srca-final configuration', { skip }, () => {
  const { calls } = run({ savedConfig: GOOD });
  const changing = calls.filter((c) => /\b(delete|create|update|put|terminate|modify|start|stop|reboot|run)-/.test(c));
  assert.deepEqual(changing.map((c) => c.split(' ').slice(0, 2).join(' ')), ['elasticbeanstalk delete-configuration-template', 'elasticbeanstalk create-configuration-template']);
});

test('SAFETY: a saved configuration with a plain-text secret is NOT printed, and the script says STOP', { skip }, () => {
  const { out } = run({ savedConfig: 'OptionSettings:\n  x:\n    DATABASE_PASSWORD: hunter2-not-a-real-password' });
  assert.match(out, /STOP/); assert.doesNotMatch(out, /hunter2/); assert.doesNotMatch(out, /begin saved configuration/);
});

test('when AWS refuses every command it still runs to the end and prints every section', { skip }, () => {
  const { out } = run({ savedConfig: GOOD, failEverythingElse: true });
  for (const letter of ['C', 'D', 'E', 'F']) assert.match(out, new RegExp(`== ${letter}\\. `));
  assert.match(out, /Done\./);
});
