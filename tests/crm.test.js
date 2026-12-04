// =====================================================================================================
// tests/crm.test.js: the lite CRM (src/routes/crm.js, src/lib/crm.js, db/migrations/003_crm.sql).
//   * pure rules (validation, tags, filters) need no database and always run
//   * end-to-end tests drive the real app against a throwaway PostgreSQL database (TEST_DATABASE_URL; it is WIPED)
// Covers: role enforcement (viewer cannot edit, non-admin cannot export or delete), audit entries for every change and
// export, duplicate-email handling (staff form AND the public inquiry entry point), consent, and CSV injection safety.
// =====================================================================================================
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crm = require('../src/lib/crm');
const { initDb } = require('../src/initDb');
const { startApp, browser } = require('./helpers');

// ---- pure rules -------------------------------------------------------------------------------------------------------
const goodContact = (over = {}) => ({
  contact_first_name: ' Ada ', contact_last_name: 'Lovelace', contact_email: ' ADA@Example.COM ', contact_phone: '+1 801 555 0100',
  contact_job_title: '', contact_country_or_state: 'Fiji', partner_org_id: '', contact_type: 'donor', contact_stage: 'new',
  contact_owner_id: '', tags: 'Board Referral, gizo-pilot, board referral', consent_given: 'yes', consent_method: 'email', ...over,
});

test('CRM rules: a good contact is cleaned up (lowercase email, tidy de-duplicated tags)', () => {
  const { values, errors } = crm.validateContact(goodContact(), { isNew: true });
  assert.deepEqual(errors, {});
  assert.equal(values.contact_email, 'ada@example.com');
  assert.equal(values.contact_first_name, 'Ada');
  assert.deepEqual(values.tags, ['board-referral', 'gizo-pilot']);
  assert.equal(values.consent_given, true);
});

test('CRM rules: bad input gets a friendly message per field, and forged ids are refused', () => {
  const { errors } = crm.validateContact(goodContact({
    contact_first_name: '', contact_email: 'not-an-email', contact_phone: 'abc', contact_country_or_state: 'Atlantis', contact_type: 'boss',
    contact_stage: 'won', partner_org_id: '99', contact_owner_id: "1 OR 1=1", tags: 'ok, <script>', consent_given: '', consent_method: 'carrier-pigeon',
  }), { isNew: true, orgIds: new Set([1]), userIds: new Set([1]) });
  for (const k of ['contact_first_name', 'contact_email', 'contact_phone', 'contact_country_or_state', 'contact_type', 'contact_stage', 'partner_org_id',
    'contact_owner_id', 'tags', 'consent_given', 'consent_method']) assert.ok(errors[k], `${k} has an error`);
  // Editing does not ask for consent again (it is changed on the contact's page, with history).
  assert.equal(crm.validateContact(goodContact({ consent_given: '' })).errors.consent_given, undefined);
});

test('CRM rules: interactions need a real, non-future date; follow-ups are optional', () => {
  const ok = crm.validateInteraction({ interaction_type: 'messenger', interaction_date: '2026-12-01', interaction_summary: 'Hello', interaction_follow_up_date: '' }, { today: '2026-12-02' });
  assert.deepEqual(ok.errors, {}); assert.equal(ok.values.interaction_follow_up_date, null);
  const bad = crm.validateInteraction({ interaction_type: 'fax', interaction_date: '2026-02-31', interaction_summary: '  ', interaction_follow_up_date: 'soon' }, { today: '2026-12-02' });
  for (const k of ['interaction_type', 'interaction_date', 'interaction_summary', 'interaction_follow_up_date']) assert.ok(bad.errors[k], k);
  assert.ok(crm.validateInteraction({ interaction_type: 'call', interaction_date: '2026-12-09', interaction_summary: 'x' }, { today: '2026-12-02' }).errors.interaction_date, 'future date refused');
});

test('CRM rules: list filters ignore anything unknown instead of trusting it', () => {
  const f = crm.readFilters({ q: ` ${'x'.repeat(200)}`, type: 'donor', stage: "new'; DROP TABLE contacts; --", owner: 'abc', tag: 'Gizo Pilot', due: '1', pillar: ['education'] });
  assert.equal(f.q.length, 80); assert.equal(f.type, 'donor'); assert.equal(f.stage, ''); assert.equal(f.owner, ''); assert.equal(f.tag, 'gizo-pilot');
  assert.equal(f.due, true); assert.equal(f.pillar, '');
});

// ---- end to end -------------------------------------------------------------------------------------------------------
describe('CRM end to end', { skip: !process.env.TEST_DATABASE_URL && 'set TEST_DATABASE_URL to run the CRM end-to-end tests' }, () => {
  let ctx;
  const people = {};
  before(async () => {
    ctx = await startApp();
    // One editor and one viewer, created directly (the users screen itself is tested in site.test.js).
    const bcrypt = require('bcryptjs');
    const hash = await bcrypt.hash('Passw0rd-test', 4);
    for (const role of ['editor', 'viewer']) {
      const email = `crm-${role}@example.com`;
      const { rows: [row] } = await ctx.pool.query(
        "INSERT INTO users (user_email, user_password, user_first_name, user_last_name, user_role) VALUES ($1, $2, 'Test', $3, $3) RETURNING user_id", [email, hash, role]);
      people[role] = { id: row.user_id, email, password: 'Passw0rd-test' };
    }
  });
  after(async () => { await ctx.close(); });

  const signIn = async (who) => { const b = browser(ctx.base); if (who === 'admin') await b.login(); else await b.login(people[who].email, people[who].password); return b; };
  const auditRows = async (action) => (await ctx.pool.query('SELECT actor_email, detail FROM audit_log WHERE action = $1 ORDER BY audit_id', [action])).rows;
  const count = async (sql, params = []) => (await ctx.pool.query(sql, params)).rows[0].n;
  const newContact = (over = {}) => ({ ...goodContact(), contact_email: 'ada@example.com', tags: 'board referral', ...over });

  test('the migration is safe to run twice and backfills inquiry consent once', async () => {
    const { rows: [c] } = await ctx.pool.query("INSERT INTO contacts (contact_first_name, contact_email) VALUES ('Old', 'old@example.com') RETURNING contact_id");
    await ctx.pool.query("INSERT INTO inquiries (contact_id, inquiry_type, inquiry_message, inquiry_consent_to_contact) VALUES ($1, 'other', 'An inquiry from before the CRM.', TRUE)", [c.contact_id]);
    const quiet = { log() {}, warn() {}, error() {} };
    await initDb(ctx.pool, {}, quiet);
    await initDb(ctx.pool, {}, quiet);
    assert.equal(await count("SELECT count(*)::int AS n FROM contact_consents WHERE contact_id = $1 AND consent_type = 'contact'", [c.contact_id]), 1);
    await ctx.pool.query('DELETE FROM inquiries; DELETE FROM contacts;');
  });

  test('ROLES: a viewer can read the CRM but cannot add, edit, log, record consent, export or delete', async () => {
    const admin = await signIn('admin');
    assert.equal((await admin.submit('/admin/crm/new', '/admin/crm', newContact())).status, 302);
    const id = (await ctx.pool.query("SELECT contact_id FROM contacts WHERE contact_email = 'ada@example.com'")).rows[0].contact_id;

    const viewer = await signIn('viewer');
    assert.equal((await viewer.get('/admin/crm')).status, 200);
    const page = await viewer.get(`/admin/crm/${id}`);
    assert.equal(page.status, 200);
    assert.match(page.text, /Ada Lovelace/);
    assert.doesNotMatch(page.text, /Edit Contact|Log an Interaction|Record Consent|Export CSV|>\s*Delete/, 'no change buttons are drawn for a viewer');
    assert.equal((await viewer.get('/admin/crm/new')).status, 403);
    assert.equal((await viewer.get(`/admin/crm/${id}/edit`)).status, 403);
    // Even with a valid CSRF token, every change is refused on the server.
    const before = await count('SELECT count(*)::int AS n FROM interactions');
    assert.equal((await viewer.submit('/admin/crm', '/admin/crm', newContact({ contact_email: 'sneaky@example.com' }))).status, 403);
    assert.equal((await viewer.submit('/admin/crm', `/admin/crm/${id}`, newContact({ contact_first_name: 'Hacked' }))).status, 403);
    assert.equal((await viewer.submit('/admin/crm', `/admin/crm/${id}/interactions`, { interaction_type: 'call', interaction_date: '2026-12-01', interaction_summary: 'x' })).status, 403);
    assert.equal((await viewer.submit('/admin/crm', `/admin/crm/${id}/consent`, { consent_type: 'contact', consent_given: 'no', consent_method: 'email' })).status, 403);
    assert.equal((await viewer.submit('/admin/crm', `/admin/crm/${id}/delete`, {})).status, 403);
    assert.equal((await viewer.get('/admin/crm/export.csv')).status, 403);
    assert.equal(await count('SELECT count(*)::int AS n FROM interactions'), before);
    assert.equal(await count("SELECT count(*)::int AS n FROM contacts WHERE contact_first_name = 'Hacked' OR contact_email = 'sneaky@example.com'"), 0);
  });

  test('ROLES: an editor can add, edit, log and record consent, but cannot export or delete', async () => {
    const editor = await signIn('editor');
    const r = await editor.submit('/admin/crm/new', '/admin/crm', newContact({ contact_email: 'grace@example.com', contact_first_name: 'Grace', contact_last_name: 'Hopper' }));
    assert.equal(r.status, 302);
    const id = Number(r.location.split('/').pop());
    assert.equal((await editor.submit(`/admin/crm/${id}/edit`, `/admin/crm/${id}`, newContact({ contact_email: 'grace@example.com', contact_first_name: 'Grace', contact_last_name: 'Hopper', contact_stage: 'in_conversation' }))).status, 302);
    assert.equal((await editor.submit(`/admin/crm/${id}`, `/admin/crm/${id}/interactions`,
      { interaction_type: 'email', interaction_date: '2026-12-01', interaction_summary: 'Sent the annual report.', interaction_follow_up_date: '2026-12-10' })).status, 302);
    assert.equal((await editor.submit(`/admin/crm/${id}`, `/admin/crm/${id}/consent`, { consent_type: 'newsletter', consent_given: 'yes', consent_method: 'email' })).status, 302);
    assert.equal((await editor.get('/admin/crm/export.csv')).status, 403, 'editors cannot export');
    assert.equal((await editor.submit(`/admin/crm/${id}`, `/admin/crm/${id}/delete`, {})).status, 403, 'editors cannot delete');
    const iid = (await ctx.pool.query('SELECT interaction_id FROM interactions WHERE contact_id = $1', [id])).rows[0].interaction_id;
    assert.equal((await editor.submit(`/admin/crm/${id}`, `/admin/crm/${id}/interactions/${iid}/delete`, {})).status, 403, 'editors cannot remove timeline entries');
    assert.equal(await count('SELECT count(*)::int AS n FROM contacts WHERE contact_id = $1', [id]), 1);
    // The newsletter consent also put them on the newsletter list.
    assert.equal(await count("SELECT count(*)::int AS n FROM subscribers WHERE subscriber_email = 'grace@example.com' AND subscriber_unsubscribed_at IS NULL"), 1);
  });

  test('DUPLICATES: the same email (in any case) is refused on add and on edit, with a link to the existing contact', async () => {
    const admin = await signIn('admin');
    const existing = (await ctx.pool.query("SELECT contact_id FROM contacts WHERE contact_email = 'ada@example.com'")).rows[0].contact_id;
    const before = await count('SELECT count(*)::int AS n FROM contacts');
    const r = await admin.submit('/admin/crm/new', '/admin/crm', newContact({ contact_email: '  ADA@EXAMPLE.com ' }));
    assert.equal(r.status, 422);
    assert.match(r.text, /already in the CRM/);
    assert.match(r.text, new RegExp(`href="/admin/crm/${existing}"`), 'links to the existing contact');
    assert.match(r.text, /aria-invalid="true"[^>]*aria-describedby="[^"]*contact_email-error/, 'the error is tied to the email field');
    assert.equal(await count('SELECT count(*)::int AS n FROM contacts'), before, 'no second contact');
    const grace = (await ctx.pool.query("SELECT contact_id FROM contacts WHERE contact_email = 'grace@example.com'")).rows[0].contact_id;
    const e = await admin.submit(`/admin/crm/${grace}/edit`, `/admin/crm/${grace}`, newContact({ contact_email: 'Ada@Example.com', contact_first_name: 'Grace' }));
    assert.equal(e.status, 422); assert.match(e.text, /Another contact already uses this email/);
    assert.equal((await ctx.pool.query('SELECT contact_email FROM contacts WHERE contact_id = $1', [grace])).rows[0].contact_email, 'grace@example.com');
  });

  test('DUPLICATES: a repeat sender on the public inquiry form is matched by email, never duplicated, and staff edits are kept', async () => {
    const inquiry = (over = {}) => ({ inquiry_type: 'donor', name: 'Ada Lovelace', email: 'ada@example.com', phone: '+1 555 0100 22', country_state: 'Fiji',
      pillars: ['education', 'job_creation'], support_types: ['funding'], giving_range: 'under_500', message: 'Happy to help with school fees.',
      newsletter_opt_in: false, consent_to_contact: true, source_page: '/get-involved', organization_role: '', university_program: '', ...over });
    const before = await count('SELECT count(*)::int AS n FROM contacts');
    const first = await crm.saveInquiry(ctx.pool, inquiry({ email: 'ADA@example.com', name: 'Someone Else', newsletter_opt_in: true }));
    const second = await crm.saveInquiry(ctx.pool, inquiry());
    assert.equal(first.created, false, 'matched the contact staff already added');
    assert.equal(first.contactId, second.contactId);
    assert.equal(await count('SELECT count(*)::int AS n FROM contacts'), before, 'no new contact');
    const row = (await ctx.pool.query('SELECT contact_first_name, contact_phone FROM contacts WHERE contact_id = $1', [first.contactId])).rows[0];
    assert.equal(row.contact_first_name, 'Ada', 'the name staff typed is not overwritten');
    assert.equal(row.contact_phone, '+1 801 555 0100', 'an existing phone is not overwritten');
    assert.equal(await count('SELECT count(*)::int AS n FROM inquiries WHERE contact_id = $1', [first.contactId]), 2);
    assert.equal(await count("SELECT count(*)::int AS n FROM contact_consents WHERE contact_id = $1 AND consent_method = 'web_form' AND consent_type = 'contact'", [first.contactId]), 2);
    assert.equal(await count("SELECT count(*)::int AS n FROM subscribers WHERE subscriber_email = 'ada@example.com'"), 1);
    // A brand-new sender is created, starting as a donor.
    const fresh = await crm.saveInquiry(ctx.pool, inquiry({ email: 'new.person@example.com', name: 'Mononym', inquiry_type: 'volunteer_mentor' }));
    assert.equal(fresh.created, true);
    assert.deepEqual((await ctx.pool.query('SELECT contact_first_name, contact_last_name, contact_type FROM contacts WHERE contact_id = $1', [fresh.contactId])).rows[0],
      { contact_first_name: 'Mononym', contact_last_name: null, contact_type: 'volunteer' });
    // Two submissions at the same moment still make ONE contact (the UNIQUE email plus ON CONFLICT).
    const racers = await Promise.all([1, 2, 3].map(() => crm.saveInquiry(ctx.pool, inquiry({ email: 'race@example.com' }))));
    assert.equal(new Set(racers.map((r) => r.contactId)).size, 1);
    // Without consent nothing at all is saved.
    await assert.rejects(crm.saveInquiry(ctx.pool, inquiry({ email: 'no-consent@example.com', consent_to_contact: false })), /consent/);
    assert.equal(await count("SELECT count(*)::int AS n FROM contacts WHERE contact_email = 'no-consent@example.com'"), 0);
  });

  test('the list filters work, and the detail page shows inquiries, consent and the overdue flag', async () => {
    const admin = await signIn('admin');
    const ada = (await ctx.pool.query("SELECT contact_id FROM contacts WHERE contact_email = 'ada@example.com'")).rows[0].contact_id;
    await ctx.pool.query("UPDATE inquiries SET inquiry_submitted_at = now() - interval '30 days' WHERE contact_id = $1", [ada]);
    const overdue = (await admin.get('/admin/crm?overdue=1')).text;
    assert.match(overdue, /Ada Lovelace/); assert.doesNotMatch(overdue, /Grace Hopper/);
    const byPillar = (await admin.get('/admin/crm?pillar=job_creation')).text;
    assert.match(byPillar, /Ada Lovelace/); assert.doesNotMatch(byPillar, /Grace Hopper/);
    const byTag = (await admin.get('/admin/crm?tag=board-referral&stage=in_conversation')).text;
    assert.match(byTag, /Grace Hopper/); assert.doesNotMatch(byTag, /Ada Lovelace/);
    assert.match((await admin.get('/admin/crm?q=%25_')).text, /0 contacts/, 'wildcards are treated as plain text');
    const detail = (await admin.get(`/admin/crm/${ada}`)).text;
    assert.match(detail, /Website Inquiry/); assert.match(detail, /Overdue: reply was due/); assert.match(detail, /May Contact Them/);
    assert.equal((await admin.get('/admin/crm/999999')).status, 404);
    assert.equal((await admin.get('/admin/crm/abc')).status, 404);
  });

  test('INQUIRY SAVE: the status and assignee save, Responded stamps the time once, and forged values change nothing', async () => {
    const editor = await signIn('editor');
    const ada = (await ctx.pool.query("SELECT contact_id FROM contacts WHERE contact_email = 'ada@example.com'")).rows[0].contact_id;
    const { inquiry_id: qid } = (await ctx.pool.query('SELECT inquiry_id FROM inquiries WHERE contact_id = $1 ORDER BY inquiry_id LIMIT 1', [ada])).rows[0];
    await ctx.pool.query("UPDATE inquiries SET inquiry_status = 'new', inquiry_responded_at = NULL, inquiry_submitted_at = now() - interval '30 days' WHERE inquiry_id = $1", [qid]);
    const page = `/admin/crm/${ada}`;
    const post = `/admin/crm/${ada}/inquiries/${qid}`;
    const row = async () => (await ctx.pool.query('SELECT inquiry_status, inquiry_assigned_to, inquiry_responded_at FROM inquiries WHERE inquiry_id = $1', [qid])).rows[0];

    await editor.get(page);
    for (const bad of [{ inquiry_status: 'deleted', inquiry_assigned_to: '' }, { inquiry_status: 'responded', inquiry_assigned_to: '999999' }]) {
      assert.equal((await editor.submit(page, post, bad)).status, 302);
      assert.equal((await row()).inquiry_status, 'new', `${JSON.stringify(bad)} changes nothing`);
    }

    // In progress first (no stamp), then Responded (stamped once; a later save keeps the first time).
    assert.equal((await editor.submit(page, post, { inquiry_status: 'in_progress', inquiry_assigned_to: String(people.editor.id) })).status, 302);
    let r = await row();
    assert.equal(r.inquiry_status, 'in_progress'); assert.equal(r.inquiry_assigned_to, people.editor.id); assert.equal(r.inquiry_responded_at, null);
    assert.equal((await editor.submit(page, post, { inquiry_status: 'responded', inquiry_assigned_to: '' })).status, 302);
    r = await row();
    assert.equal(r.inquiry_status, 'responded'); assert.equal(r.inquiry_assigned_to, null); assert.ok(r.inquiry_responded_at, 'Responded is stamped');
    const stamped = r.inquiry_responded_at.getTime();
    await editor.submit(page, post, { inquiry_status: 'responded', inquiry_assigned_to: '' });
    assert.equal((await row()).inquiry_responded_at.getTime(), stamped, 'the first reply time is kept');
    assert.ok((await auditRows('crm_inquiry_updated')).some((a) => a.detail.startsWith(`inquiry ${qid} `) && /status in_progress to responded/.test(a.detail)), 'audited');
  });

  test('EXPORT: admins get a safe CSV of the filtered list, and every export is in the audit log', async () => {
    const admin = await signIn('admin');
    await ctx.pool.query("UPDATE contacts SET contact_job_title = '=HYPERLINK(\"http://evil.example\")' WHERE contact_email = 'grace@example.com'");
    const r = await admin.get('/admin/crm/export.csv?type=donor');
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type'), /text\/csv/);
    assert.match(r.headers.get('content-disposition'), /attachment; filename="srca-crm-\d{4}-\d{2}-\d{2}\.csv"/);
    assert.match(r.text, /First Name,Last Name,Email/);
    assert.match(r.text, /'=HYPERLINK/, 'a formula is neutralized with an apostrophe');
    assert.doesNotMatch(r.text, /[^']=HYPERLINK/);
    const rows = r.text.trim().split('\r\n').length - 1;
    const logged = await auditRows('crm_exported');
    assert.equal(logged.length, 1);
    assert.equal(logged[0].detail, `${rows} rows (filters: type=donor)`);
  });

  test('DELETE: an admin erases a contact with all their history (inquiries included)', async () => {
    const admin = await signIn('admin');
    const ada = (await ctx.pool.query("SELECT contact_id FROM contacts WHERE contact_email = 'ada@example.com'")).rows[0].contact_id;
    assert.ok(await count('SELECT count(*)::int AS n FROM inquiries WHERE contact_id = $1', [ada]) > 0);
    const r = await admin.submit(`/admin/crm/${ada}`, `/admin/crm/${ada}/delete`, {});
    assert.equal(r.status, 302); assert.equal(r.location, '/admin/crm');
    for (const table of ['contacts', 'inquiries', 'contact_consents', 'contact_tags', 'interactions']) {
      assert.equal(await count(`SELECT count(*)::int AS n FROM ${table} WHERE contact_id = $1`, [ada]), 0, table);
    }
  });

  test('AUDIT: every CRM change names who did it; personal details stay out of the log', async () => {
    const want = { crm_contact_created: ['admin', 'editor'], crm_contact_updated: ['editor'], crm_interaction_added: ['editor'], crm_consent_recorded: ['editor'],
      crm_exported: ['admin'], crm_contact_deleted: ['admin'] };
    for (const [action, roles] of Object.entries(want)) {
      const rows = await auditRows(action);
      assert.ok(rows.length >= 1, `${action} was logged`);
      for (const role of roles) {
        const email = role === 'admin' ? 'ta@preptip.test' : people[role].email;
        assert.ok(rows.some((r) => r.actor_email === email), `${action} by ${role}`);
      }
    }
    assert.match((await auditRows('crm_contact_updated'))[0].detail, /stage new to in_conversation/);
    const all = (await ctx.pool.query("SELECT string_agg(detail, ' ') AS d FROM audit_log WHERE action LIKE 'crm_%'")).rows[0].d;
    assert.doesNotMatch(all, /@example\.com|555/, 'no emails or phone numbers in CRM audit details');
    // The admin can read them on the audit page.
    assert.match((await (await signIn('admin')).get('/admin/audit')).text, /crm_exported|crm exported/);
  });

  test('ORGANIZATIONS: editors maintain them, only admins delete, and one with donations is kept', async () => {
    const editor = await signIn('editor');
    const orgs = '/admin/crm/organizations';
    const r = await editor.submit(`${orgs}/new`, orgs,
      { partner_org_name: 'Pacific Hope Foundation', partner_org_type: 'foundation', partner_org_status: 'prospect', partner_org_country: 'Australia', partner_org_website: '', partner_org_notes: '' });
    assert.equal(r.status, 302); assert.equal(r.location, orgs, 'saving returns to the CRM address');
    const dup = await editor.submit(`${orgs}/new`, orgs, { partner_org_name: 'Pacific Hope Foundation', partner_org_type: 'other', partner_org_status: 'active' });
    assert.equal(dup.status, 422); assert.match(dup.text, /already exists/);
    const id = (await ctx.pool.query("SELECT partner_org_id FROM partner_orgs WHERE partner_org_name = 'Pacific Hope Foundation'")).rows[0].partner_org_id;
    assert.doesNotMatch((await editor.get(orgs)).text, /Delete<span/, 'no delete button for editors');
    assert.equal((await editor.submit(orgs, `${orgs}/${id}/delete`, {})).status, 403);
    // The old address is closed to editors the same way (a form posted from an old open tab is still checked).
    assert.equal((await editor.submit(orgs, `/admin/partner_orgs/${id}/delete`, {})).status, 403);
    await ctx.pool.query("INSERT INTO donations (partner_org_id, donation_amount_usd, donation_date) VALUES ($1, 100, '2026-11-01')", [id]);
    const admin = await signIn('admin');
    const del = await admin.submit(orgs, `${orgs}/${id}/delete`, {});
    assert.equal(del.status, 302);
    assert.match((await admin.get(orgs)).text, /still has records linked to it/);
    assert.equal(await count('SELECT count(*)::int AS n FROM partner_orgs WHERE partner_org_id = $1', [id]), 1);
    // A viewer can read the list (the table's own rules) but not open the forms.
    const viewer = await signIn('viewer');
    assert.equal((await viewer.get(orgs)).status, 200);
    assert.equal((await viewer.get(`${orgs}/new`)).status, 403);
    assert.equal((await viewer.submit(orgs, orgs, { partner_org_name: 'Sneaky Org', partner_org_type: 'other', partner_org_status: 'active' })).status, 403);
    assert.equal(await count("SELECT count(*)::int AS n FROM partner_orgs WHERE partner_org_name = 'Sneaky Org'"), 0);
  });

  test('ORGANIZATIONS: they sit in the CRM menu, not under Projects, and old links redirect', async () => {
    const admin = await signIn('admin');
    const id = (await ctx.pool.query("SELECT partner_org_id FROM partner_orgs WHERE partner_org_name = 'Pacific Hope Foundation'")).rows[0].partner_org_id;
    for (const [old, now] of [['/admin/partner_orgs', '/admin/crm/organizations'], ['/admin/partner_orgs?q=Hope', '/admin/crm/organizations?q=Hope'],
      ['/admin/partner_orgs/new', '/admin/crm/organizations/new'], [`/admin/partner_orgs/${id}/edit`, `/admin/crm/organizations/${id}/edit`]]) {
      const r = await admin.get(old);
      assert.equal(r.status, 301, old); assert.equal(r.location, now, old);
    }
    const page = (await admin.get('/admin/crm/organizations')).text;
    assert.match(page, /href="\/admin\/crm\/organizations" aria-current="page"/, 'the Organizations tab is the current page');
    assert.match(page, /href="\/admin\/crm" aria-current="true"/, 'inside the CRM section of the sidebar');
    assert.match(page, /href="\/admin\/crm\/organizations\/new"/, 'its own links use the new address');
    assert.doesNotMatch(page, /href="\/admin\/partner_orgs/, 'no links to the old address');
    const contacts = (await admin.get('/admin/crm')).text;
    assert.match(contacts, /href="\/admin\/crm" aria-current="page"/); assert.match(contacts, /href="\/admin\/crm\/organizations"/);
    const projects = (await admin.get('/admin/projects')).text;
    assert.doesNotMatch(projects, /href="\/admin\/(crm\/organizations|partner_orgs)"/, 'Organizations is no longer a Projects tab');
  });

  test('DASHBOARD: follow-ups due are listed and can be marked done from there', async () => {
    const admin = await signIn('admin');
    const grace = (await ctx.pool.query("SELECT contact_id FROM contacts WHERE contact_email = 'grace@example.com'")).rows[0].contact_id;
    const { rows: [i] } = await ctx.pool.query(
      "INSERT INTO interactions (contact_id, interaction_type, interaction_date, interaction_summary, interaction_follow_up_date) VALUES ($1, 'call', current_date - 3, 'Call back about the gala.', current_date - 1) RETURNING interaction_id", [grace]);
    const dash = (await admin.get('/admin')).text;
    assert.match(dash, /Follow-Ups Due This Week/); assert.match(dash, /Call back about the gala\./); assert.match(dash, /\(late\)/);
    const r = await admin.submit('/admin', `/admin/crm/${grace}/interactions/${i.interaction_id}/done`, { back: 'dashboard' });
    assert.equal(r.location, '/admin');
    assert.doesNotMatch((await admin.get('/admin')).text, /Call back about the gala\./);
    // A hostile "back" value never becomes a redirect target.
    const { rows: [j] } = await ctx.pool.query(
      "INSERT INTO interactions (contact_id, interaction_type, interaction_date, interaction_summary, interaction_follow_up_date) VALUES ($1, 'note', current_date, 'x', current_date) RETURNING interaction_id", [grace]);
    assert.equal((await admin.submit('/admin', `/admin/crm/${grace}/interactions/${j.interaction_id}/done`, { back: 'https://evil.example' })).location, `/admin/crm/${grace}#timeline`);
  });
});
