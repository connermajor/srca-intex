// tests/assignment-email.test.js: "notify the assigned staff member by email" (the brief), against a real PostgreSQL, with a stand-in mailer that remembers what it was asked to send.
// What matters (strict): assigning a contact to SOMEONE ELSE emails that person once, with a link; assigning to yourself, or saving without changing the owner, emails nobody; a failed
// email never blocks the save and is audited; a new inquiry from a person who already has an owner goes to that owner only, while one from a stranger still goes to the admins.
// Wording and layout are NOT asserted. Needs TEST_DATABASE_URL (this test wipes that database). Skipped otherwise.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const { startApp, browser } = require('./helpers');
const { createMailer, memoryTransport } = require('../src/lib/mailer');
const { assignmentNotice } = require('../src/lib/email-templates');
const { issueFormToken } = require('../src/lib/inquiry');

const skip = process.env.TEST_DATABASE_URL ? false : 'TEST_DATABASE_URL is not set';
let app, transport, admin, ownerA, ownerB, adminId, idA, idB, failNext = false;
const q = (sql, params) => app.pool.query(sql, params);
const contact = (extra = {}) => ({ contact_first_name: 'Ada', contact_last_name: 'Lovelace', contact_email: 'ada@example.com', contact_phone: '', contact_job_title: '', contact_country_or_state: 'Fiji',
  partner_org_id: '', contact_type: 'donor', contact_stage: 'new', contact_owner_id: '', tags: '', consent_given: 'yes', consent_method: 'email', ...extra });
const sentTo = () => transport.sent.map((m) => [].concat(m.to).join(','));
const assignedMails = () => transport.sent.filter((m) => /^Assigned to you/.test(m.subject));
const idOf = async (email) => (await q('SELECT contact_id AS id FROM contacts WHERE contact_email = $1', [email])).rows[0].id;
const edit = (who, id, fields) => who.submit(`/admin/crm/${id}/edit`, `/admin/crm/${id}`, fields);

before(async () => {
  if (skip) return;
  transport = memoryTransport();
  // A transport that can be told to fail once, to prove a broken mail server never blocks a save.
  const flaky = { sent: transport.sent, async send(m) { if (failNext) { failNext = false; throw new Error('SES said no'); } return transport.send(m); } };
  const mailer = createMailer({ transport: flaky, from: 'SR&C <no-reply@example.org>' });
  app = await startApp({ mailer, env: { SITE_URL: 'https://site.test', INQUIRY_NOTIFY_EMAIL: 'team@srca.test' } });
  for (const [email, role] of [['owner-a@srca.test', 'editor'], ['owner-b@srca.test', 'editor']]) {
    await q(`INSERT INTO users (user_email, user_password, user_first_name, user_last_name, user_role) VALUES ($1, $2, 'Test', $3, $4)`, [email, bcrypt.hashSync('Assign-test-pw-1', 4), role, role]);
  }
  idA = (await q(`SELECT user_id AS id FROM users WHERE user_email = 'owner-a@srca.test'`)).rows[0].id;
  idB = (await q(`SELECT user_id AS id FROM users WHERE user_email = 'owner-b@srca.test'`)).rows[0].id;
  adminId = (await q(`SELECT user_id AS id FROM users WHERE user_role = 'admin' ORDER BY user_id LIMIT 1`)).rows[0].id;
  admin = browser(app.base); await admin.login();
  ownerA = browser(app.base); await ownerA.login('owner-a@srca.test', 'Assign-test-pw-1');
});
after(async () => { if (app) await app.close(); });

test('the template: names are escaped in the HTML, the subject has no line breaks, and the link is included only when there is one', () => {
  const m = assignmentNotice({ contactName: '<script>alert(1)</script> Ada', typeLabel: 'Donor', stageLabel: 'New', assignedBy: 'Bob <b>', adminUrl: 'https://site.test/admin/crm/7' });
  assert.ok(!m.html.includes('<script>alert(1)</script>') && !m.html.includes('Bob <b>'), 'a name can never become markup');
  assert.ok(m.html.includes('https://site.test/admin/crm/7') && m.text.includes('https://site.test/admin/crm/7'));
  assert.ok(!/[\r\n]/.test(assignmentNotice({ contactName: 'Ada\r\nBcc: x@evil.test' }).subject), 'no header injection through a name');
  assert.ok(!assignmentNotice({ contactName: 'Ada' }).text.includes('Open in the admin site'), 'no link, no link line');
});

test('adding a contact owned by someone else emails that person once, with a link to the record', { skip }, async () => {
  const before = transport.sent.length;
  const r = await admin.submit('/admin/crm/new', '/admin/crm', contact({ contact_owner_id: String(idA) }));
  assert.equal(r.status, 302);
  const mails = transport.sent.slice(before); assert.equal(mails.length, 1);
  assert.deepEqual([].concat(mails[0].to), ['owner-a@srca.test']);
  assert.match(mails[0].subject, /^Assigned to you: Ada Lovelace/);
  assert.ok(mails[0].text.includes(`https://site.test/admin/crm/${await idOf('ada@example.com')}`));
});

test('assigning to yourself, or leaving the owner blank, emails nobody', { skip }, async () => {
  const before = transport.sent.length;
  await admin.submit('/admin/crm/new', '/admin/crm', contact({ contact_email: 'self@example.com', contact_owner_id: String(adminId) }));
  await admin.submit('/admin/crm/new', '/admin/crm', contact({ contact_email: 'nobody@example.com', contact_owner_id: '' }));
  assert.equal(transport.sent.length, before);
});

test('changing the owner emails the NEW owner only; saving anything else, or the same owner, emails nobody', { skip }, async () => {
  const id = await idOf('ada@example.com');
  let before = transport.sent.length;
  await edit(admin, id, contact({ contact_owner_id: String(idA), contact_phone: '+1 801 555 0100' }));          // same owner, other field changed
  assert.equal(transport.sent.length, before, 'same owner: no email');
  await edit(admin, id, contact({ contact_owner_id: String(idB), contact_phone: '+1 801 555 0100' }));          // new owner
  const mails = transport.sent.slice(before); assert.equal(mails.length, 1);
  assert.deepEqual([].concat(mails[0].to), ['owner-b@srca.test'], 'the new owner is told, not the old one');
  before = transport.sent.length;
  await edit(admin, id, contact({ contact_owner_id: '', contact_phone: '+1 801 555 0100' }));                    // removing the owner
  assert.equal(transport.sent.length, before, 'no owner, nobody to tell');
});

test('SAFETY: a failing mail server never blocks the save, and the failure is audited', { skip }, async () => {
  const id = await idOf('ada@example.com');
  failNext = true;
  const r = await edit(admin, id, contact({ contact_owner_id: String(idA), contact_first_name: 'Adaline' }));
  assert.equal(r.status, 302, 'the save still succeeds');
  assert.equal((await q('SELECT contact_first_name AS n, contact_owner_id AS o FROM contacts WHERE contact_id = $1', [id])).rows[0].n, 'Adaline', 'the change was saved');
  assert.equal((await q(`SELECT count(*)::int AS n FROM audit_log WHERE action = 'assignment_email_failed'`)).rows[0].n, 1);
});

test('a new inquiry from someone who already has an owner goes to that owner AND the team address; a stranger goes to the team address', { skip }, async () => {
  const send = async (email) => {
    const body = new URLSearchParams({ involvement: 'question', name: 'Ada Lovelace', email, phone: '', country_state: 'United States: Utah', consent_to_contact: 'on', source_page: '/',
      message: 'A question for the team.', form_token: issueFormToken('test-secret', Date.now() - 10_000) });
    return fetch(`${app.base}/get-involved`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body, redirect: 'manual' });
  };
  // ada@example.com is owned by owner A now (set by the previous test)
  let before = transport.sent.length;
  assert.equal((await send('ada@example.com')).status, 303);
  const toOwner = transport.sent.slice(before).filter((m) => /^New /.test(m.subject));
  assert.equal(toOwner.length, 1); assert.deepEqual([].concat(toOwner[0].to).sort(), ['owner-a@srca.test', 'team@srca.test'], 'the owner and the team address, once each');
  before = transport.sent.length;
  assert.equal((await send('stranger@example.com')).status, 303);
  const toAdmins = transport.sent.slice(before).filter((m) => /^New /.test(m.subject));
  assert.equal(toAdmins.length, 1); assert.deepEqual([].concat(toAdmins[0].to), ['team@srca.test'], 'a stranger has no owner, so the team address is told');
});

test('SAFETY: when the visitor\'s automatic reply cannot be sent, the staff notice says so (so staff reply by hand), and when it can, it does not', { skip }, async () => {
  const send = async (email) => {
    const body = new URLSearchParams({ involvement: 'question', name: 'Grace Hopper', email, phone: '', country_state: 'United States: Utah', consent_to_contact: 'on', source_page: '/',
      message: 'Line one\nLine two', form_token: issueFormToken('test-secret', Date.now() - 10_000) });
    return fetch(`${app.base}/get-involved`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body, redirect: 'manual' });
  };
  const staffMailAfter = (n) => transport.sent.slice(n).filter((m) => /^New /.test(m.subject))[0];
  let before = transport.sent.length;
  failNext = true;                                              // the FIRST send is the visitor's automatic reply: make it fail
  assert.equal((await send('hopper1@example.com')).status, 303, 'the visitor still gets the thank-you page');
  const warned = staffMailAfter(before);
  assert.ok(warned && /could not be sent/i.test(warned.text) && /could not be sent/i.test(warned.html), 'the staff notice warns that no automatic reply went out');
  before = transport.sent.length;
  assert.equal((await send('hopper2@example.com')).status, 303);
  const fine = staffMailAfter(before);
  assert.ok(fine && !/could not be sent/i.test(fine.text) && !/could not be sent/i.test(fine.html), 'no warning when the reply went out');
});

test('the message and answers keep their line breaks as real <br> in both emails (Outlook ignores the CSS rule that used to do this)', () => {
  const { autoReply, staffNotification } = require('../src/lib/email-templates');
  const mine = autoReply({ name: 'Ada', typeLabel: 'giving', message: 'First line\nSecond line' });
  assert.ok(mine.html.includes('First line<br>Second line'));
  const staff = staffNotification({ inquiry: { typeLabel: 'Question', name: 'Ada', email: 'a@b.co', message: 'One\nTwo' } });
  assert.ok(staff.html.includes('One<br>Two'));
  assert.ok(!mine.html.includes('<script') && autoReply({ name: 'Ada', typeLabel: 'x', message: '<script>x</script>\nok' }).html.includes('&lt;script&gt;'), 'and the message is still escaped');
});
