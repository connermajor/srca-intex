// tests/cfn.test.js: guards the one network rule the IS 404 brief makes explicit: our VPC must not overlap the labs'
// 10.10.0.0/16, and every subnet must sit inside our VPC without overlapping another subnet.
// (The template itself is also checked with cfn-lint; see docs/is404/aws-setup-guide.md.)
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// Windows checks files out with CRLF line endings; normalize so the patterns below work the same everywhere (they did not, for a teammate on Windows).
const template = fs.readFileSync(path.join(__dirname, '..', 'infra', 'srca-network.yaml'), 'utf8').replace(/\r\n/g, '\n');

/** Read a parameter's Default value from the template text. */
const defaultOf = (name) => {
  const match = template.match(new RegExp(`\\n  ${name}:\\n(?:    .*\\n)*?    Default: (\\S+)`));
  assert.ok(match, `${name} has a Default`);
  return match[1];
};
const range = (cidr) => {
  const [ip, bits] = cidr.split('/');
  const base = ip.split('.').reduce((n, o) => n * 256 + Number(o), 0);
  const size = 2 ** (32 - Number(bits));
  const start = Math.floor(base / size) * size;
  return [start, start + size - 1];
};
const overlaps = (a, b) => a[0] <= b[1] && b[0] <= a[1];

test('the VPC does not overlap the IS 404 lab range 10.10.0.0/16', () => {
  assert.equal(overlaps(range(defaultOf('VpcCidr')), range('10.10.0.0/16')), false);
});

test('every subnet is inside the VPC and none overlap each other', () => {
  const vpc = range(defaultOf('VpcCidr'));
  const subnets = ['PublicSubnet1Cidr', 'PublicSubnet2Cidr', 'PrivateSubnet1Cidr', 'PrivateSubnet2Cidr'].map((n) => range(defaultOf(n)));
  for (const s of subnets) assert.ok(s[0] >= vpc[0] && s[1] <= vpc[1], 'subnet inside the VPC');
  for (let i = 0; i < subnets.length; i += 1) for (let j = i + 1; j < subnets.length; j += 1) assert.equal(overlaps(subnets[i], subnets[j]), false);
});

test('the database security group is never open to the whole internet', () => {
  assert.doesNotMatch(template, /CidrIp:\s*0\.0\.0\.0\/0/, 'no security group rule uses 0.0.0.0/0');
  assert.match(template, /DbIngressFromApp/); assert.match(template, /DbIngressFromAdmin/);
});
