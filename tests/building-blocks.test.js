// tests/building-blocks.test.js: the inquiry form rules, spam checks, business-day math, safe CSV, the mail sender, and the emails.
// No database and no network: these are pure pieces, so they run everywhere (including a laptop with nothing installed).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const inquiry = require('../src/lib/inquiry');
const { addBusinessDays, dueDate, isOverdue, isBusinessDay } = require('../src/lib/business-days');
const { toCsv, cell } = require('../src/lib/csv');
const { createMailer, memoryTransport, createSesTransport, transportFromEnv } = require('../src/lib/mailer');
const { autoReply, staffNotification, subjectSafe } = require('../src/lib/email-templates');

// ---------------------------------------------------------------------------------------------------- inquiry validation
// The Get Involved form: the first answer (involvement) decides which other questions count. One good form per type.
const good = (extra = {}) => ({
  involvement: 'give', name: '  Ada   Lovelace ', email: ' ADA@Example.COM ', phone: '+1 (801) 555-0100', country_state: 'United States: Utah',
  giving_frequency: 'monthly', giving_range: '500_2500', pillars: ['education', 'job_creation'], message: 'I would like to help children stay in school.',
  consent_to_contact: 'on', source_page: '/our-work/education', ...extra,
});
const partner = (extra = {}) => good({ involvement: 'partner', giving_frequency: '', giving_range: '', org_name: 'Acme Foundation', org_website: 'acme.example.org',
  org_role: 'Program Officer', org_type: 'foundation', partner_support: ['funding', 'expertise'], ...extra });
const volunteer = (extra = {}) => good({ involvement: 'volunteer', giving_frequency: '', giving_range: '', group_kind: 'student_group', group_size: '12',
  school_program: 'BYU, Information Systems', volunteer_help: 'student_projects', skills: 'Web design', timeframe: 'Summer 2027', ...extra });
const question = (extra = {}) => ({ involvement: 'question', name: 'Sam', email: 'sam@example.com', country_state: 'Fiji', message: 'Do you work on Malaita?', consent_to_contact: 'on', ...extra });

test('inquiry: a complete donor inquiry is accepted and cleaned up', () => {
  const { values, errors } = inquiry.validateInquiry(good());
  assert.deepEqual(errors, {});
  assert.equal(values.name, 'Ada Lovelace'); assert.equal(values.email, 'ada@example.com');
  assert.equal(values.inquiry_type, 'donor'); assert.deepEqual(values.support_types, ['funding'], 'a donor is offering funding');
  assert.equal(values.giving_frequency, 'monthly'); assert.equal(values.giving_range, '500_2500');
  assert.equal(values.consent_to_contact, true); assert.equal(values.newsletter_opt_in, false);
  assert.equal(values.source_page, '/our-work/education');
});

test('inquiry: each required field is enforced, and consent is not optional for any type', () => {
  const { errors } = inquiry.validateInquiry({});
  for (const field of ['involvement', 'name', 'email', 'country_state', 'consent_to_contact']) assert.ok(errors[field], `${field} is required`);
  for (const make of [good, partner, volunteer, question]) assert.ok(inquiry.validateInquiry(make({ consent_to_contact: '' })).errors.consent_to_contact, 'consent for every type');
  assert.ok(inquiry.validateInquiry(good({ email: 'not an email' })).errors.email);
  assert.ok(inquiry.validateInquiry(good({ message: 'short' })).errors.message, 'a message, if given, is at least a sentence');
  assert.ok(inquiry.validateInquiry(good({ message: 'x'.repeat(4001) })).errors.message);
  assert.equal(inquiry.validateInquiry(good({ message: '' })).errors.message, undefined, 'the message is optional for a donor');
  assert.ok(inquiry.validateInquiry(question({ message: '' })).errors.message, 'but required for a question');
  assert.ok(inquiry.validateInquiry(good({ phone: 'abc' })).errors.phone);
  assert.equal(inquiry.validateInquiry(good({ phone: '' })).errors.phone, undefined, 'phone is optional');
});

test('inquiry: each type has its own required questions', () => {
  const donor = inquiry.validateInquiry(good({ giving_frequency: '', giving_range: '' })).errors;
  assert.ok(donor.giving_frequency && donor.giving_range);
  assert.equal(inquiry.validateInquiry(good({ pillars: [] })).errors.pillars, undefined, 'pillars are optional');

  assert.deepEqual(inquiry.validateInquiry(partner()).errors, {});
  const p = inquiry.validateInquiry(partner({ org_name: '', org_role: '', org_type: '', partner_support: [] })).errors;
  for (const f of ['org_name', 'org_role', 'org_type', 'partner_support']) assert.ok(p[f], `partner: ${f}`);
  assert.ok(inquiry.validateInquiry(partner({ org_website: 'javascript:alert(1)' })).errors.org_website);
  assert.ok(inquiry.validateInquiry(partner({ org_website: 'not a site' })).errors.org_website);
  assert.equal(inquiry.validateInquiry(partner({ org_website: '' })).errors.org_website, undefined, 'the website is optional');

  assert.deepEqual(inquiry.validateInquiry(volunteer()).errors, {});
  const v = inquiry.validateInquiry(volunteer({ group_kind: '', volunteer_help: [] })).errors;
  assert.ok(v.group_kind && v.volunteer_help);
  assert.ok(inquiry.validateInquiry(volunteer({ group_size: '1' })).errors.group_size, 'a group is at least two people');
  assert.ok(inquiry.validateInquiry(volunteer({ group_size: 'ten' })).errors.group_size);
  assert.ok(inquiry.validateInquiry(volunteer({ school_program: '' })).errors.school_program, 'a student group names its school');
  assert.deepEqual(inquiry.validateInquiry(volunteer({ group_kind: 'individual', group_size: '', school_program: '' })).errors, {}, 'one person needs no group size or school');
  assert.ok(inquiry.validateInquiry(volunteer({ volunteer_help: ['funding'] })).errors.volunteer_help, 'funding is not a volunteer offer');

  assert.deepEqual(inquiry.validateInquiry(question()).errors, {});
});

test('inquiry: answers to the OTHER types\' questions are ignored: never required, never stored', () => {
  // A visitor without JavaScript typed in the partner and volunteer sections, then chose "Give".
  const { values, errors } = inquiry.validateInquiry(good({ org_name: 'Acme', org_type: 'made-up', partner_support: ['hacker'], group_kind: 'student_group', group_size: 'lots', volunteer_help: 'x', skills: 'y'.repeat(999) }));
  assert.deepEqual(errors, {}, 'no error from a section that does not apply');
  assert.equal(values.org_name, ''); assert.equal(values.org_type, ''); assert.deepEqual(values.partner_support, []);
  assert.equal(values.group_kind, ''); assert.equal(values.group_size, ''); assert.equal(values.skills, '');
  assert.equal(inquiry.validateInquiry(partner({ giving_range: '500_2500', giving_frequency: 'monthly' })).values.giving_range, '', 'a partner has no giving range');
  const q = inquiry.validateInquiry(question({ pillars: ['education'], volunteer_help: 'mentoring', giving_range: 'over_50000' })).values;
  assert.deepEqual(q.pillars, []); assert.deepEqual(q.support_types, []); assert.equal(q.giving_range, ''); assert.equal(q.inquiry_type, 'other');
});

test('inquiry: each type maps to the stored inquiry type, kinds of help and job title', () => {
  const p = inquiry.validateInquiry(partner()).values;
  assert.equal(p.inquiry_type, 'funder'); assert.deepEqual(p.support_types, ['funding', 'expertise']);
  assert.equal(p.organization_role, 'Program Officer, Acme Foundation'); assert.equal(p.org_website, 'https://acme.example.org/');
  assert.equal(inquiry.validateInquiry(partner({ org_type: 'university' })).values.inquiry_type, 'university');
  assert.equal(inquiry.validateInquiry(partner({ org_type: 'church' })).values.inquiry_type, 'other');
  const v = inquiry.validateInquiry(volunteer()).values;
  assert.equal(v.inquiry_type, 'volunteer_mentor'); assert.deepEqual(v.support_types, ['student_projects']); assert.equal(v.university_program, 'BYU, Information Systems');
  assert.equal(inquiry.CONTACT_TYPE_FROM_INVOLVEMENT.partner, 'partner'); assert.equal(inquiry.CONTACT_TYPE_FROM_INVOLVEMENT.question, 'other');
});

test('inquiry: answers without a column of their own are stored as labelled lines after the message', () => {
  const text = inquiry.composeMessage(inquiry.validateInquiry(volunteer({ message: 'We would love to help.' })).values);
  assert.equal(text, ['We would love to help.', '', 'Answers from the Get Involved form:', '- Getting involved by: Volunteer or Bring a Group', '- Coming as: A Student or University Group',
    '- Group size: 12', '- School or university and program: BYU, Information Systems', '- Skills: Web design', '- When: Summer 2027'].join('\n'));
  assert.match(inquiry.composeMessage(inquiry.validateInquiry(good({ message: '' })).values), /^Answers from the Get Involved form:\n- Getting involved by: Give\n- Giving: A Monthly Gift$/);
  assert.equal(inquiry.composeMessage({ message: 'An old inquiry.' }), 'An old inquiry.', 'an inquiry from before this form is unchanged');
});

test('inquiry: only values from our lists are accepted; the source page can only be a path on our own site', () => {
  assert.ok(inquiry.validateInquiry(good({ pillars: ['education', 'made-up'] })).errors.pillars);
  assert.ok(inquiry.validateInquiry(good({ involvement: 'hacker' })).errors.involvement);
  assert.ok(inquiry.validateInquiry(good({ country_state: 'Atlantis' })).errors.country_state);
  for (const bad of ['https://evil.example/x', '//evil.example', 'javascript:alert(1)', '/ok/../../etc', '/a//b', 'x'.repeat(300)]) assert.equal(inquiry.validateInquiry(good({ source_page: bad })).values.source_page, '/', bad.slice(0, 30));
  assert.equal(inquiry.validateInquiry(good({ name: 'A\u0000da\nL' })).values.name, 'A da L', 'control characters removed');
});

test('inquiry: HTML in a name is kept as plain text (it is escaped when shown, not when stored)', () => {
  assert.equal(inquiry.validateInquiry(good({ name: '<script>alert(1)</script>' })).values.name, '<script>alert(1)</script>');
});

// ---------------------------------------------------------------------------------------------------- spam checks
test('spam: honeypot, minimum time, signed token, and an old page', () => {
  const secret = 's3cret'; const t0 = 1_800_000_000_000;
  const token = inquiry.issueFormToken(secret, t0);
  const body = (extra = {}) => ({ form_token: token, ...extra });
  assert.deepEqual(inquiry.checkSpam(body(), secret, t0 + 5000), { ok: true, reason: null });
  assert.equal(inquiry.checkSpam(body({ [inquiry.HONEYPOT_FIELD]: 'http://spam.example' }), secret, t0 + 5000).reason, 'honeypot');
  assert.equal(inquiry.checkSpam(body({ [inquiry.HONEYPOT_FIELD]: '   ' }), secret, t0 + 5000).ok, true, 'only spaces is still empty');
  assert.equal(inquiry.checkSpam(body({ website: 'https://ada.example' }), secret, t0 + 5000).ok, true, 'a field a browser might autofill is never the trap');
  const links = (n) => Array.from({ length: n }, (_, i) => `https://l${i}.example`).join(' ');
  assert.equal(inquiry.checkSpam(body({ message: links(inquiry.MAX_LINKS) }), secret, t0 + 5000).ok, true, 'a few links are fine');
  assert.equal(inquiry.checkSpam(body({ message: links(inquiry.MAX_LINKS + 1) }), secret, t0 + 5000).reason, 'too_many_links');
  assert.equal(inquiry.checkSpam(body({ org_website: 'https://org.example', message: links(inquiry.MAX_LINKS) }), secret, t0 + 5000).ok, true, 'the website box itself is not counted');
  assert.equal(inquiry.checkSpam(body({ message: 'x'.repeat(inquiry.LIMITS.messageMax + 200) }), secret, t0 + 5000).ok, true, 'just over the limit is a person: they get the normal error');
  assert.equal(inquiry.checkSpam(body({ message: 'x'.repeat(inquiry.LIMITS.messageMax * 2 + 1) }), secret, t0 + 5000).reason, 'too_long');
  assert.equal(inquiry.checkSpam(body(), secret, t0 + 1000).reason, 'too_fast');
  assert.equal(inquiry.checkSpam(body(), secret, t0 + 25 * 3600 * 1000).reason, 'expired');
  assert.equal(inquiry.checkSpam({}, secret, t0 + 5000).reason, 'bad_token');
  assert.equal(inquiry.checkSpam({ form_token: `${t0 - 99999}.${token.split('.')[1]}` }, secret, t0 + 5000).reason, 'bad_token', 'the time cannot be changed');
  assert.equal(inquiry.checkSpam(body(), 'a-different-secret', t0 + 5000).reason, 'bad_token');
});

// ---------------------------------------------------------------------------------------------------- business days
const d = (s) => new Date(`${s}T10:00:00Z`);
test('business days: weekends are skipped, holidays can be skipped, and the due date is whole business days later', () => {
  assert.equal(isBusinessDay(d('2026-12-05')), false, 'Saturday');
  assert.equal(addBusinessDays(d('2026-11-30'), 5).toISOString().slice(0, 10), '2026-12-07', 'Monday + 5 = next Monday');
  assert.equal(addBusinessDays(d('2026-12-04'), 1).toISOString().slice(0, 10), '2026-12-07', 'Friday + 1 = Monday');
  assert.equal(addBusinessDays(d('2026-12-05'), 1).toISOString().slice(0, 10), '2026-12-07', 'Saturday + 1 = Monday');
  assert.equal(addBusinessDays(d('2026-11-30'), 5, ['2026-12-03']).toISOString().slice(0, 10), '2026-12-08', 'a holiday does not count');
  assert.equal(dueDate(d('2026-11-30')).toISOString().slice(0, 10), '2026-12-07');
});
test('business days: overdue starts the day AFTER the due date, so staff get the whole fifth day', () => {
  const received = d('2026-11-30');
  assert.equal(isOverdue(received, new Date('2026-12-07T23:59:59Z')), false);
  assert.equal(isOverdue(received, new Date('2026-12-08T00:00:00Z')), true);
  assert.equal(isOverdue(received, new Date('2026-12-02T12:00:00Z')), false);
  assert.equal(isOverdue(received, new Date('2026-12-08T00:00:00Z'), { holidays: ['2026-12-03'] }), false, 'a holiday pushes it out a day');
});

// ---------------------------------------------------------------------------------------------------- CSV
test('csv: quotes, commas, line breaks, accents, and a byte-order mark for Excel', () => {
  const csv = toCsv([{ key: 'name', label: 'Name' }, { key: 'note', label: 'Note' }], [{ name: 'Ada, "the first"', note: 'line one\nline two' }, { name: 'José', note: null }]);
  assert.ok(csv.startsWith('﻿Name,Note\r\n'));
  assert.ok(csv.includes('"Ada, ""the first""","line one\nline two"\r\n'));
  assert.ok(csv.includes('José,\r\n'));
  assert.ok(!toCsv([{ key: 'a', label: 'A' }], [], { bom: false }).startsWith('﻿'));
});
test('csv injection: text that a spreadsheet would run as a formula is defused; real numbers are not touched', () => {
  for (const evil of ['=1+1', '+SUM(A1)', '-2+3', '@SUM(1)', '=HYPERLINK("http://evil.example","click")', '\t=1', '\r=1']) assert.ok(cell(evil).replace(/^"/, '').startsWith("'"), `defused: ${JSON.stringify(evil)}`);
  assert.equal(cell(-5), '-5'); assert.equal(cell(12.5), '12.5'); assert.equal(cell(true), 'true');
  assert.equal(cell(['a', 'b']), 'a; b'); assert.equal(cell(new Date('2026-12-01T00:00:00Z')), '2026-12-01T00:00:00.000Z');
});

// ---------------------------------------------------------------------------------------------------- mail sender
const okMail = { to: 'ada@example.com', subject: 'Hello', html: '<p>Hi</p>', text: 'Hi' };
test('mailer: sends through the transport with clean values', async () => {
  const transport = memoryTransport();
  const mailer = createMailer({ transport, from: 'SR&C <no-reply@example.org>', replyTo: 'team@example.org' });
  const result = await mailer.send({ ...okMail, to: [' ada@example.com '] });
  assert.equal(result.id, 'memory-1');
  assert.deepEqual(transport.sent[0], { from: 'SR&C <no-reply@example.org>', to: ['ada@example.com'], subject: 'Hello', html: '<p>Hi</p>', text: 'Hi', replyTo: 'team@example.org' });
  await mailer.send({ ...okMail, replyTo: 'someone@example.org' });
  assert.equal(transport.sent[1].replyTo, 'someone@example.org');
});
test('mailer: header injection and bad input are refused before anything is sent', async () => {
  const transport = memoryTransport();
  const mailer = createMailer({ transport, from: 'no-reply@example.org' });
  for (const bad of [{ subject: 'Hi\r\nBcc: victim@example.com' }, { to: 'a@example.com\nBcc: b@example.com' }, { to: 'not-an-address' }, { to: [] }, { to: Array(11).fill('a@example.com') },
    { subject: '' }, { subject: 'x'.repeat(201) }, { html: '' }, { text: undefined }, { html: 'x'.repeat(300 * 1024) }, { replyTo: 'x\ny@example.com' }]) {
    await assert.rejects(mailer.send({ ...okMail, ...bad }), Error, JSON.stringify(bad).slice(0, 50));
  }
  assert.equal(transport.sent.length, 0, 'nothing was sent');
  assert.throws(() => createMailer({ transport, from: 'a@example.com\nBcc: x@example.com' }));
  assert.throws(() => createMailer({ transport, from: 'nonsense' }));
});
test('mailer: the Amazon SES transport builds the right request (tested with a fake SES, no AWS)', async () => {
  const calls = [];
  class FakeCommand { constructor(input) { this.input = input; } }
  const client = { send: async (command) => { calls.push(command.input); return { MessageId: 'abc123' }; } };
  const mailer = createMailer({ transport: createSesTransport({ client, SendEmailCommand: FakeCommand, configurationSet: 'srca' }), from: 'SR&C <no-reply@example.org>' });
  const result = await mailer.send({ ...okMail, replyTo: 'team@example.org' });
  assert.equal(result.id, 'abc123');
  assert.deepEqual(calls[0], {
    FromEmailAddress: 'SR&C <no-reply@example.org>', Destination: { ToAddresses: ['ada@example.com'] }, ReplyToAddresses: ['team@example.org'], ConfigurationSetName: 'srca',
    Content: { Simple: { Subject: { Data: 'Hello', Charset: 'UTF-8' }, Body: { Html: { Data: '<p>Hi</p>', Charset: 'UTF-8' }, Text: { Data: 'Hi', Charset: 'UTF-8' } } } },
  });
});
test('mailer: the environment chooses the transport, and a half-set-up SES refuses to start', () => {
  assert.ok(transportFromEnv({}).transport.send, 'console by default, so a developer never emails real people by accident');
  assert.throws(() => transportFromEnv({ EMAIL_TRANSPORT: 'ses' }), /EMAIL_FROM/);
  assert.throws(() => transportFromEnv({ EMAIL_TRANSPORT: 'carrier-pigeon' }), /ses/);
});

// ---------------------------------------------------------------------------------------------------- email templates
test('emails: visitor-supplied text is escaped, subjects stay on one line, and both HTML and text exist', () => {
  const evil = '<script>alert(1)</script> & "quotes"';
  const reply = autoReply({ name: evil, typeLabel: 'Individual Donor', message: `<img src=x onerror=alert(1)> ${evil}` });
  assert.ok(!reply.html.includes('<script>') && !reply.html.includes('<img src=x'), 'no raw tags from the visitor');
  assert.ok(reply.html.includes('&lt;script&gt;') && reply.html.includes('&lt;img src=x'));
  assert.ok(reply.html.includes('five business days') && reply.text.includes('five business days'));
  assert.ok(!/<style|<script|<link/i.test(reply.html), 'inline styles only, no scripts');
  assert.ok(reply.html.includes('width="600"') && reply.html.includes('display:none'), '600 px wide with a hidden preheader');
  assert.ok(reply.text.length > 50 && !/<(table|tr|td|p|h1|span|body|html)\b/i.test(reply.text), 'the plain-text twin has none of our own HTML markup (what a visitor typed stays as typed; plain text is never run)');

  const note = staffNotification({ inquiry: { typeLabel: 'Business', name: 'Eve\r\nBcc: x@y.z', email: 'e@example.com', message: evil, pillarsLabel: 'Education' }, adminUrl: 'https://admin.example.org/inquiries/7' });
  assert.ok(!/[\r\n]/.test(note.subject), 'no line breaks in the subject');
  assert.ok(note.html.includes('href="https://admin.example.org/inquiries/7"') && note.text.includes('https://admin.example.org/inquiries/7'));
  assert.ok(!note.html.includes('<script>'));
  assert.ok(!staffNotification({ inquiry: { typeLabel: 'Other', name: 'A', email: 'a@b.co', message: 'hello there friend' } }).html.includes('Open in the Admin Site'), 'no button without a link');
  assert.equal(subjectSafe('a\nb\u0000c'), 'a b c');
});
test('emails: the whole chain works together (form values to a sent confirmation)', async () => {
  const { values, errors } = inquiry.validateInquiry(good());
  assert.deepEqual(errors, {});
  const transport = memoryTransport();
  const mailer = createMailer({ transport, from: 'SR&C <no-reply@example.org>' });
  const mail = autoReply({ name: values.name, typeLabel: inquiry.labelOf(inquiry.INQUIRY_TYPES, values.inquiry_type), message: values.message });
  await mailer.send({ to: values.email, ...mail });
  assert.equal(transport.sent[0].to[0], 'ada@example.com'); assert.match(transport.sent[0].html, /Thank you, Ada/);
});
