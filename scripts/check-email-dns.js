// scripts/check-email-dns.js: checks that the email DNS records from infra/aws-50-ses.ps1 are really visible on the internet.
//   node scripts/check-email-dns.js                      reads infra/email-dns-records.json
//   node scripts/check-email-dns.js --file path.json     reads another file
// For each record it says OK, MISSING (not published yet, or not spread yet) or WRONG (published, but with a different value). Exit code 0 only when
// every record is OK. It also warns about the one mistake registrars make easy: TWO SPF records on the same name (mail systems then ignore both).
// No AWS, no password: it only asks public DNS. A new record can take minutes to hours to appear, so run it again before worrying.
const fs = require('node:fs');
const path = require('node:path');
const dns = require('node:dns').promises;

const clean = (v) => String(v).trim().replace(/\.$/, '').toLowerCase();
/** DMARC and SPF text compared without caring about spaces after ";" or letter case in the tag names. */
const squash = (v) => String(v).replace(/\s*;\s*/g, ';').replace(/\s+/g, ' ').trim().toLowerCase().replace(/;$/, '');

/** Ask DNS. Returns a list of strings for the record type, or [] when there is no such record. `resolver` is injectable for tests. */
async function lookup(record, resolver) {
  try {
    if (record.type === 'CNAME') return (await resolver.resolveCname(record.name)).map(clean);
    if (record.type === 'MX') return (await resolver.resolveMx(record.name)).map((m) => `${m.priority} ${clean(m.exchange)}`);
    if (record.type === 'TXT') return (await resolver.resolveTxt(record.name)).map((chunks) => chunks.join(''));
  } catch (err) { if (['ENODATA', 'ENOTFOUND', 'NXDOMAIN', 'SERVFAIL'].includes(err.code)) return []; throw err; }
  throw new Error(`Unknown record type ${record.type}`);
}

/** @returns {Promise<{ results: {record: object, status: 'OK'|'MISSING'|'WRONG', found: string[]}[], warnings: string[] }>} */
async function checkRecords(records, resolver = dns) {
  const results = [];
  for (const record of records) {
    const found = await lookup(record, resolver);
    const same = record.type === 'TXT' ? (a, b) => squash(a) === squash(b) : (a, b) => clean(a) === clean(b);
    const status = found.some((f) => same(f, record.value)) ? 'OK' : (found.length ? 'WRONG' : 'MISSING');
    results.push({ record, status, found });
  }
  const warnings = [];
  for (const name of [...new Set(records.filter((r) => r.type === 'TXT').map((r) => r.name))]) {
    const found = await lookup({ type: 'TXT', name }, resolver);
    const spf = found.filter((t) => /^v=spf1\b/i.test(t));
    if (spf.length > 1) warnings.push(`${name} has ${spf.length} SPF records. There must be exactly one: merge them into a single record.`);
    const dmarc = found.filter((t) => /^v=dmarc1\b/i.test(t));
    if (dmarc.length > 1) warnings.push(`${name} has ${dmarc.length} DMARC records. There must be exactly one: delete the extra one, and EDIT the other (a second record makes mail systems ignore DMARC).`);
  }
  return { results, warnings };
}

async function main() {
  const i = process.argv.indexOf('--file');
  const file = i > 0 ? process.argv[i + 1] : path.join(__dirname, '..', 'infra', 'email-dns-records.json');
  if (!fs.existsSync(file)) { console.error(`Cannot find ${file}. Run  pwsh ./infra/aws-50-ses.ps1  first; it writes the list of records.`); process.exit(2); }
  const { domain, records } = JSON.parse(fs.readFileSync(file, 'utf8'));
  console.log(`Checking ${records.length} email DNS records for ${domain} ...\n`);
  const { results, warnings } = await checkRecords(records);
  for (const { record, status, found } of results) {
    console.log(`${status.padEnd(8)} ${record.type.padEnd(6)} ${record.name}`);
    if (status === 'WRONG') console.log(`           expected: ${record.value}\n           found:    ${found.join('  |  ')}`);
    if (status === 'WRONG' && record.name.startsWith('_dmarc.')) console.log('           A DMARC record is already there (registrars add one). EDIT that record to the expected value; do NOT add a second one.');
  }
  for (const w of warnings) console.log(`\nWARNING: ${w}`);
  const bad = results.filter((r) => r.status !== 'OK').length;
  console.log(bad ? `\n${bad} of ${results.length} not right yet. New records can take minutes to hours to appear; run this again, and check the HOST you typed at the registrar.` : '\nAll records are visible. Run aws-50-ses.ps1 again: SES should now say DKIM SUCCESS and "Can send: yes".');
  process.exit(bad || warnings.length ? 1 : 0);
}
if (require.main === module) main().catch((e) => { console.error(e.message); process.exit(2); });
module.exports = { checkRecords, squash };
