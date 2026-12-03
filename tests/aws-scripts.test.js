// tests/aws-scripts.test.js: runs infra/aws-10-iam.ps1, aws-20-bucket-and-secrets.ps1 and aws-30-database.ps1 against the stand-in AWS tool
// (tests/powershell/aws), so their safety behavior is proven without touching AWS: least-privilege permissions, a private bucket, secrets that
// are never printed, a private encrypted database, and everything safe to run twice.
// Needs PowerShell 7 (`pwsh`); skipped where it is not installed (set PWSH=/path/to/pwsh to use one that is not on the PATH).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const which = (cmd) => { const r = spawnSync(process.platform === 'win32' ? 'where' : 'which', [cmd], { encoding: 'utf8' }); return r.status === 0 ? r.stdout.split('\n')[0].trim() : null; };
const PWSH = process.env.PWSH || which('pwsh');
const skip = PWSH ? false : 'PowerShell (pwsh) is not installed';
const root = path.join(__dirname, '..');
const ACCOUNT = '123456789012';

function sandbox() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'srca-aws-'));
  fs.cpSync(path.join(root, 'infra'), path.join(dir, 'infra'), { recursive: true, filter: (p) => !/network-outputs|aws-resources/.test(p) });
  fs.mkdirSync(path.join(dir, 'bin')); fs.copyFileSync(path.join(__dirname, 'powershell', 'aws'), path.join(dir, 'bin', 'aws')); fs.chmodSync(path.join(dir, 'bin', 'aws'), 0o755);
  const state = path.join(dir, 'state'); fs.mkdirSync(state);
  const env = { ...process.env, PATH: `${path.join(dir, 'bin')}${path.delimiter}${process.env.PATH}`, FAKE_AWS_STATE: state };
  const strip = (s) => s.replace(/\x1b\[[0-9;]*m/g, '');
  /** Run a script: `args` as for `pwsh -File`; or pass {command} to run a PowerShell command line (needed for SecureString parameters). */
  const run = (script, args = [], input = '', command = null) => {
    const argv = command ? ['-NoProfile', '-Command', command.replace('@SCRIPT@', `'${path.join(dir, 'infra', script)}'`)] : ['-NoProfile', '-File', path.join(dir, 'infra', script), ...args];
    const r = spawnSync(PWSH, argv, { input, encoding: 'utf8', cwd: dir, env });
    return { code: r.status, out: strip(`${r.stdout}${r.stderr}`) };
  };
  const stateFile = (n) => path.join(state, n);
  const has = (n) => fs.existsSync(stateFile(n));
  const read = (n) => fs.readFileSync(stateFile(n), 'utf8');
  const calls = () => (has('calls.log') ? read('calls.log') : '');
  const resources = () => JSON.parse(fs.readFileSync(path.join(dir, 'infra', 'aws-resources.json'), 'utf8'));
  return { dir, run, has, read, calls, resources, state, write: (n, c = '') => fs.writeFileSync(stateFile(n), c) };
}

// ------------------------------------------------------------------------------------------------------------------ step 1: IAM
test('aws-10-iam: -CheckOnly changes nothing', { skip }, () => {
  const s = sandbox(); const r = s.run('aws-10-iam.ps1', ['-CheckOnly']);
  assert.equal(r.code, 0, r.out); assert.match(r.out, /will be created/); assert.doesNotMatch(s.calls(), /create-role|put-role-policy|create-instance-profile/);
});

test('aws-10-iam: the web servers get exactly the permissions they need, and running it twice is safe', { skip }, () => {
  const s = sandbox(); const first = s.run('aws-10-iam.ps1', ['-Yes']);
  assert.equal(first.code, 0, first.out);
  const ec2Trust = JSON.parse(s.read('trust-srca-eb-ec2-role.json')); assert.equal(ec2Trust.Statement[0].Principal.Service, 'ec2.amazonaws.com');
  const svcTrust = JSON.parse(s.read('trust-aws-elasticbeanstalk-service-role.json'));
  assert.equal(svcTrust.Statement[0].Principal.Service, 'elasticbeanstalk.amazonaws.com'); assert.equal(svcTrust.Statement[0].Condition.StringEquals['sts:ExternalId'], 'elasticbeanstalk');
  const policy = JSON.parse(s.read('inline-srca-eb-ec2-role.json')); const byId = Object.fromEntries(policy.Statement.map((x) => [x.Sid, x]));
  assert.equal(byId.ReadSrcaSecrets.Resource, `arn:aws:secretsmanager:us-west-2:${ACCOUNT}:secret:srca/*`, 'only secrets named srca/*');
  assert.deepEqual(byId.SrcaPhotos.Action.slice().sort(), ['s3:DeleteObject', 's3:GetObject', 's3:PutObject']);
  assert.equal(byId.SrcaPhotos.Resource, `arn:aws:s3:::srca-photos-${ACCOUNT}-us-west-2/photos/*`, 'only the photos folder of our bucket');
  assert.deepEqual(byId.TriageModel.Action, ['bedrock:InvokeModel'], 'the AI helper may run a model and nothing else (no model management)');
  assert.ok(byId.TriageModel.Resource.every((r) => /^arn:aws:bedrock:/.test(r) && r !== '*'), 'Bedrock access is scoped to Bedrock ARNs, never a bare "*"');
  assert.ok(policy.Statement.every((x) => x.Effect === 'Allow' && x.Resource !== '*'), 'no statement uses a bare "*" resource');
  const attached = s.read('attached.txt'); assert.match(attached, /srca-eb-ec2-role .*AWSElasticBeanstalkWebTier/); assert.match(attached, /srca-eb-ec2-role .*AmazonSSMManagedInstanceCore/);
  assert.ok(!/AdministratorAccess|FullAccess|PowerUser/.test(attached), 'no broad managed policy');
  assert.equal(s.resources().photoBucket, `srca-photos-${ACCOUNT}-us-west-2`);
  const second = s.run('aws-10-iam.ps1', ['-Yes']);
  assert.equal(second.code, 0, second.out); assert.equal((s.calls().match(/iam create-role/g) || []).length, 2, 'the two roles were created only once');
  assert.match(second.out, /already exists/);
});

test('aws-10-iam: an existing Beanstalk service role (from the labs) is left alone', { skip }, () => {
  const s = sandbox(); s.write('role-aws-elasticbeanstalk-service-role');
  const r = s.run('aws-10-iam.ps1', ['-Yes']); assert.equal(r.code, 0, r.out);
  assert.doesNotMatch(s.calls(), /create-role --role-name aws-elasticbeanstalk-service-role/);
});

// ------------------------------------------------------------------------------------------------------------------ step 2: bucket and secrets
const withPassword = (extra = '') => `& @SCRIPT@ -Yes -AdminEmail 'admin@example.org' -AdminPassword (ConvertTo-SecureString 'Correct-Horse-Battery-9' -AsPlainText -Force) ${extra}`;

test('aws-20: a private encrypted bucket, and secrets whose values are never printed', { skip }, () => {
  const s = sandbox(); const r = s.run('aws-20-bucket-and-secrets.ps1', [], '', withPassword());
  assert.equal(r.code, 0, r.out);
  assert.match(s.calls(), /s3api create-bucket --bucket srca-photos-123456789012-us-west-2 --create-bucket-configuration LocationConstraint=us-west-2/);
  assert.equal(s.read('pab.txt').trim(), 'BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true');
  assert.equal(JSON.parse(s.read('enc.json')).Rules[0].ApplyServerSideEncryptionByDefault.SSEAlgorithm, 'AES256');
  const db = JSON.parse(s.read('secret-srca_database_app-role.json')); const app = JSON.parse(s.read('secret-srca_app_settings.json'));
  assert.equal(db.username, 'srca_app_role'); assert.equal(db.password.length, 40); assert.match(db.password, /^[A-Za-z0-9]+$/, 'letters and digits only, so it is safe in every tool');
  assert.match(app.SESSION_SECRET, /^[0-9a-f]{64}$/); assert.match(app.MFA_ENCRYPTION_KEY, /^[0-9a-f]{64}$/); assert.notEqual(app.SESSION_SECRET, app.MFA_ENCRYPTION_KEY);
  assert.equal(app.ADMIN_EMAIL, 'admin@example.org'); assert.equal(app.ADMIN_PASSWORD, 'Correct-Horse-Battery-9');
  // THE important one: no secret value reaches the screen or the command log
  for (const secret of [db.password, app.SESSION_SECRET, app.MFA_ENCRYPTION_KEY, 'Correct-Horse-Battery-9']) {
    assert.ok(!r.out.includes(secret), 'a secret value was printed to the screen');
    assert.ok(!s.calls().includes(secret), 'a secret value was passed on a command line');
  }
  assert.match(s.calls(), /--secret-string file:\/\//, 'values are handed over in a temporary file');
  assert.equal(JSON.stringify(s.resources()).includes(db.password), false, 'the saved resource list holds names and ARNs, not secrets');
  assert.match(s.resources().dbAppSecretArn, /^arn:aws:secretsmanager:/);
});

test('aws-20: running it again never overwrites or recreates a secret', { skip }, () => {
  const s = sandbox(); s.run('aws-20-bucket-and-secrets.ps1', [], '', withPassword());
  const before = s.read('secret-srca_app_settings.json');
  const again = s.run('aws-20-bucket-and-secrets.ps1', ['-Yes']);            // no password supplied: it must not even ask
  assert.equal(again.code, 0, again.out); assert.equal(s.read('secret-srca_app_settings.json'), before, 'the secret is untouched');
  assert.equal((s.calls().match(/secretsmanager create-secret/g) || []).length, 2);
  assert.match(again.out, /left untouched/);
});

test('aws-20: a short admin password, or a bad email, stops before anything is created', { skip }, () => {
  const s = sandbox();
  const weak = s.run('aws-20-bucket-and-secrets.ps1', [], '', "& @SCRIPT@ -Yes -AdminEmail 'admin@example.org' -AdminPassword (ConvertTo-SecureString 'short' -AsPlainText -Force)");
  assert.equal(weak.code, 1); assert.match(weak.out, /at least 12 characters/); assert.doesNotMatch(s.calls(), /create-bucket|create-secret/);
  const bad = s.run('aws-20-bucket-and-secrets.ps1', [], '', "& @SCRIPT@ -Yes -AdminEmail 'not-an-email' -AdminPassword (ConvertTo-SecureString 'Correct-Horse-Battery-9' -AsPlainText -Force)");
  assert.equal(bad.code, 1); assert.match(bad.out, /does not look like an email/); assert.doesNotMatch(s.calls(), /create-bucket|create-secret/);
});

// ------------------------------------------------------------------------------------------------------------------ step 3: database
test('aws-30: refuses to run before the network exists', { skip }, () => {
  const s = sandbox(); const r = s.run('aws-30-database.ps1', ['-Yes']);
  assert.equal(r.code, 1); assert.match(r.out, /Could not find the network stack/); assert.doesNotMatch(s.calls(), /create-db-instance/);
});

test('aws-30: creates a private, encrypted, backed-up database with an AWS-managed admin password, once', { skip }, () => {
  const s = sandbox(); s.write('status', 'CREATE_COMPLETE\n');
  const check = s.run('aws-30-database.ps1', ['-CheckOnly']); assert.equal(check.code, 0, check.out); assert.doesNotMatch(s.calls(), /create-db-instance/);
  const r = s.run('aws-30-database.ps1', ['-Yes']); assert.equal(r.code, 0, r.out);
  const create = s.read('create-db.txt');
  for (const must of ['--no-publicly-accessible', '--storage-encrypted', '--manage-master-user-password', '--backup-retention-period 7', '--db-instance-class db.t4g.micro', '--no-multi-az',
    '--db-subnet-group-name srca-db-subnet-group', '--vpc-security-group-ids sg-0db', '--master-username srcaadmin', '--db-name srca', '--engine-version 17.5']) assert.ok(create.includes(must), `missing ${must}`);
  assert.doesNotMatch(create, /--master-user-password|--deletion-protection/, 'we never handle the admin password');
  assert.match(s.calls(), /rds wait db-instance-available/);
  assert.equal(s.resources().dbEndpoint, 'srca-db.abc.us-west-2.rds.amazonaws.com');
  assert.match(s.resources().dbMasterSecretArn, /^arn:aws:secretsmanager:/);
  s.run('aws-30-database.ps1', ['-Yes']);
  assert.equal((s.calls().match(/rds create-db-instance/g) || []).length, 1, 'a second run does not create a second database');
});

test('aws-30: -Delete needs the name typed, and keeps a final snapshot unless told not to', { skip }, () => {
  const s = sandbox(); s.write('status', 'CREATE_COMPLETE\n'); s.write('db', 'available\n');
  assert.match(s.run('aws-30-database.ps1', ['-Delete'], 'nope\n').out, /Cancelled/); assert.doesNotMatch(s.calls(), /delete-db-instance/);
  const gone = s.run('aws-30-database.ps1', ['-Delete'], 'srca-db\n'); assert.equal(gone.code, 0, gone.out);
  const del = s.read('delete-db.txt'); assert.match(del, /--no-skip-final-snapshot --final-db-snapshot-identifier srca-db-final-\d{8}-\d{4}/);
  const s2 = sandbox(); s2.write('status', 'CREATE_COMPLETE\n'); s2.write('db', 'available\n');
  s2.run('aws-30-database.ps1', ['-Delete', '-NoFinalSnapshot'], 'srca-db\n'); assert.match(s2.read('delete-db.txt'), /--skip-final-snapshot/);
});

test('every infra script: stops with a plain message when not signed in, and never touches anything', { skip }, () => {
  for (const script of ['aws-00-find-resources.ps1', 'aws-05-budget.ps1', 'aws-10-iam.ps1', 'aws-20-bucket-and-secrets.ps1', 'aws-30-database.ps1', 'aws-40-beanstalk.ps1']) {
    const s = sandbox(); s.write('nologin');
    const r = s.run(script, ['-Yes']); assert.equal(r.code, 1, script); assert.match(r.out, /did not accept your sign-in/);
    assert.doesNotMatch(s.calls(), /create-|put-|attach-/, script);
  }
});

// ------------------------------------------------------------------------------------------------------------------ step 4: web servers (Beanstalk)
/** A sandbox where steps 0 to 3 are "done": the network exists, aws-resources.json is filled in, and a zip is ready to deploy. */
function readyForStep4({ zip = true } = {}) {
  const s = sandbox(); s.write('status', 'CREATE_COMPLETE\n');
  const arn = (n) => `arn:aws:secretsmanager:us-west-2:${ACCOUNT}:secret:${n}-AbCdEf`;
  fs.writeFileSync(path.join(s.dir, 'infra', 'aws-resources.json'), JSON.stringify({
    photoBucket: `srca-photos-${ACCOUNT}-us-west-2`, ec2InstanceProfile: 'srca-eb-ec2-profile', ebServiceRole: 'aws-elasticbeanstalk-service-role',
    dbAppSecretArn: arn('srca/database/app-role'), appSettingsSecretArn: arn('srca/app/settings'), dbEndpoint: 'srca-db.abc.us-west-2.rds.amazonaws.com' }));
  fs.writeFileSync(path.join(s.dir, 'package.json'), JSON.stringify({ name: 'srca-intex', version: '1.2.3' }));
  if (zip) { fs.mkdirSync(path.join(s.dir, 'dist')); fs.writeFileSync(path.join(s.dir, 'dist', 'srca-intex-1.2.3.zip'), 'not really a zip'); }
  return s;
}
const opt = (options, ns, name) => (options.find((o) => o.Namespace === ns && o.OptionName === name) || {}).Value;

test('aws-40: -CheckOnly changes nothing', { skip }, () => {
  const s = readyForStep4(); const r = s.run('aws-40-beanstalk.ps1', ['-CheckOnly']);
  assert.equal(r.code, 0, r.out); assert.match(r.out, /Check only/); assert.doesNotMatch(s.calls(), /s3 cp|create-environment|create-application|authorize-security-group-ingress/);
});

test('aws-40: without a zip it stops and says to run npm run bundle', { skip }, () => {
  const s = readyForStep4({ zip: false }); const r = s.run('aws-40-beanstalk.ps1', ['-Yes']);
  assert.equal(r.code, 1); assert.match(r.out, /npm run bundle/); assert.doesNotMatch(s.calls(), /create-environment/);
});

test('aws-40: before the earlier steps are done it stops and names what is missing', { skip }, () => {
  const s = sandbox(); s.write('status', 'CREATE_COMPLETE\n'); const r = s.run('aws-40-beanstalk.ps1', ['-Yes']);
  assert.equal(r.code, 1); assert.match(r.out, /aws-resources\.json has no/); assert.doesNotMatch(s.calls(), /create-environment/);
});

test('aws-40: two servers in two zones, the database login from Secrets Manager (never as text), the load balancer allowed in, and no secret printed', { skip }, () => {
  const s = readyForStep4(); const r = s.run('aws-40-beanstalk.ps1', ['-Yes']);
  assert.equal(r.code, 0, r.out);
  const options = JSON.parse(s.read('eb-options.json')); const create = s.read('eb-create.txt');
  assert.match(create, /--solution-stack-name 64bit Amazon Linux 2023 v6\.6\.0 running Node\.js 22/, 'newest Node 22 on Amazon Linux 2023, not Node 20 or Amazon Linux 2');
  assert.equal(opt(options, 'aws:elasticbeanstalk:environment', 'LoadBalancerType'), 'application');
  assert.equal(opt(options, 'aws:autoscaling:asg', 'MinSize'), '2', 'at least two servers (multi-AZ)');
  assert.equal(opt(options, 'aws:ec2:vpc', 'Subnets'), 'subnet-1,subnet-2', 'servers spread over both public subnets');
  assert.equal(opt(options, 'aws:autoscaling:launchconfiguration', 'SecurityGroups'), 'sg-0app');
  assert.equal(opt(options, 'aws:autoscaling:launchconfiguration', 'IamInstanceProfile'), 'srca-eb-ec2-profile');
  assert.equal(opt(options, 'aws:autoscaling:launchconfiguration', 'DisableIMDSv1'), 'true');
  assert.equal(opt(options, 'aws:elasticbeanstalk:environment:process:default', 'HealthCheckPath'), '/health/live');
  // The handoff document promises these, so a new environment must really have them.
  assert.equal(opt(options, 'aws:autoscaling:asg', 'MaxSize'), '2', 'exactly two servers, as the handoff says');
  assert.equal(opt(options, 'aws:elasticbeanstalk:command', 'DeploymentPolicy'), 'Rolling'); assert.equal(opt(options, 'aws:elasticbeanstalk:command', 'BatchSize'), '1'); assert.equal(opt(options, 'aws:elasticbeanstalk:command', 'BatchSizeType'), 'Fixed');
  assert.equal(opt(options, 'aws:elasticbeanstalk:cloudwatch:logs', 'StreamLogs'), 'true'); assert.equal(opt(options, 'aws:elasticbeanstalk:cloudwatch:logs', 'RetentionInDays'), '7');
  const secretNs = 'aws:elasticbeanstalk:application:environmentsecrets';
  assert.match(opt(options, secretNs, 'DATABASE_USER'), /^arn:aws:secretsmanager:.*:secret:srca\/database\/app-role-AbCdEf:username$/);
  assert.match(opt(options, secretNs, 'DATABASE_PASSWORD'), /secret:srca\/database\/app-role-AbCdEf:password$/);
  for (const k of ['SESSION_SECRET', 'MFA_ENCRYPTION_KEY', 'ADMIN_EMAIL', 'ADMIN_PASSWORD']) assert.match(opt(options, secretNs, k), new RegExp(`secret:srca/app/settings-AbCdEf:${k}$`));
  const plainNs = 'aws:elasticbeanstalk:application:environment';
  assert.equal(opt(options, plainNs, 'PHOTO_BUCKET'), `srca-photos-${ACCOUNT}-us-west-2`, 'photos go to the private bucket');
  assert.equal(opt(options, plainNs, 'SITE_URL'), 'https://www.solomonrise-care.org', 'the site knows its own address (for links in emails)');
  assert.equal(opt(options, plainNs, 'DATABASE_INIT'), 'off'); assert.equal(opt(options, plainNs, 'DATABASE_TLS_MODE'), 'verify-full'); assert.equal(opt(options, plainNs, 'MFA_REQUIRED'), 'true');
  assert.equal(opt(options, plainNs, 'DATABASE_HOST'), 'srca-db.abc.us-west-2.rds.amazonaws.com');
  for (const secretName of ['DATABASE_PASSWORD', 'SESSION_SECRET', 'MFA_ENCRYPTION_KEY', 'ADMIN_PASSWORD']) assert.equal(opt(options, plainNs, secretName), undefined, `${secretName} must not be a plain-text property`);
  assert.match(s.read('ingress.txt'), /--group-id sg-0app --protocol tcp --port 80 --source-group sg-0lb/, 'only the load balancer may reach the servers, on port 80');
  assert.match(s.read('s3cp.txt'), /s3:\/\/elasticbeanstalk-us-west-2-123456789012\/srca-intex\/.*srca-intex-1\.2\.3\.zip/);
  assert.match(s.read('versions.txt'), /--version-label 1\.2\.3-\d{8}-\d{6}/);
  assert.equal(s.resources().ebUrl, 'http://srca-intex-prod.us-west-2.elasticbeanstalk.com');
  assert.match(r.out, /Health: Green/);
});

test('aws-40: the AI model id reaches the site only when asked for, and a plain deploy sets none', { skip }, () => {
  const plainNs = 'aws:elasticbeanstalk:application:environment';
  const off = readyForStep4(); assert.equal(off.run('aws-40-beanstalk.ps1', ['-Yes']).code, 0);
  assert.equal(opt(JSON.parse(off.read('eb-options.json')), plainNs, 'TRIAGE_MODEL_ID'), undefined, 'no model id unless asked: the helper stays on its keyword rules');
  const on = readyForStep4(); const r = on.run('aws-40-beanstalk.ps1', ['-Yes', '-TriageModelId', 'us.anthropic.test-model-v1']); assert.equal(r.code, 0, r.out);
  assert.equal(opt(JSON.parse(on.read('eb-options.json')), plainNs, 'TRIAGE_MODEL_ID'), 'us.anthropic.test-model-v1');
});

test('aws-40: the Anthropic API key is a Secrets Manager reference, added only when asked, and its value is never in the script', { skip }, () => {
  const secretNs = 'aws:elasticbeanstalk:application:environmentsecrets';
  const off = readyForStep4(); assert.equal(off.run('aws-40-beanstalk.ps1', ['-Yes']).code, 0);
  assert.equal(opt(JSON.parse(off.read('eb-options.json')), secretNs, 'ANTHROPIC_API_KEY'), undefined, 'no key unless asked');
  const on = readyForStep4(); const r = on.run('aws-40-beanstalk.ps1', ['-Yes', '-AnthropicApi']); assert.equal(r.code, 0, r.out);
  assert.match(opt(JSON.parse(on.read('eb-options.json')), secretNs, 'ANTHROPIC_API_KEY'), /^arn:aws:secretsmanager:.*:ANTHROPIC_API_KEY$/);
  assert.equal(opt(JSON.parse(on.read('eb-options.json')), 'aws:elasticbeanstalk:application:environment', 'ANTHROPIC_API_KEY'), undefined, 'never a plain property');
});

test('aws-40: running it again deploys the new zip instead of making a second environment, and an already-present rule is fine', { skip }, () => {
  const s = readyForStep4(); s.run('aws-40-beanstalk.ps1', ['-Yes']); s.write('dupe');
  const again = s.run('aws-40-beanstalk.ps1', ['-Yes']); assert.equal(again.code, 0, again.out);
  assert.equal((s.calls().match(/elasticbeanstalk create-environment/g) || []).length, 1); assert.match(s.read('eb-update.txt'), /--version-label 1\.2\.3-/);
  assert.match(again.out, /Already allowed/);
  const refreshed = JSON.parse(s.read('eb-update-options.json'));
  const refreshable = (o) => o.Namespace.startsWith('aws:elasticbeanstalk:application:') || ['aws:elasticbeanstalk:command', 'aws:elasticbeanstalk:cloudwatch:logs'].includes(o.Namespace);
  assert.ok(refreshed.length > 5 && refreshed.every(refreshable), 'an update refreshes only the properties, the deployment policy and log streaming, not the network or server settings');
  assert.equal(opt(refreshed, 'aws:elasticbeanstalk:command', 'DeploymentPolicy'), 'Rolling', 'a running environment gets rolling deploys too');
  assert.equal(opt(refreshed, 'aws:elasticbeanstalk:cloudwatch:logs', 'StreamLogs'), 'true', 'and log streaming');
  assert.equal(opt(refreshed, 'aws:elasticbeanstalk:application:environment', 'PHOTO_BUCKET'), `srca-photos-${ACCOUNT}-us-west-2`);
});

test('aws-40: -Delete needs the environment name typed, and leaves the database alone', { skip }, () => {
  const s = readyForStep4(); s.run('aws-40-beanstalk.ps1', ['-Yes']);
  assert.match(s.run('aws-40-beanstalk.ps1', ['-Delete'], 'nope\n').out, /Cancelled/); assert.doesNotMatch(s.calls(), /terminate-environment/);
  const gone = s.run('aws-40-beanstalk.ps1', ['-Delete'], 'srca-intex-prod\n'); assert.equal(gone.code, 0, gone.out);
  assert.match(s.calls(), /terminate-environment --environment-name srca-intex-prod/); assert.doesNotMatch(s.calls(), /delete-db-instance|delete-secret/);
});

// ------------------------------------------------------------------------------------------------------------------ the spending alarm (aws-05)
test('aws-05: -CheckOnly says what it would do and creates nothing', { skip }, () => {
  const s = sandbox(); const r = s.run('aws-05-budget.ps1', ['-CheckOnly', '-Email', 'me@example.com']);
  assert.equal(r.code, 0, r.out); assert.match(r.out, /\$25, \$50, \$75, \$90/); assert.doesNotMatch(s.calls(), /create-budget/);
});

test('aws-05: a $100 budget that counts spend BEFORE credits, with four email alerts, read back to prove it', { skip }, () => {
  const s = sandbox(); const r = s.run('aws-05-budget.ps1', ['-Yes', '-Email', 'me@example.com']);
  assert.equal(r.code, 0, r.out);
  const budget = JSON.parse(s.read('budget.json'));
  assert.equal(budget.BudgetLimit.Amount, '100'); assert.equal(budget.BudgetLimit.Unit, 'USD'); assert.equal(budget.TimeUnit, 'MONTHLY'); assert.equal(budget.BudgetType, 'COST');
  assert.equal(budget.CostTypes.IncludeCredit, false, 'credits must NOT be subtracted, or free credits would hide real usage and the alarm would never fire');
  assert.equal(budget.CostTypes.IncludeRefund, false);
  const alerts = JSON.parse(s.read('budget-notify.json'));
  assert.deepEqual(alerts.map((a) => a.Notification.Threshold), [25, 50, 75, 90]);
  for (const a of alerts) {
    assert.equal(a.Notification.NotificationType, 'ACTUAL'); assert.equal(a.Notification.ComparisonOperator, 'GREATER_THAN'); assert.equal(a.Notification.ThresholdType, 'ABSOLUTE_VALUE');
    assert.deepEqual(a.Subscribers, [{ SubscriptionType: 'EMAIL', Address: 'me@example.com' }]);
  }
  assert.match(r.out, /Counts credits: False/); assert.match(r.out, /confirm/i);
});

test('aws-05: -Limit scales the alert steps, a bad email stops before anything is made, and running twice makes one budget', { skip }, () => {
  const s = sandbox(); s.run('aws-05-budget.ps1', ['-Yes', '-Email', 'me@example.com', '-Limit', '40']);
  assert.deepEqual(JSON.parse(s.read('budget-notify.json')).map((a) => a.Notification.Threshold), [10, 20, 30, 36]);
  const again = s.run('aws-05-budget.ps1', ['-Yes', '-Email', 'me@example.com']);
  assert.equal(again.code, 0, again.out); assert.match(again.out, /Found it: 40/); assert.equal((s.calls().match(/budgets create-budget/g) || []).length, 1);
  const bad = sandbox(); const r = bad.run('aws-05-budget.ps1', ['-Yes', '-Email', 'not-an-email']);
  assert.equal(r.code, 1); assert.match(r.out, /does not look like an email/); assert.doesNotMatch(bad.calls(), /create-budget/);
});

test('aws-05: -Delete needs the budget name typed', { skip }, () => {
  const s = sandbox(); s.run('aws-05-budget.ps1', ['-Yes', '-Email', 'me@example.com']);
  assert.match(s.run('aws-05-budget.ps1', ['-Delete'], 'nope\n').out, /Cancelled/); assert.ok(s.has('budget.json'));
  assert.equal(s.run('aws-05-budget.ps1', ['-Delete'], 'srca-project-cap\n').code, 0); assert.ok(!s.has('budget.json'));
});

// ------------------------------------------------------------------------------------------------------------------ any teammate can deploy (aws-00)
/** A sandbox where the AWS environment exists (as the earlier scripts left it) but this computer has NO aws-resources.json: a teammate's laptop. */
function teammateLaptop() {
  const s = sandbox();
  s.write(`bucket-srca-photos-${ACCOUNT}-us-west-2`); s.write('profile-srca-eb-ec2-profile'); s.write('role-aws-elasticbeanstalk-service-role');
  s.write('secret-srca_database_app-role.json', '{}'); s.write('secret-srca_app_settings.json', '{}'); s.write('db', 'available\n'); s.write('status', 'CREATE_COMPLETE\n');
  return s;
}

test('aws-00: rebuilds aws-resources.json from AWS alone, with names and addresses only', { skip }, () => {
  const s = teammateLaptop(); const r = s.run('aws-00-find-resources.ps1');
  assert.equal(r.code, 0, r.out);
  const found = s.resources();
  assert.equal(found.photoBucket, `srca-photos-${ACCOUNT}-us-west-2`); assert.equal(found.ec2InstanceProfile, 'srca-eb-ec2-profile'); assert.equal(found.ebServiceRole, 'aws-elasticbeanstalk-service-role');
  assert.match(found.dbAppSecretArn, /^arn:aws:secretsmanager:.*:secret:srca\/database\/app-role/); assert.match(found.appSettingsSecretArn, /^arn:aws:secretsmanager:.*:secret:srca\/app\/settings/);
  assert.equal(found.dbEndpoint, 'srca-db.abc.us-west-2.rds.amazonaws.com'); assert.equal(found.siteUrl, 'https://www.solomonrise-care.org');
  assert.doesNotMatch(s.calls(), /get-secret-value/, 'it never reads a secret VALUE');
  assert.doesNotMatch(s.calls(), /\b(create|put|delete|update|attach|terminate)-/, 'it only looks');
  assert.match(r.out, /aws-40-beanstalk\.ps1 -CheckOnly/);
});

test('aws-00 then aws-40: a teammate who ran nothing before can deploy', { skip }, () => {
  const s = teammateLaptop();
  fs.writeFileSync(path.join(s.dir, 'package.json'), JSON.stringify({ name: 'srca-intex', version: '1.2.3' })); fs.mkdirSync(path.join(s.dir, 'dist')); fs.writeFileSync(path.join(s.dir, 'dist', 'srca-intex-1.2.3.zip'), 'zip');
  const before = s.run('aws-40-beanstalk.ps1', ['-Yes']); assert.equal(before.code, 1); assert.match(before.out, /aws-resources\.json has no/, 'without the file the deploy stops and says why');
  assert.equal(s.run('aws-00-find-resources.ps1').code, 0);
  const deploy = s.run('aws-40-beanstalk.ps1', ['-Yes']); assert.equal(deploy.code, 0, deploy.out); assert.match(deploy.out, /Health: Green/);
});

test('aws-00: names what is missing and saves nothing when this is the wrong account or the environment is not built', { skip }, () => {
  const s = sandbox(); const r = s.run('aws-00-find-resources.ps1');
  assert.equal(r.code, 1); assert.match(r.out, /Could not find:/); assert.match(r.out, /photo bucket/); assert.match(r.out, /different account/);
  assert.ok(!fs.existsSync(path.join(s.dir, 'infra', 'aws-resources.json')), 'nothing was saved');
});

// ------------------------------------------------------------------------------------------------------------------ email: aws-40 flags
test('aws-40 email: a new environment sends nothing by default; -EmailFrom turns on SES with the settings the site reads', { skip }, () => {
  const plainNs = 'aws:elasticbeanstalk:application:environment';
  const off = readyForStep4(); assert.equal(off.run('aws-40-beanstalk.ps1', ['-Yes']).code, 0);
  const offOptions = JSON.parse(off.read('eb-options.json'));
  assert.equal(opt(offOptions, plainNs, 'EMAIL_TRANSPORT'), 'console', 'a new environment writes email to the log instead of sending'); assert.equal(opt(offOptions, plainNs, 'EMAIL_FROM'), undefined);
  const on = readyForStep4();
  const r = on.run('aws-40-beanstalk.ps1', ['-Yes', '-EmailFrom', 'SR&C <no-reply@solomonrise-care.org>', '-EmailReplyTo', 'hello@solomonrise-care.org', '-NotifyEmail', 'a@x.org, b@x.org']); assert.equal(r.code, 0, r.out);
  const o = JSON.parse(on.read('eb-options.json'));
  assert.equal(opt(o, plainNs, 'EMAIL_TRANSPORT'), 'ses'); assert.equal(opt(o, plainNs, 'EMAIL_FROM'), 'SR&C <no-reply@solomonrise-care.org>');
  assert.equal(opt(o, plainNs, 'EMAIL_REPLY_TO'), 'hello@solomonrise-care.org'); assert.equal(opt(o, plainNs, 'INQUIRY_NOTIFY_EMAIL'), 'a@x.org,b@x.org', 'addresses are trimmed and joined');
});

test('aws-40 email: a plain redeploy of a RUNNING site can never switch real email back off', { skip }, () => {
  const plainNs = 'aws:elasticbeanstalk:application:environment';
  const s = readyForStep4(); assert.equal(s.run('aws-40-beanstalk.ps1', ['-Yes', '-EmailFrom', 'no-reply@solomonrise-care.org']).code, 0);
  const again = s.run('aws-40-beanstalk.ps1', ['-Yes']); assert.equal(again.code, 0, again.out);
  const refreshed = JSON.parse(s.read('eb-update-options.json'));
  assert.equal(opt(refreshed, plainNs, 'EMAIL_TRANSPORT'), undefined, 'the update does not touch EMAIL_TRANSPORT unless asked');
  assert.equal(opt(refreshed, plainNs, 'EMAIL_FROM'), undefined);
  const asked = s.run('aws-40-beanstalk.ps1', ['-Yes', '-EmailFrom', 'no-reply@solomonrise-care.org']); assert.equal(asked.code, 0, asked.out);
  assert.equal(opt(JSON.parse(s.read('eb-update-options.json')), plainNs, 'EMAIL_TRANSPORT'), 'ses', 'but asking for it on a running site does apply');
});

test('aws-40 email: a bad address stops before anything is created', { skip }, () => {
  for (const bad of [['-EmailFrom', 'not an address'], ['-EmailReplyTo', 'nope'], ['-NotifyEmail', 'good@x.org,bad']]) {
    const s = readyForStep4(); const r = s.run('aws-40-beanstalk.ps1', ['-Yes', ...bad]);
    assert.equal(r.code, 1, bad.join(' ')); assert.match(r.out, /not a valid address|is not valid/); assert.doesNotMatch(s.calls(), /create-environment/);
  }
});

// ------------------------------------------------------------------------------------------------------------------ email: aws-50-ses.ps1
const records = (s) => JSON.parse(fs.readFileSync(path.join(s.dir, 'infra', 'email-dns-records.json'), 'utf8')).records;

test('aws-50: -CheckOnly changes nothing', { skip }, () => {
  const s = sandbox(); const r = s.run('aws-50-ses.ps1', ['-CheckOnly']); assert.equal(r.code, 0, r.out);
  assert.doesNotMatch(s.calls(), /create-email-identity|put-email-identity|put-account-details|send-email/); assert.ok(!s.has('ses-identity'));
});

test('aws-50: creates the domain identity with DKIM once, sets the MAIL FROM domain, and lists exactly the DNS records to add', { skip }, () => {
  const s = sandbox(); const r = s.run('aws-50-ses.ps1', ['-Yes', '-DmarcReportEmail', 'reports@solomonrise-care.org']); assert.equal(r.code, 0, r.out);
  assert.match(s.calls(), /sesv2 create-email-identity --email-identity solomonrise-care\.org/); assert.match(s.read('ses-dkim-args.txt'), /RSA_2048_BIT/);
  assert.equal(s.read('ses-mailfrom').trim(), 'mail.solomonrise-care.org');
  const recs = records(s);
  assert.deepEqual(recs.filter((x) => x.type === 'CNAME').map((x) => [x.name, x.value]), ['tok1aaa', 'tok2bbb', 'tok3ccc'].map((t) => [`${t}._domainkey.solomonrise-care.org`, `${t}.dkim.amazonses.com`]));
  assert.deepEqual(recs.filter((x) => x.type === 'MX').map((x) => [x.name, x.value]), [['mail.solomonrise-care.org', '10 feedback-smtp.us-west-2.amazonses.com']]);
  assert.ok(recs.some((x) => x.type === 'TXT' && x.name === 'mail.solomonrise-care.org' && x.value === 'v=spf1 include:amazonses.com ~all'), 'SPF for the MAIL FROM domain');
  const dmarc = recs.find((x) => x.name === '_dmarc.solomonrise-care.org'); assert.equal(dmarc.type, 'TXT'); assert.match(dmarc.value, /^v=DMARC1; p=none; fo=1; rua=mailto:reports@solomonrise-care\.org$/, 'starts in watch-only mode');
  assert.ok(recs.filter((x) => x.type === 'CNAME').every((x) => !x.host.includes('solomonrise-care.org')), 'the HOST column is relative to the domain, which is what the registrar wants');
  assert.match(r.out, /SANDBOX/); assert.match(r.out, /not yet/);
  assert.ok(fs.existsSync(path.join(s.dir, 'infra', 'email-dns-records.txt')));
});

test('aws-50: running it again creates nothing a second time; a stricter DMARC policy is applied', { skip }, () => {
  const s = sandbox(); s.run('aws-50-ses.ps1', ['-Yes']);
  const again = s.run('aws-50-ses.ps1', ['-Yes', '-DmarcPolicy', 'quarantine']); assert.equal(again.code, 0, again.out);
  assert.equal((s.calls().match(/create-email-identity/g) || []).length, 1, 'one identity'); assert.equal((s.calls().match(/put-email-identity-mail-from-attributes/g) || []).length, 1, 'MAIL FROM set once');
  assert.match(records(s).find((x) => x.name.startsWith('_dmarc')).value, /p=quarantine/);
});

test('aws-50: a bad domain or address stops before anything is created', { skip }, () => {
  for (const bad of [['-Domain', 'not a domain'], ['-Domain', 'localhost'], ['-DmarcReportEmail', 'nope'], ['-TestTo', 'nope'], ['-MailFromSubdomain', 'a.b']]) {
    const s = sandbox(); const r = s.run('aws-50-ses.ps1', ['-Yes', ...bad]); assert.equal(r.code, 1, bad.join(' ')); assert.doesNotMatch(s.calls(), /create-email-identity/);
  }
});

test('aws-50: -RequestProduction asks AWS once, for transactional email only, and not at all when already in production', { skip }, () => {
  const s = sandbox(); const r = s.run('aws-50-ses.ps1', ['-Yes', '-RequestProduction']); assert.equal(r.code, 0, r.out);
  const req = s.read('ses-production-request.txt'); assert.match(req, /--production-access-enabled/); assert.match(req, /--mail-type TRANSACTIONAL/); assert.match(req, /--website-url https:\/\/www\.solomonrise-care\.org/);
  assert.match(req, /No marketing/, 'the request says what we will not do'); assert.doesNotMatch(req, /newsletter/i, 'and does not promise anything we have not built');
  const prod = sandbox(); prod.write('ses-production'); prod.run('aws-50-ses.ps1', ['-Yes', '-RequestProduction']);
  assert.doesNotMatch(prod.calls(), /put-account-details/);
});

test('aws-50: -TestTo sends nothing until the domain is verified, then sends one message from our own address; the sandbox refusal is explained', { skip }, () => {
  const s = sandbox(); const early = s.run('aws-50-ses.ps1', ['-Yes', '-TestTo', 'me@example.org']); assert.equal(early.code, 0, early.out);
  assert.match(early.out, /Not sent/); assert.doesNotMatch(s.calls(), /sesv2 send-email/);
  s.write('ses-verified'); const ok = s.run('aws-50-ses.ps1', ['-Yes', '-TestTo', 'me@example.org']); assert.equal(ok.code, 0, ok.out);
  assert.match(s.read('ses-send.txt'), /--from-email-address SR&C <no-reply@solomonrise-care\.org>/); assert.match(s.read('ses-send.txt'), /ToAddresses=me@example\.org/);
  assert.match(ok.out, /Can send:\s+yes/);
  s.write('ses-sandbox-reject'); const refused = s.run('aws-50-ses.ps1', ['-Yes', '-TestTo', 'stranger@example.org']); assert.equal(refused.code, 0, refused.out); assert.match(refused.out, /sandbox/i);
});

test('every infra script (now including aws-50) refuses to run when not signed in to AWS', { skip }, () => {
  const s = sandbox(); s.write('nologin'); const r = s.run('aws-50-ses.ps1', ['-Yes']); assert.equal(r.code, 1); assert.doesNotMatch(s.calls(), /create-email-identity/);
});
