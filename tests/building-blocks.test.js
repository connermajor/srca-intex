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
const good = (extra = {}) => ({
  inquiry_type: 'donor', name: '  Ada   Lovelace ', email: ' ADA@Example.COM ', phone: '+1 (801) 555-0100', country_state: 'United States: Utah',
  pillars: ['education', 'job_creation'], support_types: 'funding', giving_range: '500_2500', message: 'I would like to help children stay in school.',
  consent_to_contact: 'on', source_page: '/our-work/education', ...extra,
});

test('inquiry: a complete donor inquiry is accepted and cleaned up', () => {
  const { values, errors } = inquiry.validateInquiry(good());
  assert.deepEqual(errors, {});
  assert.equal(values.name, 'Ada Lovelace'); assert.equal(values.email, 'ada@example.com');
  assert.deepEqual(values.support_types, ['funding'], 'a single ticked box (a string) becomes a list');
  assert.equal(values.consent_to_contact, true); assert.equal(values.newsletter_opt_in, false);
  assert.equal(values.source_page, '/our-work/education');
});

test('inquiry: each required field is enforced, and consent is not optional', () => {
  const { errors } = inquiry.validateInquiry({});
  for (const field of ['inquiry_type', 'name', 'email', 'country_state', 'pillars', 'support_types', 'message', 'consent_to_contact']) assert.ok(errors[field], `${field} is required`);
  assert.equal(inquiry.validateInquiry(good({ consent_to_contact: '' })).errors.consent_to_contact.length > 0, true);
  assert.ok(inquiry.validateInquiry(good({ email: 'not an email' })).errors.email);
  assert.ok(inquiry.validateInquiry(good({ message: 'short' })).errors.message);
  assert.ok(inquiry.validateInquiry(good({ message: 'x'.repeat(4001) })).errors.message);
  assert.ok(inquiry.validateInquiry(good({ phone: 'abc' })).errors.phone);
  assert.equal(inquiry.validateInquiry(good({ phone: '' })).errors.phone, undefined, 'phone is optional');
});

test('inquiry: conditional rules from the brief (organization, giving range, university)', () => {
  assert.ok(inquiry.validateInquiry(good({ inquiry_type: 'university', university_program: 'BYU, Information Systems', giving_range: '' })).errors.organization_role, 'a university gives an organization');
  assert.ok(inquiry.validateInquiry(good({ inquiry_type: 'university', organization_role: 'BYU, student', university_program: '', giving_range: '' })).errors.university_program, 'universities give a program');
  assert.deepEqual(inquiry.validateInquiry(good({ inquiry_type: 'university', organization_role: 'BYU, student', university_program: 'BYU IS', giving_range: '' })).errors, {});
  assert.ok(inquiry.validateInquiry(good({ giving_range: '' })).errors.giving_range, 'donors give a range');
  const biz = inquiry.validateInquiry(good({ inquiry_type: 'business', organization_role: 'Acme, owner', giving_range: '500_2500', university_program: 'ignored' }));
  assert.deepEqual(biz.errors, {}); assert.equal(biz.values.giving_range, '', 'a giving range is never stored for a business'); assert.equal(biz.values.university_program, '');
  assert.ok(inquiry.validateInquiry(good({ writing_for_organization: 'on' })).errors.organization_role, 'ticking "for an organization" requires one');
});

test('inquiry: only values from our lists are accepted; the source page can only be a path on our own site', () => {
  assert.ok(inquiry.validateInquiry(good({ pillars: ['education', 'made-up'] })).errors.pillars);
  assert.ok(inquiry.validateInquiry(good({ inquiry_type: 'hacker' })).errors.inquiry_type);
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
  assert.equal(inquiry.checkSpam(body({ website: 'http://spam.example' }), secret, t0 + 5000).reason, 'honeypot');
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
