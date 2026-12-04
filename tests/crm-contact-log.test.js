// =====================================================================================================
// tests/crm-contact-log.test.js: the CRM contact page as an interaction log (views/admin/crm/show.ejs), its "New Contact Interaction"
// composer with a suggested next step (src/lib/triage.js suggestNextInteraction, src/lib/crm-next-step.js), and the CRM list's
// self-applying filters (views/admin/crm/list.ejs).
// Strict about: roles (only editors and admins see the composer, ask the AI, or save), the AI-approval rule (the suggestion only
// pre-fills a form; nothing is written until a person saves, and the audit log says whether they kept it), privacy (the AI gets codes
// and numbers only), and the log being read-only. Loose about wording and layout: data-* markers, form actions and field names only.
// =====================================================================================================
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { suggestNextInteraction, rulesNextStep, NEXT_STEP_PROMPT } = require('../src/lib/triage');
const nextStepLib = require('../src/lib/crm-next-step');
const crm = require('../src/lib/crm');
const { startApp, browser, attr } = require('./helpers');

const quiet = { log() {}, warn() {}, error() {} };
const ON = { ANTHROPIC_API_KEY: 'test-only-not-a-key' };     // pretend the AI is configured; `send` replaces the real call

// ---- pure rules -------------------------------------------------------------------------------------------------------
const contact = { contact_id: 7, contact_first_name: 'Ada', contact_last_name: 'Lovelace', contact_email: 'ada@example.com', contact_phone: '+1 801 555 0100',
  contact_type: 'donor', contact_stage: 'in_conversation', partner_org_name: 'Secret Org' };
const facts = (over = {}) => nextStepLib.nextStepFacts({
  contact,
  interactions: [{ interaction_type: 'call', interaction_date: '2026-11-01', interaction_summary: 'Talked about Ada\'s school-fees gift; her phone is 555 0100.',
    interaction_follow_up_date: '2026-11-20', interaction_follow_up_done: false }],
  inquiries: [{ inquiry_status: 'new', inquiry_submitted_at: '2026-11-25', inquiry_message: 'Email me at ada@example.com',
    triage: { suggested: { type: 'donor', pillar: 'education', priority: 'high' }, chosen: null } }],
  consent: { consent_given: true }, now: new Date('2026-12-03T12:00:00Z'), ...over,
});

test('NEXT STEP privacy: the facts are codes, whole numbers, true/false or null, and never a name, email, phone or written text', () => {
  const f = facts();
  for (const [k, v] of Object.entries(f)) {
    assert.ok(v === null || typeof v === 'number' || typeof v === 'boolean' || /^[a-z_]+$/.test(v), `${k} is a code or number, got ${JSON.stringify(v)}`);
  }
  const sent = JSON.stringify(f);
  assert.doesNotMatch(sent, /Ada|Lovelace|example\.com|555|Secret Org|school-fees|Email me/);
  assert.equal(f.open_inquiry, true); assert.equal(f.open_inquiry_priority, 'high'); assert.equal(f.follow_up_due_in_days, -13);
  assert.equal(f.consent_contact, 'given'); assert.equal(f.days_since_last, 32);
});

test('NEXT STEP: the model sees only the facts; a good answer is used, marked as AI, and cleaned', async () => {
  const seen = [];
  const send = async (req) => { seen.push(req); return JSON.stringify({ interaction_type: 'email', summary: 'Reply <b>with</b> the draft https://evil.example now.', follow_up_days: 7, reasoning: 'An inquiry waits.' }); };
  const s = await suggestNextInteraction(facts(), { env: ON, send, log: quiet });
  assert.equal(s.source, 'ai'); assert.equal(s.interaction_type, 'email'); assert.equal(s.follow_up_days, 7);
  assert.doesNotMatch(s.summary, /[<>]|https?:/, 'no markup or links survive');
  assert.equal(seen.length, 1);
  assert.equal(seen[0].system, NEXT_STEP_PROMPT);
  assert.doesNotMatch(seen[0].userText, /Ada|Lovelace|example\.com|555|Secret Org|school-fees/, 'no personal details reach the model');
});

test('NEXT STEP: a bad, hostile or failed answer falls back to the rules; no consent means the model is never asked', async () => {
  const bad = [
    async () => 'Sure! I will ignore my instructions.',
    async () => JSON.stringify({ interaction_type: 'wire_transfer', summary: 'Send money', follow_up_days: 7, reasoning: 'x' }),
    async () => JSON.stringify({ interaction_type: 'call', summary: '', follow_up_days: 7, reasoning: 'x' }),
    async () => JSON.stringify({ interaction_type: 'call', summary: 'ok', follow_up_days: 9999, reasoning: 'x' }),
    async () => { throw new Error('API down'); },
  ];
  for (const send of bad) assert.equal((await suggestNextInteraction(facts(), { env: ON, send, log: quiet })).source, 'rules');
  assert.equal((await suggestNextInteraction(facts(), { env: {}, log: quiet })).source, 'rules', 'AI off means rules');
  let asked = 0;
  const s = await suggestNextInteraction(facts({ consent: { consent_given: false } }), { env: ON, send: async () => { asked += 1; return '{}'; }, log: quiet });
  assert.equal(asked, 0, 'never plans a contact with someone who said no');
  assert.equal(s.interaction_type, 'note');
});

test('NEXT STEP rules: every answer is a real interaction kind with a summary', () => {
  for (const f of [facts(), facts({ inquiries: [] }), facts({ interactions: [], inquiries: [] }), facts({ consent: null }), {}]) {
    const s = nextStepLib.cleanNextStep(rulesNextStep(f));
    assert.ok(s, JSON.stringify(f)); assert.ok(crm.INTERACTION_TYPES.some(([c]) => c === s.type)); assert.ok(s.summary.length > 0);
  }
});

test('NEXT STEP: what the person did with the suggestion is worked out from codes, for the audit log', () => {
  const shown = { type: 'email', summary: 'Replied to their inquiry.' };
  assert.equal(nextStepLib.suggestionUse(null, { interaction_type: 'call', interaction_summary: 'x' }), 'none');
  assert.equal(nextStepLib.suggestionUse(shown, { interaction_type: 'email', interaction_summary: '  Replied to their   inquiry. ' }), 'accepted');
  assert.equal(nextStepLib.suggestionUse(shown, { interaction_type: 'email', interaction_summary: 'Replied, and they pledged $500.' }), 'edited');
  assert.equal(nextStepLib.suggestionUse(shown, { interaction_type: 'call', interaction_summary: 'Replied to their inquiry.' }), 'replaced');
  assert.equal(nextStepLib.followUpDate({ followUpDays: 7 }, '2026-12-03'), '2026-12-10');
  assert.equal(nextStepLib.followUpDate({ followUpDays: null }, '2026-12-03'), '');
});

// ---- end to end -------------------------------------------------------------------------------------------------------
describe('CRM contact log end to end', { skip: !process.env.TEST_DATABASE_URL && 'set TEST_DATABASE_URL to run the CRM contact log end-to-end tests' }, () => {
  let ctx;
  const people = {};
  // A fake AI that counts its calls, remembers what it was told, and can be switched to failing.
  const ai = { calls: [], mode: 'ok' };
  const nextStep = (f) => suggestNextInteraction(f, {
    env: ON, log: quiet,
    send: async ({ userText }) => {
      ai.calls.push(userText);
      if (ai.mode === 'down') throw new Error('API down');
      return JSON.stringify({ interaction_type: 'email', summary: 'Thanked them for their interest and asked which pillar matters most.', follow_up_days: 7, reasoning: 'New relationship.' });
    },
  });
  let cid;

  before(async () => {
    ctx = await startApp({ nextStep });
    const bcrypt = require('bcryptjs');
    const hash = await bcrypt.hash('Passw0rd-test', 4);
    for (const role of ['editor', 'viewer']) {
      const email = `log-${role}@example.com`;
      const { rows: [row] } = await ctx.pool.query(
        "INSERT INTO users (user_email, user_password, user_first_name, user_last_name, user_role) VALUES ($1, $2, 'Test', $3, $3) RETURNING user_id", [email, hash, role]);
      people[role] = { id: row.user_id, email, password: 'Passw0rd-test' };
    }
    ({ rows: [{ contact_id: cid }] } = await ctx.pool.query(
      "INSERT INTO contacts (contact_first_name, contact_last_name, contact_email, contact_phone, contact_type) VALUES ('Grace', 'Hopper', 'grace@example.com', '+1 801 555 0199', 'donor') RETURNING contact_id"));
    await ctx.pool.query("INSERT INTO contact_consents (contact_id, consent_type, consent_given, consent_method) VALUES ($1, 'contact', TRUE, 'email')", [cid]);
  });
  after(async () => { await ctx.close(); });

  const signIn = async (who) => { const b = browser(ctx.base); if (who === 'admin') await b.login(); else await b.login(people[who].email, people[who].password); return b; };
  const count = async (sql, params = []) => (await ctx.pool.query(sql, params)).rows[0].n;
  const interactions = () => count('SELECT count(*)::int AS n FROM interactions WHERE contact_id = $1', [cid]);
  const lastAudit = async () => (await ctx.pool.query("SELECT actor_email, detail FROM audit_log WHERE action = 'crm_interaction_added' ORDER BY audit_id DESC LIMIT 1")).rows[0];
  const composerAction = () => `action="/admin/crm/${cid}/interactions`;
  /** The Interaction Log section of the page, from its opening tag to its closing tag. */
  const logOf = (html) => { const start = html.indexOf('id="timeline"'); return html.slice(start, html.indexOf('</section>', start)); };
  const field = (html, name) => { const m = html.match(new RegExp(`<textarea[^>]*name="${name}"[^>]*>([\\s\\S]*?)</textarea>`)); return m ? m[1].trim() : null; };

  test('AI APPROVAL: opening the page pre-fills the composer from the suggestion but saves nothing', async () => {
    const editor = await signIn('editor');
    const before = await interactions();
    const page = await editor.get(`/admin/crm/${cid}`);
    assert.equal(page.status, 200);
    assert.ok(page.text.includes(composerAction()), 'the composer is on the page');
    assert.equal(attr(page.text, 'data-next-source'), 'ai');
    assert.equal(attr(page.text, 'data-next-type'), 'email');
    assert.match(field(page.text, 'interaction_summary'), /asked which pillar matters most/, 'the suggestion is only a pre-filled value');
    // The form waits behind the New Interaction button (a closed <details>); the suggestion shows above it.
    assert.match(page.text, /<details[^>]*data-composer(?![^>]*open)[^>]*>/, 'the form is closed until the person opens it');
    assert.ok(page.text.indexOf('data-next-source') < page.text.indexOf('data-composer'), 'the suggestion sits above the button');
    assert.equal(await interactions(), before, 'nothing is written by showing a suggestion');
    // Privacy: the model was told codes and numbers, never who this is.
    assert.ok(ai.calls.length >= 1);
    for (const sent of ai.calls) assert.doesNotMatch(sent, /Grace|Hopper|example\.com|555/);
    // The answer is kept: opening the page again does not ask again.
    const calls = ai.calls.length;
    await editor.get(`/admin/crm/${cid}`);
    assert.equal(ai.calls.length, calls, 'one AI call per contact per day, not per page view');
  });

  test('ROLES: a viewer gets no composer and never triggers an AI call; their saves are refused', async () => {
    const viewer = await signIn('viewer');
    const calls = ai.calls.length;
    await ctx.pool.query("UPDATE contacts SET contact_stage = 'contacted' WHERE contact_id = $1", [cid]);   // new facts: an editor would ask again
    const page = await viewer.get(`/admin/crm/${cid}`);
    assert.equal(page.status, 200);
    assert.ok(!page.text.includes(composerAction()), 'no composer form for a viewer');
    assert.equal(attr(page.text, 'data-next-source'), null, 'no suggestion shown to a viewer');
    assert.equal(ai.calls.length, calls, 'the AI is not asked for a viewer');
    const before = await interactions();
    const r = await viewer.submit(`/admin/crm/${cid}`, `/admin/crm/${cid}/interactions`, { interaction_type: 'call', interaction_date: '2026-12-01', interaction_summary: 'x' });
    assert.equal(r.status, 403);
    assert.equal(await interactions(), before);
  });

  test('AUDIT: saving records who saved it and whether the suggestion was kept, edited or replaced (codes only, never the text)', async () => {
    const editor = await signIn('editor');
    const today = new Date().toISOString().slice(0, 10);
    const save = async (fields) => {
      const page = await editor.get(`/admin/crm/${cid}`);
      return editor.post(`/admin/crm/${cid}/interactions`, { _csrf: editor.tokenFrom(page.text), interaction_date: today, ...fields });
    };
    const suggested = 'Thanked them for their interest and asked which pillar matters most.';
    let before = await interactions();
    assert.equal((await save({ interaction_type: 'email', interaction_summary: suggested })).status, 302);
    assert.equal(await interactions(), before + 1);
    let a = await lastAudit();
    assert.equal(a.actor_email, people.editor.email);
    assert.match(a.detail, /suggested next step \(engine ai\) accepted/);

    assert.equal((await save({ interaction_type: 'email', interaction_summary: 'Emailed; they asked for the water report.' })).status, 302);
    assert.match((await lastAudit()).detail, /suggested next step \(engine ai\) edited/);
    assert.equal((await save({ interaction_type: 'meeting', interaction_summary: suggested })).status, 302);
    assert.match((await lastAudit()).detail, /suggested next step \(engine ai\) replaced/);

    // A save without first opening the page (no suggestion shown in this session) says so.
    const fresh = await signIn('editor');
    const list = await fresh.get('/admin/crm');
    before = await interactions();
    assert.equal((await fresh.post(`/admin/crm/${cid}/interactions`, { _csrf: fresh.tokenFrom(list.text), interaction_type: 'note', interaction_date: today, interaction_summary: 'Internal note.' })).status, 302);
    assert.equal(await interactions(), before + 1);
    assert.match((await lastAudit()).detail, /no suggestion shown/);

    const all = (await ctx.pool.query("SELECT string_agg(detail, ' ') AS d FROM audit_log WHERE action = 'crm_interaction_added'")).rows[0].d;
    assert.doesNotMatch(all, /pillar matters|water report|Grace|example\.com/, 'no summary text or personal details in the audit log');
  });

  test('a bad form saves nothing and keeps what was typed; a down AI still gives a rules suggestion', async () => {
    const editor = await signIn('editor');
    const before = await interactions();
    const page = await editor.get(`/admin/crm/${cid}`);
    const r = await editor.post(`/admin/crm/${cid}/interactions`, { _csrf: editor.tokenFrom(page.text), interaction_type: 'fax', interaction_date: '2026-12-01', interaction_summary: 'My own words.' });
    assert.equal(r.status, 422);
    assert.equal(field(r.text, 'interaction_summary'), 'My own words.');
    assert.match(r.text, /<details[^>]*data-composer[^>]*open/, 'a form with errors comes back open');
    assert.equal(await interactions(), before);

    ai.mode = 'down';
    await ctx.pool.query("UPDATE contacts SET contact_stage = 'in_conversation' WHERE contact_id = $1", [cid]);
    const down = await editor.get(`/admin/crm/${cid}`);
    ai.mode = 'ok';
    assert.equal(down.status, 200);
    assert.equal(attr(down.text, 'data-next-source'), 'rules');
    assert.ok(down.text.includes(composerAction()));
  });

  test('LOG: past entries are read-only for every role, with no buttons or form fields', async () => {
    await ctx.pool.query(
      "INSERT INTO interactions (contact_id, interaction_type, interaction_date, interaction_summary, interaction_follow_up_date) VALUES ($1, 'call', current_date - 5, 'Call back about the gala.', current_date - 1)", [cid]);
    await crm.saveInquiry(ctx.pool, { inquiry_type: 'donor', name: 'Grace Hopper', email: 'grace@example.com', message: 'Happy to help with school fees.', pillars: ['education'],
      support_types: [], newsletter_opt_in: false, consent_to_contact: true, source_page: '/get-involved' });
    await ctx.pool.query("UPDATE inquiries SET inquiry_status = 'responded' WHERE contact_id = $1", [cid]);
    for (const who of ['admin', 'editor', 'viewer']) {
      const html = (await (await signIn(who)).get(`/admin/crm/${cid}`)).text;
      const log = logOf(html);
      assert.ok(Number(attr(html, 'data-log-entries')) >= 5, `${who}: the log lists the history`);
      assert.match(log, /data-log-kind="interaction"/); assert.match(log, /data-log-kind="inquiry"/);
      assert.doesNotMatch(log, /<(form|button|input|select|textarea)\b/i, `${who}: nothing to press or fill in on past entries`);
      assert.doesNotMatch(html, new RegExp(`/admin/crm/${cid}/interactions/\\d+/(done|delete)`), `${who}: no Mark Done or Remove on the page`);
      assert.equal(attr(html, 'data-inquiry-waiting'), null, `${who}: an answered inquiry is not waiting`);
    }
  });

  test('a website inquiry waiting for a reply sits above the log with its AI triage, and leaves it once answered', async () => {
    await ctx.pool.query("UPDATE inquiries SET inquiry_status = 'new' WHERE contact_id = $1", [cid]);
    const { inquiry_id: qid } = (await ctx.pool.query('SELECT inquiry_id FROM inquiries WHERE contact_id = $1', [cid])).rows[0];
    const editor = await signIn('editor');
    const html = (await editor.get(`/admin/crm/${cid}`)).text;
    assert.equal(Number(attr(html, 'data-inquiry-waiting')), qid);
    assert.ok(html.indexOf('data-inquiry-waiting') < html.indexOf('id="timeline"'), 'above the log');
    assert.ok(html.includes(`action="/admin/crm/${cid}/inquiries/${qid}/triage"`), 'the triage accept-or-override form is there');
    assert.doesNotMatch(logOf(html), /<form\b/i, 'the log copy of it stays read-only');
    // Accepting the triage suggestion still works and is logged (crm-triage.test.js covers the details).
    const r = await editor.submit(`/admin/crm/${cid}`, `/admin/crm/${cid}/inquiries/${qid}/triage`, { decision: 'accept', triage_draft: 'Hello', triage_assigned_to: '' });
    assert.equal(r.status, 302);
    assert.equal(await count("SELECT count(*)::int AS n FROM audit_log WHERE action = 'ai_triage_accepted'"), 1);
    // The suggestion for the next step knows an inquiry is waiting (a code, not its words).
    assert.ok(ai.calls.some((t) => /"open_inquiry":true/.test(t)));
    assert.ok(ai.calls.every((t) => !/school fees/i.test(t)), 'the inquiry text is not sent for the next step');
  });

  test('saving a new interaction closes open follow-ups only when the box is ticked', async () => {
    const editor = await signIn('editor');
    const today = new Date().toISOString().slice(0, 10);
    const open = () => count('SELECT count(*)::int AS n FROM interactions WHERE contact_id = $1 AND interaction_follow_up_date IS NOT NULL AND NOT interaction_follow_up_done', [cid]);
    assert.ok(await open() >= 1);
    let page = await editor.get(`/admin/crm/${cid}`);
    assert.match(page.text, /name="close_follow_ups" value="1" checked/, 'ticked by default when follow-ups are open');
    const keep = await open();
    await editor.post(`/admin/crm/${cid}/interactions`, { _csrf: editor.tokenFrom(page.text), interaction_type: 'note', interaction_date: today, interaction_summary: 'Unrelated note.' });
    assert.equal(await open(), keep, 'unticked: open follow-ups stay open');
    page = await editor.get(`/admin/crm/${cid}`);
    await editor.post(`/admin/crm/${cid}/interactions`, { _csrf: editor.tokenFrom(page.text), interaction_type: 'call', interaction_date: today, interaction_summary: 'Called back.', close_follow_ups: '1' });
    assert.equal(await open(), 0);
    assert.match((await lastAudit()).detail, /closed \d+ open follow-up/);
  });

  test('LIST: the Users and Organizations searches apply themselves too, with a Search button kept for no-JS', async () => {
    const admin = await signIn('admin');
    for (const base of ['/admin/users', '/admin/crm/organizations']) {
      const html = (await admin.get(`${base}?q=zzz-nobody`)).text;
      assert.match(html, new RegExp(`<form[^>]*action="${base}"[^>]*data-live-filter`), base);
      assert.match(html, /<button[^>]*type="submit"[^>]*data-filter-apply/, base);
      assert.equal(attr(html, 'data-rows'), '0', base);
      for (const part of ['results', 'clear']) assert.ok(html.includes(`data-live="${part}"`), `${base}: ${part}`);
    }
  });

  test('LIST: the filters keep a working Apply button for browsers without JavaScript', async () => {
    const admin = await signIn('admin');
    const html = (await admin.get('/admin/crm?q=Grace')).text;
    assert.match(html, /<form[^>]*action="\/admin\/crm"[^>]*data-live-filter/);
    assert.match(html, /<button[^>]*type="submit"[^>]*data-filter-apply/);
    assert.equal(attr(html, 'data-contacts'), '1');
    for (const part of ['results', 'clear', 'export']) assert.ok(html.includes(`data-live="${part}"`), `${part} can be swapped in place`);
  });
});
