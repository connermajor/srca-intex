// tests/contact.test.js: the public Get Involved page and its inquiry form (GET and POST /get-involved; /contact is its old address), against a real PostgreSQL.
// What matters: nothing is saved without consent, bots get a friendly answer and a saved-nothing result, a person's earlier answers survive a mistake,
// each kind of supporter is asked (and required to answer) only their own questions, the contact gets the right CRM type, repeat senders become ONE
// contact, an email problem never loses an inquiry, the form works without JavaScript, and the privacy promises hold: no cookie, no internet address stored.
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

// One complete form per kind of supporter. Each is what a browser sends after JavaScript has disabled the other sections.
const common = (extra) => ({ name: 'Ada Lovelace', email: 'ada@example.com', phone: '', country_state: 'United States: Utah', newsletter_opt_in: 'on', consent_to_contact: 'on',
  source_page: '/our-work/jobs', form_token: issueFormToken(SECRET, Date.now() - 10_000), ...extra });
const good = (extra = {}) => common({ involvement: 'give', giving_frequency: 'monthly', giving_range: '500_2500', pillars: ['education', 'job_creation'],
  message: 'I would like to help families start small businesses.', ...extra });
const partner = (extra = {}) => common({ involvement: 'partner', org_name: 'Acme Foundation', org_website: 'acme.example.org', org_role: 'Program Officer', org_type: 'foundation',
  partner_support: ['funding', 'expertise'], pillars: 'basic_human_needs', message: '', ...extra });
const volunteer = (extra = {}) => common({ involvement: 'volunteer', group_kind: 'student_group', group_size: '14', school_program: 'BYU, Information Systems',
  volunteer_help: ['student_projects', 'mentoring'], skills: 'Web design, data', timeframe: 'Winter 2027', message: 'Our capstone class is looking for a real problem.', ...extra });
const question = (extra = {}) => common({ involvement: 'question', message: 'Do you work outside Honiara?', newsletter_opt_in: '', ...extra });

/** POST a form like a browser. Arrays become repeated fields (several ticked boxes). */
async function post(fields, base = app.base, path = '/get-involved') {
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(fields)) for (const item of (Array.isArray(v) ? v : [v])) body.append(k, item);
  const res = await fetch(`${base}${path}`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body, redirect: 'manual' });
  return { status: res.status, location: res.headers.get('location'), text: await res.text(), cookies: res.headers.getSetCookie() };
}
const counts = async () => (await q('SELECT (SELECT count(*)::int AS n FROM inquiries) AS inquiries, (SELECT count(*)::int FROM contacts) AS contacts')).rows[0];
/** The newest inquiry for an email, with its contact and its tick-box lists. */
async function saved(email) {
  const row = (await q(`SELECT i.*, c.contact_id, c.contact_type, c.contact_job_title, c.contact_first_name, c.contact_last_name FROM inquiries i JOIN contacts c USING (contact_id)
                          WHERE c.contact_email = $1 ORDER BY i.inquiry_id DESC LIMIT 1`, [email])).rows[0];
  if (!row) return null;
  row.pillars = (await q('SELECT pillar_code FROM inquiry_pillars WHERE inquiry_id = $1 ORDER BY 1', [row.inquiry_id])).rows.map((r) => r.pillar_code);
  row.supports = (await q('SELECT support_type FROM inquiry_support_types WHERE inquiry_id = $1 ORDER BY 1', [row.inquiry_id])).rows.map((r) => r.support_type);
  return row;
}

before(async () => {
  if (skip) return;
  transport = memoryTransport();
  mailer = createMailer({ transport, from: 'Solomon Rise & Care <no-reply@example.org>', replyTo: 'team@example.org' });
  app = await startApp({ mailer, env: { SITE_URL: 'https://srca.example.org', EMAIL_REPLY_TO: 'team@example.org' }, inquiryLimiter: createLoginLimiter({ max: 100, windowMs: 3600_000 }) });
});
after(async () => { if (app) await app.close(); });

test('the Get Involved page: ways to help, named-contact placeholders, Messenger note, a hidden trap field, a signed token, consent unticked, and NO cookie', { skip }, async () => {
  const res = await fetch(`${app.base}/get-involved`);
  const html = await res.text();
  assert.equal(res.status, 200); assert.equal(res.headers.getSetCookie().length, 0, 'a visitor who only reads or fills in the form gets no cookie');
  assert.match(res.headers.get('cache-control'), /no-store/);
  assert.match(html, /<title>Get Involved/); assert.match(html, /<h1>Get Involved<\/h1>/);
  assert.match(html, /<a href="\/get-involved" aria-current="page">Get Involved<\/a>/, 'the nav names the page and marks it current');
  assert.match(html, /<li><a href="\/get-involved">Get Involved<\/a><\/li>/, 'and so does the footer');
  assert.doesNotMatch(html, /href="\/contact"/, 'no link to the old address is left');
  for (const way of ['Give', 'Partner as an Organization', 'Volunteer or Bring a Group', 'Spread the Word', 'Ask a Question']) assert.match(html, new RegExp(`<h3><span class="way-icon">[\\s\\S]*?</span> ${way}</h3>`), `way to help: ${way}`);
  const wayCards = html.split('<li class="card pillar-card way-card">').slice(1).map((s) => s.slice(0, s.indexOf('</li>')));
  assert.equal(wayCards.length, 5); for (const c of wayCards) assert.match(c, /<div class="card-media"><img src="\/img\/[^"]+-480\.jpg"/, 'every way to help has a photo');
  assert.match(html, /<h2 id="next-h">What Happens When You Reach Out<\/h2>/, 'the page says what happens after a message is sent');
  assert.match(html, /<h2 id="trust-h">Why You Can Get Involved With Confidence<\/h2>/);
  assert.match(html, /<h2 id="done-h">What Support Has Done So Far<\/h2>/);
  for (const m of html.matchAll(/<img src="\/img\/(?:work|founders)\/[^>]*>/g)) assert.match(m[0], /alt="[^"]+"/, `every photo has alt text: ${m[0].slice(0, 80)}`);
  for (const type of ['give', 'partner', 'volunteer', 'question']) assert.ok(html.includes(`href="/get-involved?type=${type}#inquiry-form" data-involve="${type}"`), `card links to the form with ${type} chosen`);
  assert.match(html, /name="form_token" value="\d+\.[0-9a-f]{32}"/);
  assert.match(html, /class="hp-field" aria-hidden="true"/); assert.match(html, /name="website"[^>]*tabindex="-1"[^>]*autocomplete="off"/);
  assert.match(html, /name="consent_to_contact"[^>]*required/); assert.doesNotMatch(html, /name="consent_to_contact"[^>]*checked/);
  assert.match(html, /Name coming soon/); assert.match(html, /Messenger/); assert.match(html, /href="\/privacy"/);
  assert.match(html, /There is no donation page/);
  assert.match(html, /<script[^>]*src="\/js\/get-involved\.js(\?v=[0-9a-f]+)?"/, 'the page loads its script (the address may carry a version stamp, and the tag may gain attributes)');
  assert.doesNotMatch(html, /name="involvement"[^>]*checked/, 'nothing is chosen for the visitor');
});

test('without JavaScript every section is on the page, labelled with who it is for, and none is hidden or disabled by the server', { skip }, async () => {
  const html = await (await fetch(`${app.base}/get-involved`)).text();
  assert.match(html, /<legend>How Would You Like to Get Involved\? <span class="req"/);
  for (const [section, who] of [['give', 'Donors Only'], ['partner', 'Partners Only'], ['volunteer', 'Volunteers and Groups Only']]) {
    assert.match(html, new RegExp(`<fieldset class="form-section gi-section" id="sec-${section}" data-when="involvement=${section}">\\s*<legend>[^<]+<span class="only-for">${who}</span>`), section);
  }
  for (const field of ['giving_frequency', 'giving_range', 'org_name', 'org_website', 'org_role', 'org_type', 'partner_support', 'group_kind', 'group_size', 'school_program', 'volunteer_help', 'skills', 'timeframe', 'pillars', 'message']) {
    assert.match(html, new RegExp(`name="${field}"`), `${field} is on the page`);
  }
  assert.doesNotMatch(html, /<(fieldset|div|input|select|textarea)[^>]*\s(hidden|disabled)[\s>=]/, 'only the browser script hides or disables anything');
  assert.match(html, /class="hint gi-nojs-note"/, 'a note tells a no-JavaScript visitor to answer only their section');
  // ?type= pre-selects the first answer, so a card link works without JavaScript too. Anything unknown is ignored.
  assert.match(await (await fetch(`${app.base}/get-involved?type=partner`)).text(), /id="f-involvement-partner" name="involvement" value="partner" checked/);
  assert.doesNotMatch(await (await fetch(`${app.base}/get-involved?type=%22%3E%3Cscript%3E`)).text(), /name="involvement"[^>]*checked|<script>"/);
});

test('the old /contact address: GET is moved for good (301, query kept), the thanks page too, and a POST is re-sent (308) and still saved', { skip }, async () => {
  const get = await fetch(`${app.base}/contact?from=/our-work/education&type=give`, { redirect: 'manual' });
  assert.equal(get.status, 301); assert.equal(get.headers.get('location'), '/get-involved?from=/our-work/education&type=give');
  const thanks = await fetch(`${app.base}/contact/thanks`, { redirect: 'manual' });
  assert.equal(thanks.status, 301); assert.equal(thanks.headers.get('location'), '/get-involved/thanks');
  const r = await post(good({ email: 'old-form@example.com' }), app.base, '/contact');
  assert.equal(r.status, 308); assert.equal(r.location, '/get-involved'); assert.equal(r.cookies.length, 0);
  // A browser (and fetch) follows a 308 with the same method and body.
  const body = new URLSearchParams(); for (const [k, v] of Object.entries(good({ email: 'old-form@example.com' }))) for (const x of [].concat(v)) body.append(k, x);
  const followed = await fetch(`${app.base}/contact`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body });
  assert.equal(new URL(followed.url).pathname, '/get-involved/thanks'); assert.equal(followed.status, 200);
  assert.ok(await saved('old-form@example.com'), 'the inquiry sent to the old address was saved');
});

test('a good donor inquiry: saved once with its choices, the contact becomes a donor, the visitor is thanked by redirect, two emails go out, and no cookie or address is kept', { skip }, async () => {
  transport.sent.length = 0;
  const r = await post(good({ website: '' }));
  assert.equal(r.status, 303); assert.equal(r.location, '/get-involved/thanks'); assert.equal(r.cookies.length, 0, 'no cookie on the way out either');
  const thanks = await fetch(`${app.base}/get-involved/thanks`); assert.equal(thanks.status, 200); assert.match(await thanks.text(), /Thank You/);

  const inquiry = await saved('ada@example.com');
  assert.equal(`${inquiry.contact_first_name} ${inquiry.contact_last_name}`, 'Ada Lovelace');
  assert.equal(inquiry.contact_type, 'donor', 'the first answer sets the CRM type');
  assert.equal(inquiry.inquiry_type, 'donor'); assert.equal(inquiry.inquiry_giving_range, '500_2500'); assert.equal(inquiry.inquiry_source_page, '/our-work/jobs'); assert.equal(inquiry.inquiry_consent_to_contact, true);
  assert.deepEqual(inquiry.pillars, ['education', 'job_creation']); assert.deepEqual(inquiry.supports, ['funding']);
  assert.equal(inquiry.inquiry_message, 'I would like to help families start small businesses.\n\nAnswers from the Get Involved form:\n- Getting involved by: Give\n- Giving: A Monthly Gift');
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
  assert.match(toVisitor.text, /about giving to SR&C/); assert.match(toVisitor.text, /Giving: A Monthly Gift/, 'the visitor sees what was stored');
  assert.deepEqual(toStaff.to, [ADMIN.email]); assert.match(toStaff.subject, /New Individual Donor: Ada Lovelace/);
  assert.match(toStaff.html, new RegExp(`https://srca\\.example\\.org/admin/crm/${inquiry.contact_id}`)); assert.match(toStaff.text, /Education, Job Creation/); assert.match(toStaff.text, /\$500 to \$2,500/);
  assert.match(toStaff.text, /Giving: A Monthly Gift/);
});

test('a partner: type-specific answers are stored where the schema has a home, the rest as labelled lines, and the contact becomes a partner', { skip }, async () => {
  transport.sent.length = 0;
  const r = await post(partner({ email: 'acme@example.com' }));
  assert.equal(r.status, 303, r.text.slice(0, 200));
  const row = await saved('acme@example.com');
  assert.equal(row.contact_type, 'partner'); assert.equal(row.inquiry_type, 'funder', 'a foundation is stored as an institutional funder');
  assert.equal(row.contact_job_title, 'Program Officer, Acme Foundation'); assert.deepEqual(row.supports, ['expertise', 'funding']); assert.deepEqual(row.pillars, ['basic_human_needs']);
  assert.equal(row.inquiry_giving_range, null);
  assert.equal(row.inquiry_message, ['Answers from the Get Involved form:', '- Getting involved by: Partner as an Organization', '- Organization: Acme Foundation',
    '- Kind of organization: Foundation or Grant Maker', '- Website: https://acme.example.org/', '- Role: Program Officer'].join('\n'), 'no message: the answers alone');
  assert.match(transport.sent[1].subject, /New Institutional Funder/); assert.match(transport.sent[1].text, /Organization: Acme Foundation/);
});

test('a volunteer group and a general question: the right type, title and lists for each', { skip }, async () => {
  assert.equal((await post(volunteer({ email: 'class@example.com' }))).status, 303);
  const v = await saved('class@example.com');
  assert.equal(v.contact_type, 'volunteer'); assert.equal(v.inquiry_type, 'volunteer_mentor'); assert.equal(v.contact_job_title, 'BYU, Information Systems');
  assert.deepEqual(v.supports, ['mentoring', 'student_projects']);
  assert.match(v.inquiry_message, /^Our capstone class is looking for a real problem\.\n\nAnswers from the Get Involved form:\n/);
  for (const line of ['- Coming as: A Student or University Group', '- Group size: 14', '- Skills: Web design, data', '- When: Winter 2027']) assert.ok(v.inquiry_message.includes(line), line);

  assert.equal((await post(question({ email: 'curious@example.com', pillars: 'education', volunteer_help: 'mentoring' }))).status, 303);
  const g = await saved('curious@example.com');
  assert.equal(g.contact_type, 'other'); assert.equal(g.inquiry_type, 'other'); assert.deepEqual(g.pillars, [], 'a question has no pillars'); assert.deepEqual(g.supports, []);
  assert.equal(g.inquiry_message, 'Do you work outside Honiara?\n\nAnswers from the Get Involved form:\n- Getting involved by: Ask a Question');
});

test('validation follows the chosen type: its own questions are required, and the other sections are ignored (no-JavaScript path)', { skip }, async () => {
  const before = await counts();
  // A partner who left the partner questions blank: each is named and linked; the donor and volunteer questions are not asked for.
  const p = await post(partner({ email: 'p@example.com', org_name: '', org_role: '', org_type: '', partner_support: [] }));
  assert.equal(p.status, 422);
  for (const [text, href] of [['Enter the name of your organization.', 'f-org_name'], ['Enter your role at the organization.', 'f-org_role'],
    ['Choose the kind of organization.', 'f-org_type'], ['Choose at least one kind of partnership.', 'f-partner_support-funding']]) {
    assert.ok(p.text.includes(text), text); assert.match(p.text, new RegExp(`href="#${href}"`));
  }
  assert.doesNotMatch(p.text, /Choose a giving range|Choose whether it is just you or a group/, 'other types\' questions are not required');
  assert.match(p.text, /id="f-involvement-partner" name="involvement" value="partner" checked/, 'the choice is kept');
  // Donor and volunteer, the same way.
  const d = await post(good({ email: 'd@example.com', giving_frequency: '', giving_range: '' }));
  assert.equal(d.status, 422); assert.match(d.text, /href="#f-giving_frequency-one_time"/); assert.match(d.text, /href="#f-giving_range"/);
  const v = await post(volunteer({ email: 'v@example.com', group_size: '1', school_program: '', volunteer_help: [] }));
  assert.equal(v.status, 422); for (const id of ['f-group_size', 'f-school_program', 'f-volunteer_help-student_projects']) assert.match(v.text, new RegExp(`href="#${id}"`));
  const n = await post(question({ email: 'n@example.com', message: '' }));
  assert.equal(n.status, 422); assert.match(n.text, /Write your question/);
  const none = await post(good({ email: 'none@example.com', involvement: '' }));
  assert.equal(none.status, 422); assert.match(none.text, /href="#f-involvement-give">Choose how you would like to get involved\./);
  assert.deepEqual(await counts(), before, 'nothing saved');

  // A no-JavaScript visitor typed in every section, then chose "Give": the others are neither required nor stored.
  const r = await post(good({ email: 'everything@example.com', org_name: 'Should Not Be Saved', org_type: 'nonsense', partner_support: 'hacker', group_kind: 'student_group', group_size: 'many', skills: 'x'.repeat(900) }));
  assert.equal(r.status, 303);
  const row = await saved('everything@example.com');
  assert.equal(row.contact_type, 'donor'); assert.doesNotMatch(row.inquiry_message, /Should Not Be Saved|Coming as|Skills/); assert.deepEqual(row.supports, ['funding']);
});

test('the inquiry sets the contact type: a repeat sender typed "other" is upgraded, but a type staff chose is never overwritten', { skip }, async () => {
  const email = 'grows@example.com';
  await post(question({ email }));
  assert.equal((await saved(email)).contact_type, 'other');
  await post(good({ email }));
  assert.equal((await saved(email)).contact_type, 'donor', 'from "other" to donor');
  await post(partner({ email }));
  assert.equal((await saved(email)).contact_type, 'donor', 'staff (or an earlier answer) already set a real type: kept');
  assert.equal((await q('SELECT count(*)::int AS n FROM contacts WHERE contact_email = $1', [email])).rows[0].n, 1);
});

test('the staff CRM shows the new contact, and the type-specific answers as a labelled list on the timeline', { skip }, async () => {
  const admin = browser(app.base); await admin.login();
  const list = await admin.get('/admin/crm'); assert.equal(list.status, 200); assert.match(list.text, /Ada Lovelace/);
  const id = (await saved('acme@example.com')).contact_id;
  const page = await admin.get(`/admin/crm/${id}`); assert.equal(page.status, 200);
  assert.match(page.text, /<dl class="crm-dl crm-answers" aria-label="Answers from the Get Involved form">/);
  for (const [dt, dd] of [['Organization', 'Acme Foundation'], ['Kind of organization', 'Foundation or Grant Maker'], ['Website', 'https://acme.example.org/'], ['Role', 'Program Officer']]) {
    assert.ok(page.text.includes(`<dt>${dt}</dt><dd>${dd}</dd>`), dt);
  }
  assert.doesNotMatch(page.text, /Answers from the Get Involved form:\n/, 'the raw block is not shown as text');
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
    assert.equal(r.status, 303, name); assert.equal(r.location, '/get-involved/thanks', `${name}: the bot is told it worked`);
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
  const r = await post(volunteer({ name: 'B', email: 'not-an-email', message: 'short', consent_to_contact: [], phone: 'abc', school_program: '', pillars: ['made-up'] }));
  assert.equal(r.status, 422);
  for (const text of ['Enter your name.', 'Enter a valid email address.', 'Choose pillars from the list.', 'Tell us a little more',
    'Please agree that we may contact you about your inquiry.', 'Enter a valid phone number', 'Enter your school or university and program.']) assert.ok(r.text.includes(text), `missing: ${text}`);
  assert.match(r.text, /id="error-summary"/); assert.match(r.text, /href="#f-email"/); assert.match(r.text, /href="#f-pillars-education"/); assert.match(r.text, /href="#f-consent"/);
  assert.match(r.text, /aria-invalid="true"/);
  assert.match(r.text, /id="f-school_program"[^>]*aria-invalid="true"[^>]*aria-describedby="f-school_program-hint f-school_program-error"/, 'the error is tied to its field');
  assert.match(r.text, /value="not-an-email"/, 'what they typed is still there'); assert.doesNotMatch(r.text, /name="website"[^>]*value="[^"]/);
  assert.match(r.text, /id="f-group_kind-student_group" name="group_kind" value="student_group" checked/); assert.match(r.text, /value="Winter 2027"/);
  assert.deepEqual(await counts(), before);
});

test('no consent, no inquiry, for every type (even if everything else is perfect)', { skip }, async () => {
  const before = await counts();
  for (const make of [good, partner, volunteer, question]) {
    const { consent_to_contact, ...noConsent } = make({ email: 'noconsent@example.com' });
    const r = await post(noConsent); assert.equal(r.status, 422); assert.match(r.text, /Please agree that we may contact you/);
  }
  assert.deepEqual(await counts(), before);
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
    assert.equal(r.status, 303); assert.equal(r.location, '/get-involved/thanks');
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

test('hostile text: HTML stays text on the page, in the CRM and in emails, and line breaks cannot smuggle in email headers', { skip }, async () => {
  transport.sent.length = 0;
  const evil = '<script>alert(1)</script>';
  const r = await post(partner({ email: 'evil@example.com', name: `Eve\r\nBcc: attacker@example.com`, message: `${evil} <img src=x onerror=alert(2)> and more words`, org_name: `<b>Evil</b> ${evil}`, org_website: 'javascript:alert(1)' }));
  assert.equal(r.status, 422, 'a javascript: address is refused'); assert.match(r.text, /Enter a web address like example\.org/);
  assert.doesNotMatch(r.text, /<b>Evil<\/b>/); assert.match(r.text, /&lt;b&gt;Evil&lt;\/b&gt;/);
  assert.equal((await post(partner({ email: 'evil@example.com', name: `Eve\r\nBcc: attacker@example.com`, message: `${evil} <img src=x onerror=alert(2)> and more words`, org_name: `<b>Evil</b> ${evil}` }))).status, 303);
  const row = (await q(`SELECT contact_id, contact_first_name, contact_last_name FROM contacts WHERE contact_email = 'evil@example.com'`)).rows[0];
  assert.doesNotMatch(`${row.contact_first_name} ${row.contact_last_name}`, /[\r\n]/);
  for (const mail of transport.sent) { assert.doesNotMatch(mail.html, /<script>alert/); assert.doesNotMatch(mail.html, /<img src=x/); assert.doesNotMatch(mail.html, /<b>Evil/); assert.ok(!/attacker@example\.com/.test(JSON.stringify(mail.to))); assert.doesNotMatch(mail.subject, /[\r\n]/); }
  const admin = browser(app.base); await admin.login();
  const crm = await admin.get(`/admin/crm/${row.contact_id}`);
  assert.doesNotMatch(crm.text, /<script>alert\(1\)|<b>Evil/); assert.match(crm.text, /<dd>&lt;b&gt;Evil&lt;\/b&gt;/);
  const page = await post(good({ name: 'x', email: '"><script>alert(3)</script>', consent_to_contact: [] }));
  assert.doesNotMatch(page.text, /<script>alert\(3\)/); assert.match(page.text, /&lt;script&gt;alert\(3\)/);
});

test('the "from" page is only ever a plain path on our own site', { skip }, async () => {
  for (const bad of ['https://evil.example/phish', '//evil.example', '/../../etc/passwd', 'javascript:alert(1)']) {
    await post(good({ email: 'src@example.com', source_page: bad }));
    assert.equal((await saved('src@example.com')).inquiry_source_page, '/', bad);
  }
  assert.match((await (await fetch(`${app.base}/get-involved?from=/our-work/education`)).text()), /name="source_page" value="\/our-work\/education"/);
  assert.match((await (await fetch(`${app.base}/get-involved?from=https://evil.example`)).text()), /name="source_page" value="\/"/);
});
