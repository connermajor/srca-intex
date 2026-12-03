// tests/check-email-dns.test.js: scripts/check-email-dns.js with a fake DNS resolver (no network).
// What matters: a record is OK only when the right value is published, a wrong value is called WRONG (not OK), nothing published is MISSING,
// formatting differences a registrar introduces do not cause false alarms, and two SPF records on one name are flagged.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { checkRecords } = require('../scripts/check-email-dns');

const RECORDS = [
  { type: 'CNAME', name: 'tok1._domainkey.example.org', value: 'tok1.dkim.amazonses.com' },
  { type: 'MX', name: 'mail.example.org', value: '10 feedback-smtp.us-west-2.amazonses.com' },
  { type: 'TXT', name: 'mail.example.org', value: 'v=spf1 include:amazonses.com ~all' },
  { type: 'TXT', name: '_dmarc.example.org', value: 'v=DMARC1; p=none; fo=1; rua=mailto:r@example.org' },
];
const notFound = () => Object.assign(new Error('queryTxt ENODATA'), { code: 'ENODATA' });
/** A resolver built from a plain table: { 'CNAME name': [...], 'TXT name': [[chunks]...], 'MX name': [{priority, exchange}] }. */
const fake = (table) => ({
  resolveCname: async (n) => table[`CNAME ${n}`] || (() => { throw notFound(); })(),
  resolveMx: async (n) => table[`MX ${n}`] || (() => { throw notFound(); })(),
  resolveTxt: async (n) => table[`TXT ${n}`] || (() => { throw notFound(); })(),
});
const GOOD = {
  'CNAME tok1._domainkey.example.org': ['tok1.dkim.amazonses.com.'],
  'MX mail.example.org': [{ priority: 10, exchange: 'feedback-smtp.us-west-2.amazonses.com' }],
  'TXT mail.example.org': [['v=spf1 include:amazonses.com ~all']],
  'TXT _dmarc.example.org': [['v=DMARC1; p=none; fo=1; rua=mailto:r@example.org']],
};
const statuses = async (table) => (await checkRecords(RECORDS, fake(table))).results.map((r) => r.status);

test('everything published correctly: all OK, no warnings (a trailing dot on a CNAME is fine)', async () => {
  const out = await checkRecords(RECORDS, fake(GOOD));
  assert.deepEqual(out.results.map((r) => r.status), ['OK', 'OK', 'OK', 'OK']); assert.deepEqual(out.warnings, []);
});

test('nothing published: every record is MISSING', async () => assert.deepEqual(await statuses({}), ['MISSING', 'MISSING', 'MISSING', 'MISSING']));

test('SAFETY: a record with the WRONG value is never reported OK', async () => {
  const bad = { ...GOOD, 'CNAME tok1._domainkey.example.org': ['someone-else.example.com.'], 'TXT mail.example.org': [['v=spf1 include:other.example ~all']] };
  assert.deepEqual(await statuses(bad), ['WRONG', 'OK', 'WRONG', 'OK']);
});

test('a long TXT split into pieces by the registrar, and spacing or capitals differing, still match', async () => {
  const t = { ...GOOD, 'TXT _dmarc.example.org': [['v=DMARC1;p=none;', 'fo=1; RUA=mailto:r@example.org;']] };
  assert.equal((await statuses(t))[3], 'OK');
});

test('a different MX priority is WRONG', async () => assert.equal((await statuses({ ...GOOD, 'MX mail.example.org': [{ priority: 20, exchange: 'feedback-smtp.us-west-2.amazonses.com' }] }))[1], 'WRONG'));

test('SAFETY: two SPF records on one name are flagged, because mail systems then ignore both', async () => {
  const two = { ...GOOD, 'TXT mail.example.org': [['v=spf1 include:amazonses.com ~all'], ['v=spf1 include:_spf.google.com ~all']] };
  const out = await checkRecords(RECORDS, fake(two));
  assert.equal(out.warnings.length, 1); assert.match(out.warnings[0], /mail\.example\.org.*2 SPF records/);
});

test('an unexpected DNS failure is raised, not hidden as "missing"', async () => {
  const broken = { ...fake(GOOD), resolveCname: async () => { throw Object.assign(new Error('network down'), { code: 'ECONNREFUSED' }); } };
  await assert.rejects(checkRecords(RECORDS, broken), /network down/);
});

test('SAFETY: two DMARC records on one name are flagged (adding one next to the registrar\'s own would break DMARC), and an existing different one is WRONG, not OK', async () => {
  const two = { ...GOOD, 'TXT _dmarc.example.org': [['v=DMARC1; p=reject; sp=reject; adkim=s; aspf=s'], ['v=DMARC1; p=none; fo=1; rua=mailto:r@example.org']] };
  const out = await checkRecords(RECORDS, fake(two));
  assert.equal(out.results[3].status, 'OK'); assert.equal(out.warnings.length, 1); assert.match(out.warnings[0], /_dmarc\.example\.org.*2 DMARC records/);
  const existing = await checkRecords(RECORDS, fake({ ...GOOD, 'TXT _dmarc.example.org': [['v=DMARC1; p=reject; sp=reject; adkim=s; aspf=s']] }));
  assert.equal(existing.results[3].status, 'WRONG'); assert.deepEqual(existing.warnings, []);
});
