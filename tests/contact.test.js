// tests/contact.test.js: the public Contact page and inquiry form (GET and POST /contact), against a real PostgreSQL.
// What matters: nothing is saved without consent, bots get a friendly answer and a saved-nothing result, a person's earlier answers survive a mistake,
// repeat senders become ONE contact, an email problem never loses an inquiry, and the privacy promises hold: no cookie, no internet address stored.
// Needs TEST_DATABASE_URL (this test wipes that database). Skipped otherwise.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startApp, browser, ADMIN } = require('./helpers');
const { createMailer, memoryTransport } = require('../src/lib/mailer');
const { createLoginLimiter } = require('../src/middleware');
const { issueFormToken } = require('../src/lib/inquiry');

const skip = process.env.TEST_DATABASE_URL ? false : 'TEST_DATABASE_URL is not set';
const SECRET = 'test-secret';                       // the same SESSION_SECRET tests/helpers.js gives the app
let app, transport, mailer;
const q = (sql, params) => app.pool.query(sql, params);

const good = (extra = {}) => ({
  inquiry_type: 'donor', name: 'Ada Lovelace', email: 'ada@example.com', phone: '', country_state: 'United States: Utah', organization_role: '',
  pillars: ['education', 'job_creation'], support_types: ['funding', 'mentoring'], giving_range: '500_2500', university_program: '',
  message: 'I would like to help families start small businesses.', newsletter_opt_in: 'on', consent_to_contact: 'on', source_page: '/our-work/jobs',
  form_token: issueFormToken(SECRET, Date.now() - 10_000), ...extra,
});
/** POST a form like a browser. Arrays become repeated fields (several ticked boxes). */
async function post(fields, base = app.base) {
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(fields)) for (const item of (Array.isArray(v) ? v : [v])) body.append(k, item);
  const res = await fetch(`${base}/contact`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body, redirect: 'manual' });
  return { status: res.status, location: res.headers.get('location'), text: await res.text(), cookies: res.headers.getSetCookie() };
}
const counts = async () => (await q('SELECT (SELECT count(*)::int FROM inquiries) AS inquiries, (SELECT count(*)::int FROM contacts) AS contacts')).rows[0];

before(async () => {
  if (skip) return;
  transport = memoryTransport();
  mailer = createMailer({ transport, from: 'Solomon Rise & Care <no-reply@example.org>', replyTo: 'team@example.org' });
  app = await startApp({ mailer, env: { SITE_URL: 'https://srca.example.org', EMAIL_REPLY_TO: 'team@example.org' }, inquiryLimiter: createLoginLimiter({ max: 50, windowMs: 3600_000 }) });
});
after(async () => { if (app) await app.close(); });

test('the Contact page: named-contact placeholders, Messenger note, a hidden trap field, a signed token, consent unticked, and NO cookie', { skip }, async () => {
  const res = await fetch(`${app.base}/contact`);
  const html = await res.text();
  assert.equal(res.status, 200); assert.equal(res.headers.getSetCookie().length, 0, 'a visitor who only reads or fills in the form gets no cookie');
  assert.match(res.headers.get('cache-control'), /no-store/);
  assert.match(html, /name="form_token" value="\d+\.[0-9a-f]{32}"/);
  assert.match(html, /class="hp-field" aria-hidden="true"/); assert.match(html, /name="website"[^>]*tabindex="-1"[^>]*autocomplete="off"/);
  assert.match(html, /name="consent_to_contact"[^>]*required/); assert.doesNotMatch(html, /name="consent_to_contact"[^>]*checked/);
  assert.match(html, /Name coming soon/); assert.match(html, /Messenger/); assert.match(html, /href="\/privacy"/);
  assert.match(html, /There is no donation page/);
  assert.match(html, /<a href="\/contact" aria-current="page">Contact<\/a>/, 'the nav marks Contact as the current page');
  for (const label of ['What Are You Contacting Us About?', 'Your Name', 'Email', 'Country or State', 'Which Pillars Interest You?', 'How Would You Like to Help?', 'Your Message']) assert.ok(html.includes(label), `missing: ${label}`);
});

test('a good inquiry: saved once with its choices and consent, the visitor is thanked by redirect, two emails go out, and no cookie or address is kept', { skip }, async () => {
  transport.sent.length = 0;
  const r = await post(good({ website: '' }));
  assert.equal(r.status, 303); assert.equal(r.location, '/contact/thanks'); assert.equal(r.cookies.length, 0, 'no cookie on the way out either');
  const thanks = await fetch(`${app.base}/contact/thanks`); assert.equal(thanks.status, 200); assert.match(await thanks.text(), /Thank You/);

  const inquiry = (await q(`SELECT i.*, c.contact_first_name, c.contact_last_name, c.contact_email, c.contact_country_or_state, c.contact_type FROM inquiries i JOIN contacts c USING (contact_id) ORDER BY inquiry_id DESC LIMIT 1`)).rows[0];
  assert.equal(inquiry.contact_email, 'ada@example.com'); assert.equal(`${inquiry.contact_first_name} ${inquiry.contact_last_name}`, 'Ada Lovelace');
  assert.equal(inquiry.inquiry_type, 'donor'); assert.equal(inquiry.inquiry_giving_range, '500_2500'); assert.equal(inquiry.inquiry_source_page, '/our-work/jobs'); assert.equal(inquiry.inquiry_consent_to_contact, true);
  assert.deepEqual((await q('SELECT pillar_code FROM inquiry_pillars WHERE inquiry_id = $1 ORDER BY 1', [inquiry.inquiry_id])).rows.map((r2) => r2.pillar_code), ['education', 'job_creation']);
  assert.deepEqual((await q('SELECT support_type FROM inquiry_support_types WHERE inquiry_id = $1 ORDER BY 1', [inquiry.inquiry_id])).rows.map((r2) => r2.support_type), ['funding', 'mentoring']);
  assert.equal((await q(`SELECT count(*)::int AS n FROM contact_consents WHERE contact_id = $1 AND consent_given AND consent_method = 'web_form'`, [inquiry.contact_id])).rows[0].n, 2, 'contact consent and newsletter consent');
  assert.equal((await q(`SELECT count(*)::int AS n FROM subscribers WHERE subscriber_email = 'ada@example.com'`)).rows[0].n, 1);

  // PRIVACY: the visitor's address is stored nowhere. The audit entry for the inquiry has none, and the inquiry table has no such column.
  const audit = (await q(`SELECT actor_email, ip, detail FROM audit_log WHERE action = 'inquiry_received' ORDER BY audit_id DESC LIMIT 1`)).rows[0];
  assert.ok(!audit.ip, 'the audit entry has no internet address'); assert.equal(audit.actor_email, null); assert.match(audit.detail, /^inquiry \d+, contact \d+ \(new\)$/);
  assert.doesNotMatch(audit.detail, /ada|example\.com/, 'and no personal details');
  assert.equal((await q(`SELECT count(*)::int AS n FROM information_schema.columns WHERE table_name IN ('inquiries', 'contacts') AND column_name ~ 'ip|address_|remote'`)).rows[0].n, 0);

  // Two emails: the confirmation to the visitor, and a note to the admin with a link into the CRM.
  assert.equal(transport.sent.length, 2);
  const [toVisitor, toStaff] = transport.sent;
  assert.deepEqual(toVisitor.to, ['ada@example.com']); assert.match(toVisitor.subject, /We received your message/); assert.match(toVisitor.text, /five business days/); assert.equal(toVisitor.replyTo, 'team@example.org');
  assert.deepEqual(toStaff.to, [ADMIN.email]); assert.match(toStaff.subject, /New Individual Donor: Ada Lovelace/);
  assert.match(toStaff.html, new RegExp(`https://srca\\.example\\.org/admin/crm/${inquiry.contact_id}`)); assert.match(toStaff.text, /Education, Job Creation/); assert.match(toStaff.text, /\$500 to \$2,500/);
});

test('the new contact and inquiry appear in the staff CRM', { skip }, async () => {
  const admin = browser(app.base); await admin.login();
  const list = await admin.get('/admin/crm'); assert.equal(list.status, 200); assert.match(list.text, /Ada Lovelace/);
});

test('bots: the trap field, a missing or forged token, and a too-fast submit all get the normal thank-you and save NOTHING', { skip }, async () => {
  const before = await counts(); transport.sent.length = 0;
  const cases = {
    'trap field filled': good({ website: 'http://spam.example', email: 'bot1@example.com' }),
    'no token': (({ form_token, ...rest }) => ({ ...rest, email: 'bot2@example.com' }))(good()),
    'forged token': good({ form_token: `${Date.now() - 10_000}.${'0'.repeat(32)}`, email: 'bot3@example.com' }),
    'token signed with another secret': good({ form_token: issueFormToken('some other secret', Date.now() - 10_000), email: 'bot4@example.com' }),
    'sent in under 3 seconds': good({ form_token: issueFormToken(SECRET, Date.now()), email: 'bot5@example.com' }),
  };
  for (const [name, fields] of Object.entries(cases)) {
    const r = await post(fields);
    assert.equal(r.status, 303, name); assert.equal(r.location, '/contact/thanks', `${name}: the bot is told it worked`);
  }
  assert.deepEqual(await counts(), before, 'nothing was saved'); assert.equal(transport.sent.length, 0, 'and no email was sent');
});

test('a page left open for more than a day asks the person to send again, and keeps what they wrote', { skip }, async () => {
  const r = await post(good({ form_token: issueFormToken(SECRET, Date.now() - 25 * 3600_000), message: 'My long thoughtful message that I do not want to lose.' }));
  assert.equal(r.status, 200); assert.match(r.text, /open for a long time/); assert.match(r.text, /My long thoughtful message that I do not want to lose\./);
  assert.match(r.text, /name="form_token" value="\d+\.[0-9a-f]{32}"/, 'and a fresh token so the next try works');
});

test('mistakes: each problem is named in an error summary that links to the field, earlier answers are kept, and nothing is saved', { skip }, async () => {
  const before = await counts();
  const r = await post(good({ name: 'B', email: 'not-an-email', pillars: [], support_types: [], message: 'short', consent_to_contact: [], phone: 'abc', inquiry_type: 'university', university_program: '' }));
  assert.equal(r.status, 422);
  for (const text of ['Enter your name.', 'Enter a valid email address.', 'Choose at least one pillar you are interested in.', 'Choose at least one way you would like to help.', 'Tell us a little more',
    'Please agree that we may contact you about your inquiry.', 'Enter a valid phone number', 'Enter your university and program.']) assert.ok(r.text.includes(text), `missing: ${text}`);
  assert.match(r.text, /id="error-summary"/); assert.match(r.text, /href="#f-email"/); assert.match(r.text, /href="#f-pillars"/); assert.match(r.text, /href="#f-consent"/);
  assert.match(r.text, /aria-invalid="true"/);
  assert.match(r.text, /value="not-an-email"/, 'what they typed is still there'); assert.doesNotMatch(r.text, /name="website"[^>]*value="[^"]/);
  assert.match(r.text, /<option value="university" selected>/);
  assert.deepEqual(await counts(), before);
});

test('no consent, no inquiry (even if everything else is perfect)', { skip }, async () => {
  const before = await counts(); const { consent_to_contact, ...noConsent } = good({ email: 'noconsent@example.com' });
  const r = await post(noConsent); assert.equal(r.status, 422); assert.match(r.text, /Please agree that we may contact you/); assert.deepEqual(await counts(), before);
});

test('the same person writing twice becomes ONE contact with two inquiries, even when both arrive at once', { skip }, async () => {
  const email = 'repeat@example.com';
  const [a, b] = await Promise.all([post(good({ email, message: 'First message about education.' })), post(good({ email, message: 'Second message about jobs.' }))]);
  assert.equal(a.status, 303); assert.equal(b.status, 303);
  assert.equal((await q('SELECT count(*)::int AS n FROM contacts WHERE contact_email = $1', [email])).rows[0].n, 1);
  assert.equal((await q('SELECT count(*)::int AS n FROM inquiries i JOIN contacts c USING (contact_id) WHERE c.contact_email = $1', [email])).rows[0].n, 2);
  const upper = await post(good({ email: 'REPEAT@Example.com', message: 'Third message, different capitals.' }));
  assert.equal(upper.status, 303); assert.equal((await q('SELECT count(*)::int AS n FROM contacts WHERE lower(contact_email) = $1', [email])).rows[0].n, 1, 'capital letters do not make a new person');
});

test('an email problem never loses the inquiry or scares the visitor, and is written to the audit log for staff', { skip }, async () => {
  const broken = await startApp({ mailer: { async send() { throw new Error('SES is down'); } } });
  try {
    const r = await post(good({ email: 'unlucky@example.com' }), broken.base);
    assert.equal(r.status, 303); assert.equal(r.location, '/contact/thanks');
    assert.equal((await broken.pool.query(`SELECT count(*)::int AS n FROM inquiries i JOIN contacts c USING (contact_id) WHERE c.contact_email = 'unlucky@example.com'`)).rows[0].n, 1, 'saved anyway');
    const failures = (await broken.pool.query(`SELECT detail FROM audit_log WHERE action = 'inquiry_email_failed' ORDER BY audit_id`)).rows.map((x) => x.detail);
    assert.equal(failures.length, 2); assert.ok(failures.some((d) => /reply to the visitor/.test(d)) && failures.some((d) => /note to staff/.test(d)));
  } finally { await broken.close(); }
});

test('with no email set up at all the inquiry is still saved, and staff can see that nothing was sent', { skip }, async () => {
  const app2 = await startApp({ env: { EMAIL_TRANSPORT: 'ses' } });      // "ses" with no EMAIL_FROM is a setup mistake: the site must still run
  try {
    assert.equal((await post(good({ email: 'nomail@example.com' }), app2.base)).status, 303);
    assert.equal((await app2.pool.query(`SELECT count(*)::int AS n FROM contacts WHERE contact_email = 'nomail@example.com'`)).rows[0].n, 1);
    assert.ok((await app2.pool.query(`SELECT count(*)::int AS n FROM audit_log WHERE action = 'inquiry_email_failed'`)).rows[0].n >= 1);
  } finally { await app2.close(); }
});

test('the sixth message from one connection in an hour is turned away politely, and the form keeps their words', { skip }, async () => {
  const limited = await startApp({ mailer, inquiryLimiter: createLoginLimiter({ max: 5, windowMs: 3600_000 }) });
  try {
    for (let i = 1; i <= 5; i += 1) assert.equal((await post(good({ email: `limit${i}@example.com` }), limited.base)).status, 303);
    const sixth = await post(good({ email: 'limit6@example.com', message: 'Please keep this message for me.' }), limited.base);
    assert.equal(sixth.status, 429); assert.match(sixth.text, /Too many messages/); assert.match(sixth.text, /Please keep this message for me\./);
    assert.equal((await limited.pool.query(`SELECT count(*)::int AS n FROM contacts WHERE contact_email = 'limit6@example.com'`)).rows[0].n, 0);
    const audit = await limited.pool.query('SELECT ip FROM audit_log');
    assert.ok(audit.rows.every((row) => !row.ip || row.ip === ''), 'the limit lives in memory: no address reached the database');
  } finally { await limited.close(); }
});

test('hostile text: HTML stays text on the page and in emails, and line breaks cannot smuggle in email headers', { skip }, async () => {
  transport.sent.length = 0;
  const evil = '<script>alert(1)</script>';
  const r = await post(good({ email: 'evil@example.com', name: `Eve\r\nBcc: attacker@example.com`, message: `${evil} <img src=x onerror=alert(2)> and more words`, inquiry_type: 'other', giving_range: '' }));
  assert.equal(r.status, 303);
  const row = (await q(`SELECT contact_first_name, contact_last_name FROM contacts WHERE contact_email = 'evil@example.com'`)).rows[0];
  assert.doesNotMatch(`${row.contact_first_name} ${row.contact_last_name}`, /[\r\n]/);
  for (const mail of transport.sent) { assert.doesNotMatch(mail.html, /<script>alert/); assert.doesNotMatch(mail.html, /<img src=x/); assert.ok(!/attacker@example\.com/.test(JSON.stringify(mail.to))); assert.doesNotMatch(mail.subject, /[\r\n]/); }
  const page = await post(good({ name: 'x', email: '"><script>alert(3)</script>', consent_to_contact: [] }));
  assert.doesNotMatch(page.text, /<script>alert\(3\)/); assert.match(page.text, /&lt;script&gt;alert\(3\)/);
});

test('the "from" page is only ever a plain path on our own site', { skip }, async () => {
  for (const bad of ['https://evil.example/phish', '//evil.example', '/../../etc/passwd', 'javascript:alert(1)']) {
    await post(good({ email: 'src@example.com', source_page: bad }));
    assert.equal((await q(`SELECT inquiry_source_page AS s FROM inquiries i JOIN contacts c USING (contact_id) WHERE c.contact_email = 'src@example.com' ORDER BY inquiry_id DESC LIMIT 1`)).rows[0].s, '/', bad);
  }
  assert.match((await (await fetch(`${app.base}/contact?from=/our-work/education`)).text()), /name="source_page" value="\/our-work\/education"/);
  assert.match((await (await fetch(`${app.base}/contact?from=https://evil.example`)).text()), /name="source_page" value="\/"/);
});
