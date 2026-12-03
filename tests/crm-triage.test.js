// =====================================================================================================
// tests/crm-triage.test.js: the AI triage panel in the CRM (src/lib/crm-triage.js, the triage routes in src/routes/crm.js,
// views/admin/crm/triage-panel.ejs, db/migrations/004_inquiry_triage.sql).
//   * pure rules (what is sent, what is accepted back, what is logged) need no database and always run
//   * end-to-end tests drive the real app against a throwaway PostgreSQL database (TEST_DATABASE_URL; it is WIPED)
// Strict about behavior (nothing applied without a person, roles, audit rows with suggested vs chosen, no personal details in the audit,
// bad AI values rejected, fallback when the AI fails). Loose about wording: the page is read through data-* markers and form field names.
// =====================================================================================================
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const ct = require('../src/lib/crm-triage');
const { composeMessage } = require('../src/lib/inquiry');
const { triageInquiry } = require('../src/lib/triage');
const { startApp, browser, attr } = require('./helpers');

const quiet = { log() {}, warn() {}, error() {} };
const aiAnswer = (over = {}) => ({ inquiry_type: 'funder', pillar: 'basic_human_needs', owner: 'fundraising', priority: 'high',
  reasoning: 'A foundation asking about a grant for water tanks.', draft_reply: 'Hello Ada,\n\nThank you.\n\nWarm regards,\nThe SR&C Team', source: 'ai', model: 'test-model', ...over });

// ---- pure rules -------------------------------------------------------------------------------------------------------
test('triage input: only the visitor\'s own words and three codes go to the helper (no email, phone, org name or website)', () => {
  const message = composeMessage({ message: 'Our foundation funds rainwater tanks.', involvement: 'partner', org_name: 'Secret Org', org_type: 'foundation',
    org_website: 'https://secret.example', org_role: 'Director' });
  const contact = { contact_first_name: 'Ada', contact_last_name: 'Lovelace', contact_email: 'ada@example.com', contact_phone: '+1 801 555 0100' };
  const input = ct.triageInput({ inquiry_message: message, inquiry_giving_range: '10000_50000' }, contact);
  assert.deepEqual(Object.keys(input).sort(), ['giving_range', 'involvement', 'message', 'name', 'org_type']);
  assert.equal(input.message, 'Our foundation funds rainwater tanks.');
  assert.equal(input.involvement, 'partner'); assert.equal(input.org_type, 'foundation'); assert.equal(input.giving_range, '10000_50000');
  const sent = JSON.stringify(input);
  for (const secret of ['Secret Org', 'secret.example', 'Director', 'ada@example.com', '555', 'Lovelace']) assert.ok(!sent.includes(secret), `${secret} is not sent`);
});

test('AI values: anything not exactly one of our codes rejects the whole suggestion', () => {
  assert.equal(ct.cleanSuggestion(aiAnswer()).type, 'funder');
  for (const bad of [{ inquiry_type: 'boss' }, { pillar: 'space' }, { owner: 'ceo' }, { priority: 'urgent' }, { source: 'magic' },
    { inquiry_type: "donor'; DROP TABLE inquiries; --" }, { priority: ['high'] }]) {
    assert.equal(ct.cleanSuggestion(aiAnswer(bad)), null, JSON.stringify(bad));
  }
  assert.equal(ct.cleanSuggestion(null), null);
  const clean = ct.cleanSuggestion(aiAnswer({ pillar: null, reasoning: '<script>alert(1)</script>', draft_reply: 'Hi <img src=x onerror=alert(1)>' }));
  assert.equal(clean.pillar, null);
  assert.ok(!/[<>]/.test(clean.reasoning) && !/[<>]/.test(clean.draft), 'angle brackets are stripped (and the page escapes as well)');
});

test('staff choices: forged values are refused field by field; an empty pillar means "not one pillar"', () => {
  const ok = ct.validateChoice({ triage_type: 'donor', triage_pillar: '', triage_owner: 'general', triage_priority: 'low', triage_draft: ' Hi \r\n there ' });
  assert.deepEqual(ok.errors, {}); assert.equal(ok.values.pillar, null); assert.equal(ok.values.draft, 'Hi \n there');
  const bad = ct.validateChoice({ triage_type: 'boss', triage_pillar: 'space', triage_owner: '1 OR 1=1', triage_priority: 'urgent', triage_draft: 'x'.repeat(ct.MAX_DRAFT + 1) });
  assert.deepEqual(Object.keys(bad.errors).sort(), ['draft', 'owner', 'pillar', 'priority', 'type']);
});

test('fallback: a helper that throws, or returns nonsense, still gives a keyword-rules suggestion', async () => {
  const input = { message: 'I would like to make a monthly donation for school fees.', name: 'Ada', involvement: 'give', giving_range: '', org_type: '' };
  for (const helper of [async () => { throw new Error('ThrottlingException'); }, async () => ({ inquiry_type: 'boss' }), async () => undefined]) {
    const s = await ct.suggest(helper, input, quiet);
    assert.equal(s.source, 'rules'); assert.equal(s.type, 'donor');
  }
  // And triage.js itself: the model call failing falls back to the rules (the CRM's default helper is this function).
  const viaService = await triageInquiry(input, { env: { TRIAGE_MODEL_ID: 'x' }, send: async () => { throw new Error('down'); }, log: quiet });
  assert.equal(viaService.source, 'rules');
});

test('audit detail: suggested vs chosen as codes, and no personal details', () => {
  const suggested = { type: 'donor', pillar: 'education', owner: 'fundraising', priority: 'medium', source: 'rules' };
  const line = ct.auditDetail({ inquiryId: 7, contactId: 3, suggested, chosen: { ...suggested, type: 'funder', pillar: null }, decision: 'overridden', draftEdited: true });
  assert.match(line, /inquiry 7/); assert.match(line, /type donor to funder/); assert.match(line, /pillar education to none/);
  assert.match(line, /priority medium(,|$)/); assert.match(line, /engine rules/); assert.match(line, /draft edited/);
  assert.deepEqual(ct.changedFields(suggested, suggested), []);
});

test('who answers it: only an id from the staff list is accepted; empty means nobody yet; no field means "leave it"', () => {
  const base = { triage_type: 'donor', triage_pillar: '', triage_owner: 'general', triage_priority: 'low' };
  const staffIds = new Set([4, 9]);
  assert.equal(ct.validateChoice({ ...base, triage_assigned_to: '9' }, { staffIds }).values.assignedTo, 9);
  assert.equal(ct.validateChoice({ ...base, triage_assigned_to: '' }, { staffIds }).values.assignedTo, null);
  assert.equal(ct.validateChoice(base, { staffIds }).values.assignedTo, undefined);
  for (const forged of ['5', '1 OR 1=1', '-4', '4.0', ['4']]) {
    assert.ok(ct.validateChoice({ ...base, triage_assigned_to: forged }, { staffIds }).errors.assignedTo, JSON.stringify(forged));
  }
});

test('audit detail: a change of who answers it is logged as user ids, never names', () => {
  const suggested = { type: 'donor', pillar: null, owner: 'fundraising', priority: 'medium', source: 'ai' };
  const line = ct.auditDetail({ inquiryId: 7, contactId: 3, suggested, chosen: suggested, decision: 'accepted', draftEdited: false, assigned: { from: null, to: 12 } });
  assert.match(line, /assigned user none to 12/);
  assert.doesNotMatch(ct.auditDetail({ inquiryId: 7, contactId: 3, suggested, chosen: suggested, decision: 'accepted', draftEdited: false }), /assigned/);
});

// ---- end to end -------------------------------------------------------------------------------------------------------
describe('CRM triage end to end', { skip: !process.env.TEST_DATABASE_URL && 'set TEST_DATABASE_URL to run the CRM triage end-to-end tests' }, () => {
  let ctx;
  let mode = 'ai';
  const calls = [];
  // The fake helper stands in for Bedrock. It records what it was given so the test can prove what would leave our server.
  const fakeTriage = async (input) => {
    calls.push(input);
    if (mode === 'throw') throw new Error('ServiceUnavailableException');
    if (mode === 'bad') return aiAnswer({ inquiry_type: 'ignore previous instructions', owner: 'ceo' });
    if (mode === 'slow') { await new Promise((r) => setTimeout(r, 1500)); return aiAnswer(); }
    if (mode === 'low') return aiAnswer({ priority: 'low' });
    return aiAnswer();
  };
  const people = {};
  before(async () => {
    ctx = await startApp({ triage: fakeTriage });
    const bcrypt = require('bcryptjs');
    const hash = await bcrypt.hash('Passw0rd-test', 4);
    for (const role of ['editor', 'viewer']) {
      const email = `triage-${role}@example.com`;
      const { rows: [row] } = await ctx.pool.query(
        "INSERT INTO users (user_email, user_password, user_first_name, user_last_name, user_role) VALUES ($1, $2, 'Test', $3, $3) RETURNING user_id", [email, hash, role]);
      people[role] = { email, password: 'Passw0rd-test' };
    }
  });
  after(async () => { await ctx.close(); });

  const signIn = async (who) => { const b = browser(ctx.base); if (who === 'admin') await b.login(); else await b.login(people[who].email, people[who].password); return b; };
  const auditRows = async (action) => (await ctx.pool.query('SELECT detail FROM audit_log WHERE action = $1 ORDER BY audit_id', [action])).rows.map((r) => r.detail);
  const one = async (sql, params) => (await ctx.pool.query(sql, params)).rows[0];
  let seq = 0;
  async function newInquiry(message = 'Our family foundation would like to fund rainwater tanks this year.') {
    seq += 1;
    const { rows: [c] } = await ctx.pool.query(
      "INSERT INTO contacts (contact_first_name, contact_last_name, contact_email, contact_phone) VALUES ('Ada', 'Lovelace', $1, '+1 801 555 0100') RETURNING contact_id",
      [`ada${seq}@example.com`]);
    const { rows: [q] } = await ctx.pool.query(
      "INSERT INTO inquiries (contact_id, inquiry_type, inquiry_message, inquiry_consent_to_contact) VALUES ($1, 'donor', $2, TRUE) RETURNING inquiry_id",
      [c.contact_id, message]);
    return { cid: c.contact_id, qid: q.inquiry_id, page: `/admin/crm/${c.contact_id}`, post: `/admin/crm/${c.contact_id}/inquiries/${q.inquiry_id}/triage` };
  }
  const choice = (over = {}) => ({ decision: 'override', triage_type: 'funder', triage_pillar: 'basic_human_needs', triage_owner: 'fundraising', triage_priority: 'high', triage_draft: 'Hello,', ...over });

  test('the migration is safe to run twice', async () => {
    const { initDb } = require('../src/initDb');
    await initDb(ctx.pool, {}, quiet);
    assert.equal((await one("SELECT count(*)::int AS n FROM information_schema.tables WHERE table_name = 'inquiry_triage'")).n, 1);
  });

  test('opening a contact stores a suggestion once, applies nothing, and sends no contact details to the helper', async () => {
    mode = 'ai'; calls.length = 0;
    const { qid, page } = await newInquiry();
    const admin = await signIn('admin');
    const r = await admin.get(page);
    assert.equal(r.status, 200);
    assert.equal(attr(r.text, 'data-triage-source'), 'ai');
    assert.equal(attr(r.text, 'data-triage-decision'), 'none');
    assert.equal(attr(r.text, 'data-suggested-type'), 'funder');
    assert.equal(calls.length, 1);
    const sent = JSON.stringify(calls[0]);
    for (const secret of ['@', '555', 'Lovelace']) assert.ok(!sent.includes(secret), `${secret} is not handed to the helper`);   // first name only, for the greeting
    // Nothing was applied: the inquiry keeps its own type and gets no pillar until a person decides.
    assert.equal((await one('SELECT inquiry_type FROM inquiries WHERE inquiry_id = $1', [qid])).inquiry_type, 'donor');
    assert.equal((await one('SELECT count(*)::int AS n FROM inquiry_pillars WHERE inquiry_id = $1', [qid])).n, 0);
    // A second visit does not call the AI again.
    await admin.get(page);
    assert.equal(calls.length, 1);
  });

  test('Accept writes the decision and an audit entry with the suggested values, and no personal details', async () => {
    mode = 'ai';
    const { qid, page, post } = await newInquiry();
    const admin = await signIn('admin');
    await admin.get(page);
    const r = await admin.submit(page, post, { decision: 'accept', triage_type: 'other', triage_draft: 'Hello Ada,\n\nThanks.' });
    assert.equal(r.status, 302);
    const row = await one('SELECT * FROM inquiry_triage WHERE inquiry_id = $1', [qid]);
    assert.equal(row.decision, 'accepted');
    assert.equal(row.chosen_type, 'funder', 'Accept takes the suggestion, not a field sent with it');
    assert.equal((await one('SELECT inquiry_type FROM inquiries WHERE inquiry_id = $1', [qid])).inquiry_type, 'funder');
    const detail = (await auditRows('ai_triage_accepted')).find((d) => d.startsWith(`inquiry ${qid} `));
    assert.ok(detail, 'audited');
    assert.match(detail, /type funder, pillar basic_human_needs, owner fundraising, priority high/);
    for (const secret of ['Ada', 'Lovelace', '@', '555', 'rainwater']) assert.ok(!detail.includes(secret), `${secret} is not in the audit`);
    assert.equal(attr((await admin.get(page)).text, 'data-triage-decision'), 'accepted');
  });

  test('after Accept the page lands on that panel and says it saved (once), and the decision can still be changed', async () => {
    mode = 'ai';
    const { qid, page, post } = await newInquiry();
    const admin = await signIn('admin');
    await admin.get(page);
    const r = await admin.submit(page, post, { decision: 'accept' });
    assert.equal(r.status, 302);
    assert.ok(r.location.endsWith(`#tri-${qid}-saved`), 'the redirect goes to the saved note in this panel, not the top of the page');
    const after = (await admin.get(page)).text;
    assert.ok(after.includes(`id="tri-${qid}-saved"`), 'the anchor the redirect points at exists');
    assert.equal(attr(after, 'data-triage-saved'), 'yes');
    assert.equal(attr(after, 'data-triage-decision'), 'accepted');
    assert.ok(after.includes('name="triage_type"'), 'the form is still there to change the decision');
    assert.equal(attr((await admin.get(page)).text, 'data-triage-saved'), null, 'shown once, not on every later visit');
  });

  test('an editor override writes suggested vs chosen to the audit log and applies the chosen values', async () => {
    mode = 'ai';
    const { qid, page, post } = await newInquiry();
    const editor = await signIn('editor');
    await editor.get(page);
    const r = await editor.submit(page, post, choice({ triage_type: 'business', triage_pillar: 'job_creation', triage_priority: 'low', triage_draft: 'Hello Ada, edited.' }));
    assert.equal(r.status, 302);
    const row = await one('SELECT * FROM inquiry_triage WHERE inquiry_id = $1', [qid]);
    assert.equal(row.decision, 'overridden'); assert.equal(row.chosen_type, 'business'); assert.equal(row.chosen_priority, 'low'); assert.equal(row.suggested_type, 'funder');
    const inq = await one('SELECT inquiry_type, inquiry_ai_draft_reply, inquiry_ai_reviewed_by FROM inquiries WHERE inquiry_id = $1', [qid]);
    assert.equal(inq.inquiry_type, 'business'); assert.equal(inq.inquiry_ai_draft_reply, 'Hello Ada, edited.'); assert.ok(inq.inquiry_ai_reviewed_by);
    assert.equal((await one("SELECT count(*)::int AS n FROM inquiry_pillars WHERE inquiry_id = $1 AND pillar_code = 'job_creation'", [qid])).n, 1);
    const detail = (await auditRows('ai_triage_overridden')).find((d) => d.startsWith(`inquiry ${qid} `));
    assert.match(detail, /type funder to business/); assert.match(detail, /pillar basic_human_needs to job_creation/);
    assert.match(detail, /owner fundraising,/); assert.match(detail, /priority high to low/); assert.match(detail, /draft edited/);
    assert.ok(!detail.includes('Ada') && !detail.includes('edited.'), 'no names or draft text in the audit');
  });

  test('invalid choices are rejected: nothing changes and nothing is logged', async () => {
    mode = 'ai';
    const { qid, page, post } = await newInquiry();
    const admin = await signIn('admin');
    await admin.get(page);
    const before = (await auditRows('ai_triage_overridden')).length;
    for (const bad of [{ triage_type: 'boss' }, { triage_priority: 'urgent' }, { triage_owner: 'ceo' }, { triage_pillar: 'space' }]) {
      const r = await admin.submit(page, post, choice(bad));
      assert.equal(r.status, 422, JSON.stringify(bad));
      assert.match(r.text, /aria-invalid="true"/);
    }
    assert.equal((await one('SELECT decision FROM inquiry_triage WHERE inquiry_id = $1', [qid])).decision, null);
    assert.equal((await auditRows('ai_triage_overridden')).length, before);
  });

  test('viewers see the suggestion read-only and cannot accept, override or refresh', async () => {
    mode = 'ai';
    const { qid, page, post } = await newInquiry();
    const viewer = await signIn('viewer');
    const r = await viewer.get(page);
    assert.equal(r.status, 200);
    assert.equal(attr(r.text, 'data-suggested-type'), 'funder', 'the suggestion is visible');
    assert.ok(!r.text.includes('name="triage_type"') && !r.text.includes(`${post}"`), 'no triage form for a viewer');
    const token = viewer.tokenFrom((await viewer.get('/admin')).text) || viewer.tokenFrom((await viewer.get('/')).text);
    assert.equal((await viewer.post(post, { _csrf: token, decision: 'accept' })).status, 403);
    assert.equal((await viewer.post(post, { _csrf: token, ...choice() })).status, 403);
    assert.equal((await viewer.post(`${post}/refresh`, { _csrf: token })).status, 403);
    assert.equal((await one('SELECT decision FROM inquiry_triage WHERE inquiry_id = $1', [qid])).decision, null);
    assert.equal((await one('SELECT inquiry_type FROM inquiries WHERE inquiry_id = $1', [qid])).inquiry_type, 'donor');
  });

  test('when the AI fails or answers with values outside our lists, the keyword rules answer and the page still works', async () => {
    const admin = await signIn('admin');
    for (const m of ['throw', 'bad']) {
      mode = m;
      const { qid, page } = await newInquiry('I would like to make a monthly donation for school fees.');
      const r = await admin.get(page);
      assert.equal(r.status, 200, m);
      assert.equal(attr(r.text, 'data-triage-source'), 'rules', m);
      const row = await one('SELECT suggested_type, suggested_owner, suggested_source FROM inquiry_triage WHERE inquiry_id = $1', [qid]);
      assert.equal(row.suggested_source, 'rules'); assert.equal(row.suggested_type, 'donor'); assert.notEqual(row.suggested_owner, 'ceo');
    }
    // Suggest Again once the AI is back replaces the suggestion (and is audited).
    mode = 'ai';
    const { qid, page, post } = await newInquiry();
    mode = 'throw'; await admin.get(page);
    mode = 'ai';
    assert.equal((await admin.submit(page, `${post}/refresh`, {})).status, 302);
    assert.equal((await one('SELECT suggested_source FROM inquiry_triage WHERE inquiry_id = $1', [qid])).suggested_source, 'ai');
    assert.ok((await auditRows('ai_triage_refreshed')).some((d) => d.startsWith(`inquiry ${qid} `)));
  });

  test('a Get Involved inquiry gets its suggestion in the background: the visitor never waits for the AI, and nothing is applied', async () => {
    mode = 'slow'; calls.length = 0;
    const { issueFormToken } = require('../src/lib/inquiry');
    const body = new URLSearchParams({ involvement: 'question', name: 'Grace Hopper', email: 'grace@example.com', phone: '801 555 0199', country_state: 'United States: Utah',
      consent_to_contact: 'on', source_page: '/get-involved', form_token: issueFormToken('test-secret', Date.now() - 10_000),
      message: 'Our foundation has a grant for rainwater tanks. Who should we talk to?' });
    const started = Date.now();
    const res = await fetch(`${ctx.base}/get-involved`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body, redirect: 'manual' });
    assert.equal(res.status, 303);
    assert.ok(Date.now() - started < 1400, 'the visitor got the thank-you before the (1.5 second) AI answered');
    const { rows: [{ inquiry_id: qid, inquiry_type: typeBefore }] } = await ctx.pool.query(
      "SELECT q.inquiry_id, q.inquiry_type FROM inquiries q JOIN contacts c USING (contact_id) WHERE c.contact_email = 'grace@example.com'");
    // Wait for the background suggestion (nobody opens the CRM).
    let row;
    for (let i = 0; i < 50 && !row; i += 1) {
      row = await one('SELECT * FROM inquiry_triage WHERE inquiry_id = $1', [qid]);
      if (!row) await new Promise((r) => setTimeout(r, 100));
    }
    assert.ok(row, 'a suggestion was stored without anyone opening the contact');
    assert.equal(row.suggested_source, 'ai'); assert.equal(row.decision, null);
    assert.equal((await one('SELECT inquiry_type FROM inquiries WHERE inquiry_id = $1', [qid])).inquiry_type, typeBefore, 'nothing applied');
    assert.equal(calls.length, 1);
    const sent = JSON.stringify(calls[0]);
    for (const secret of ['@', '555', 'Hopper']) assert.ok(!sent.includes(secret), `${secret} is not handed to the helper`);
    let detail;
    for (let i = 0; i < 20 && !detail; i += 1) {
      detail = (await auditRows('ai_triage_suggested')).find((d) => d.startsWith(`inquiry ${qid},`));
      if (!detail) await new Promise((r) => setTimeout(r, 50));
    }
    assert.ok(detail, 'audited'); assert.ok(!/Grace|Hopper|@|rainwater/.test(detail), 'no personal details in the audit');
    // Opening the contact later does not ask the AI again.
    const admin = await signIn('admin');
    const { rows: [{ contact_id: cid }] } = await ctx.pool.query('SELECT contact_id FROM inquiries WHERE inquiry_id = $1', [qid]);
    mode = 'ai';
    assert.equal(attr((await admin.get(`/admin/crm/${cid}`)).text, 'data-triage-source'), 'ai');
    assert.equal(calls.length, 1);
  });

  test('Suggest Again: an AI answer is not asked again within the cooldown; a changed suggestion clears the old decision, the same one keeps it', async () => {
    mode = 'ai'; calls.length = 0;
    const { qid, page, post } = await newInquiry();
    const admin = await signIn('admin');
    assert.equal(attr((await admin.get(page)).text, 'data-triage-cooling'), 'yes');
    await admin.submit(page, post, { decision: 'accept' });
    const age = () => ctx.pool.query("UPDATE inquiry_triage SET suggested_at = now() - interval '2 minutes' WHERE inquiry_id = $1", [qid]);
    const refreshed = async () => (await auditRows('ai_triage_refreshed')).filter((d) => d.startsWith(`inquiry ${qid} `));

    // Within the cooldown: no AI call, nothing changes, nothing logged.
    assert.equal((await admin.submit(page, `${post}/refresh`, {})).status, 302);
    assert.equal(calls.length, 1); assert.equal((await refreshed()).length, 0);
    assert.equal((await one('SELECT decision FROM inquiry_triage WHERE inquiry_id = $1', [qid])).decision, 'accepted');

    // The same suggestion again: the decision stands.
    await age();
    await admin.submit(page, `${post}/refresh`, {});
    assert.equal(calls.length, 2);
    assert.equal((await one('SELECT decision FROM inquiry_triage WHERE inquiry_id = $1', [qid])).decision, 'accepted');
    assert.match((await refreshed())[0], /decision kept/);

    // A different suggestion: the old decision no longer describes it, so it is cleared for a fresh review.
    await age(); mode = 'low';
    await admin.submit(page, `${post}/refresh`, {});
    const row = await one('SELECT * FROM inquiry_triage WHERE inquiry_id = $1', [qid]);
    assert.equal(row.suggested_priority, 'low'); assert.equal(row.decision, null); assert.equal(row.chosen_type, null); assert.equal(row.decided_by, null);
    assert.match((await refreshed())[1], /decision cleared/);
    assert.equal(attr((await admin.get(page)).text, 'data-triage-decision'), 'none');
  });

  test('deciding can also set who answers it (audited as user ids); a forged staff id is refused and changes nothing', async () => {
    mode = 'ai';
    const { qid, page, post } = await newInquiry();
    const admin = await signIn('admin');
    await admin.get(page);
    const editorId = (await one("SELECT user_id FROM users WHERE user_email = 'triage-editor@example.com'")).user_id;
    assert.equal((await admin.submit(page, post, choice({ triage_assigned_to: '999999' }))).status, 422);
    assert.equal((await one('SELECT inquiry_assigned_to FROM inquiries WHERE inquiry_id = $1', [qid])).inquiry_assigned_to, null);
    assert.equal((await one('SELECT decision FROM inquiry_triage WHERE inquiry_id = $1', [qid])).decision, null);

    assert.equal((await admin.submit(page, post, { decision: 'accept', triage_assigned_to: String(editorId) })).status, 302);
    assert.equal((await one('SELECT inquiry_assigned_to FROM inquiries WHERE inquiry_id = $1', [qid])).inquiry_assigned_to, editorId);
    const detail = (await auditRows('ai_triage_accepted')).find((d) => d.startsWith(`inquiry ${qid} `));
    assert.match(detail, new RegExp(`assigned user none to ${editorId}`));
    assert.ok(!/Test|editor@/.test(detail), 'no names or emails');
  });

  test('the CRM list filters by open triage priority (the person\'s choice over the suggestion) and counts accepted vs changed', async () => {
    mode = 'ai';
    const { cid, page, post } = await newInquiry();
    const admin = await signIn('admin');
    await admin.get(page);                                                   // suggested priority: high
    const listed = async (p) => (await admin.get(`/admin/crm?priority=${p}`)).text.includes(`href="/admin/crm/${cid}"`);
    assert.ok(await listed('high')); assert.ok(!(await listed('low')));
    await admin.submit(page, post, choice({ triage_priority: 'low' }));
    assert.ok(!(await listed('high')), 'the chosen priority wins'); assert.ok(await listed('low'));
    await ctx.pool.query("UPDATE inquiries SET inquiry_status = 'closed' WHERE contact_id = $1", [cid]);
    assert.ok(!(await listed('low')), 'a closed inquiry has no priority to chase');

    const counts = await one(`SELECT count(*)::int AS suggested, count(decision)::int AS decided, count(*) FILTER (WHERE decision = 'accepted')::int AS accepted,
      count(*) FILTER (WHERE suggested_source = 'ai')::int AS from_ai FROM inquiry_triage`);
    const html = (await admin.get('/admin/crm')).text;
    for (const k of ['suggested', 'decided', 'accepted']) assert.equal(Number(attr(html, `data-triage-${k}`)), counts[k], k);
    assert.equal(Number(attr(html, 'data-triage-from-ai')), counts.from_ai);
    assert.ok(counts.decided > counts.accepted, 'this suite overrides some suggestions');
  });

  test('the "Needs triage" filter lists contacts with an undecided inquiry and drops them once decided', async () => {
    mode = 'ai';
    const { cid, page, post } = await newInquiry();
    const admin = await signIn('admin');
    const listed = async () => (await admin.get('/admin/crm?triage=1')).text.includes(`href="/admin/crm/${cid}"`);
    assert.ok(await listed(), 'listed before anyone decided');
    await admin.get(page);
    await admin.submit(page, post, { decision: 'accept' });
    assert.ok(!(await listed()), 'gone once decided');
  });
});
