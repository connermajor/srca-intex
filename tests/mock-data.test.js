// tests/mock-data.test.js: the production demo data (database/mock-data.sql) and its remover (database/mock-data-remove.sql).
// What matters, strictly: loading twice adds nothing the second time (no duplicates); the public numbers still come only from APPROVED
// entries (pending and rejected demo entries never count); no consent names reach the public JSON; every person is fictional; and the
// remover takes out exactly the demo rows, leaving other data (here, database/sample-data.sql standing in for real records) untouched.
// The DB part needs TEST_DATABASE_URL (this test wipes that database). The file checks run always.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { startApp, browser, attr } = require('./helpers');
const { runMockData } = require('../scripts/mock-data');
const { getRecordedResults } = require('../src/lib/results');
const { getBusinesses } = require('../src/lib/businesses');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', 'database', f), 'utf8');
const LOAD = read('mock-data.sql');
const REMOVE = read('mock-data-remove.sql');
const PREFIX = 'de300000-2026-4c00-8000-';
const skip = process.env.TEST_DATABASE_URL ? false : 'TEST_DATABASE_URL is not set';

// ---- File checks (no database) --------------------------------------------------------------------------------------------
test('every email is a reserved example address and every phone is a fictional 555-01xx number', () => {
  const emails = LOAD.match(/[a-z0-9._-]+@[a-z0-9.-]+/gi);
  assert.ok(emails.length > 20);
  for (const e of emails) assert.match(e, /@example\.(org|com)$/, e);
  for (const phone of LOAD.match(/'\+[\d ]+'/g) || []) assert.match(phone, /^'\+1 \d{3} 555 01\d\d'$/, phone);
});

test('the files run with plain psql or Node: no psql meta-commands, and each is one transaction', () => {
  for (const sql of [LOAD, REMOVE]) {
    assert.doesNotMatch(sql, /^\s*\\/m);
    assert.match(sql, /^BEGIN;/m);
    assert.match(sql, /^COMMIT;/m);
  }
});

test('the remover knows every demo person, organization, project and place the loader adds', () => {
  const block = (sql, start) => sql.slice(sql.indexOf(start));
  const emailsIn = (text) => new Set(text.match(/[a-z0-9._-]+@example\.(?:org|com)/g));
  // Contacts and staff: every email in the loader appears in the remover.
  for (const e of emailsIn(LOAD)) assert.ok(REMOVE.includes(`'${e}'`), `remover misses ${e}`);
  // Projects and organizations: every name inserted appears in the remover.
  const projects = [...block(LOAD, 'INSERT INTO projects').split('INSERT INTO field_entries')[0].matchAll(/\('(?:education|basic_human_needs|job_creation)',\s*'(?:[^']|'')+',\s*'(?:[^']|'')+',\s*'((?:[^']|'')+)'/g)].map((m) => m[1]);
  assert.equal(projects.length, 12);
  for (const p of projects) assert.ok(REMOVE.includes(`'${p}'`), `remover misses project ${p}`);
  const orgs = [...block(LOAD, 'INSERT INTO partner_orgs').split('ON CONFLICT')[0].matchAll(/\('((?:[^']|'')+)',\s*'(?:foundation|family_trust|university|business|ngo|church)'/g)].map((m) => m[1]);
  assert.equal(orgs.length, 6);
  for (const o of orgs) assert.ok(REMOVE.includes(`'${o}'`), `remover misses organization ${o}`);
  // Field entries: every client id carries the prefix the remover deletes by.
  const ids = LOAD.match(/'[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'/g);
  for (const id of ids) assert.ok(id.startsWith(`'${PREFIX}`), id);
});

// ---- Against a real database ----------------------------------------------------------------------------------------------
let app;
const q = async (sql, params) => (await app.pool.query(sql, params)).rows;
const TABLES = ['users', 'locations', 'partner_orgs', 'contacts', 'contact_tags', 'contact_consents', 'subscribers', 'inquiries', 'inquiry_pillars',
  'inquiry_support_types', 'inquiry_triage', 'interactions', 'projects', 'donations', 'field_entries', 'field_entry_metrics', 'field_entry_photos', 'receipts'];
async function counts() {
  const out = {};
  for (const t of TABLES) out[t] = (await q(`SELECT count(*)::int AS n FROM ${t}`))[0].n;   // table names come from the list above, never a request
  return out;
}
let beforeMock, sampleRecorded;

before(async () => {
  if (skip) return;
  app = await startApp();
  // Stand-in for "real" data already in the database, overlapping on places (Honiara, Auki, Gizo ...), so we see the demo rows share them safely.
  await app.pool.query(read('sample-data.sql'));
  beforeMock = await counts();
  sampleRecorded = await getRecordedResults(app.pool);
});
after(async () => { if (app) await app.close(); });

test('loading twice adds nothing the second time', { skip }, async () => {
  await runMockData(app.pool, 'load');
  const once = await counts();
  await runMockData(app.pool, 'load');
  assert.deepEqual(await counts(), once);
  assert.equal((await q(`SELECT count(*)::int AS n FROM field_entries WHERE field_entry_client_id::text LIKE $1`, [`${PREFIX}%`]))[0].n, 40);
  assert.ok(once.contacts > beforeMock.contacts && once.inquiries > beforeMock.inquiries && once.interactions > beforeMock.interactions);
  // Places are shared, not doubled: no town appears twice in the same province.
  assert.equal((await q('SELECT count(*)::int AS n FROM (SELECT 1 FROM locations GROUP BY lower(location_town), lower(location_province) HAVING count(*) > 1) d'))[0].n, 0);
  assert.equal((await q("SELECT count(*)::int AS n FROM audit_log WHERE action = 'mock_data_load'"))[0].n, 2);
});

test('every person in the demo data has recorded consent, and so does every demo entry with people or a child', { skip }, async () => {
  const noConsent = await q(`SELECT c.contact_email FROM contacts c WHERE c.contact_email LIKE '%@example.%'
                              AND NOT EXISTS (SELECT 1 FROM contact_consents k WHERE k.contact_id = c.contact_id)
                              AND c.contact_email NOT IN ('ruth.ngata@example.com')`);   // sample-data.sql's own "consent not recorded yet" example
  assert.deepEqual(noConsent, []);
  const entries = await q(`SELECT field_entry_client_id FROM field_entries WHERE field_entry_client_id::text LIKE $1
                             AND (field_entry_includes_child AND NOT field_entry_guardian_consent
                                  OR field_entry_type IN ('people_served', 'story', 'business_metrics') AND NOT field_entry_consent_recorded)`, [`${PREFIX}%`]);
  assert.deepEqual(entries, []);
  assert.equal((await q(`SELECT count(*)::int AS n FROM field_entry_photos ph JOIN field_entries f USING (field_entry_id) WHERE f.field_entry_client_id::text LIKE $1`, [`${PREFIX}%`]))[0].n, 0);
});

test('public numbers count only approved entries: the demo adds exactly its approved work since the baseline', { skip }, async () => {
  const [expected] = await q(`SELECT count(*)::int AS entries,
        coalesce(sum(m.metric_value) FILTER (WHERE m.metric_type = 'people_served'), 0)::int AS people
      FROM field_entries f LEFT JOIN field_entry_metrics m USING (field_entry_id)
     WHERE f.field_entry_client_id::text LIKE $1 AND f.field_entry_review_status = 'approved' AND f.field_entry_date > '2026-11-30'
       AND (m.metric_type IS NULL OR m.metric_type = 'people_served')`, [`${PREFIX}%`]);
  const recorded = await getRecordedResults(app.pool);
  assert.equal(recorded.entries, sampleRecorded.entries + expected.entries);
  assert.equal(recorded.peopleServed, sampleRecorded.peopleServed + expected.people);
  assert.ok(expected.entries > 0, 'some demo work falls after the baseline, so the home page shows recorded results');
  const home = (await browser(app.base).get('/')).text;
  assert.equal(Number(attr(home, 'data-entries')), recorded.entries);
});

test('the map shows each demo project with approved work, with counts from approved entries only, and nothing private', { skip }, async () => {
  const res = await browser(app.base).get('/api/map');
  const map = JSON.parse(res.text);
  const approved = await q(`SELECT p.project_name, count(*)::int AS n FROM field_entries f JOIN projects p USING (project_id)
                             WHERE f.field_entry_client_id::text LIKE $1 AND f.field_entry_review_status = 'approved' GROUP BY 1`, [`${PREFIX}%`]);
  for (const row of approved) {
    const card = map.projects.find((p) => p.name === row.project_name);
    assert.ok(card, `${row.project_name} is on the map`);
    assert.equal(card.entryCount, row.n, `${row.project_name} counts approved entries only`);
  }
  // Lata has only pending entries and the Gizo bakery is only planned: neither is on the map yet.
  assert.ok(!map.projects.some((p) => p.name === 'Lata Water Tanks' || p.name === 'Gizo Market Bakery'));
  assert.ok(!map.sites.some((s) => s.name === 'Lata'));
  for (const secret of ['Village chief', 'Homeowners', 'Café team members', 'PHONE-2', 'Recorded twice']) assert.ok(!res.text.includes(secret), secret);
});

test('Our Businesses shows the two SR&C businesses with their latest approved monthly figures', { skip }, async () => {
  const list = await getBusinesses(app.pool);
  const cafe = list.find((b) => b.name === 'SR&C Café and Shave Ice Shop');
  const farm = list.find((b) => b.name === 'SR&C Farm and Gardens');
  assert.equal(cafe.employees.value, 6);
  assert.equal(cafe.monthlyRevenueSbd.value, 12850);
  assert.equal(farm.monthlyRevenueSbd.value, 5250);
  assert.ok(!list.some((b) => b.name === 'Gizo Market Bakery'), 'a planned business is not listed');
});

test('the remover takes out exactly the demo rows, twice safely, and leaves the other data as it was', { skip }, async () => {
  await runMockData(app.pool, 'remove');
  assert.deepEqual(await counts(), beforeMock);
  await runMockData(app.pool, 'remove');
  assert.deepEqual(await counts(), beforeMock);
  assert.deepEqual(await getRecordedResults(app.pool).then((r) => [r.entries, r.peopleServed]), [sampleRecorded.entries, sampleRecorded.peopleServed]);
  assert.equal((await q("SELECT count(*)::int AS n FROM audit_log WHERE action = 'mock_data_remove'"))[0].n, 2);
  // And it loads cleanly again afterwards (for a second rehearsal).
  await runMockData(app.pool, 'load');
  assert.equal((await q(`SELECT count(*)::int AS n FROM field_entries WHERE field_entry_client_id::text LIKE $1`, [`${PREFIX}%`]))[0].n, 40);
});
