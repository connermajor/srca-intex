// =====================================================================================================
// src/routes/crm.js: the lite CRM in the admin area ("CRM"). Mounted at /admin/crm by src/routes/admin.js, so every
// route here already has a signed-in user whose role was re-read from the database on this request.
//
//   GET  /admin/crm                              the list: search and filters (type, stage, owner, tag, pillar, due, overdue)
//   GET  /admin/crm/export.csv                   CSV of the filtered list            (admin only, audited)
//   GET  /admin/crm/new      POST /admin/crm     add a contact                       (editor, admin)
//   GET  /admin/crm/:id                          one contact: a "new contact interaction" box (pre-filled with a suggested next step that a
//                                                person edits and saves), website inquiries still waiting for a reply, then a read-only log
//   GET  /admin/crm/organizations/...            the organizations list and forms (the generic table screens, shown inside the CRM;
//                                                see src/routes/admin.js. The old /admin/partner_orgs links redirect there)
//   GET  /admin/crm/:id/edit POST /admin/crm/:id change a contact                    (editor, admin)
//   POST /admin/crm/:id/delete                   erase a contact and their history   (admin only)
//   POST /admin/crm/:id/interactions             log a call, email, meeting, Messenger chat or note (editor, admin)
//   POST /admin/crm/:id/interactions/:iid/done   mark a follow-up done               (editor, admin; used by the dashboard. On the contact
//                                                page, logging a new interaction closes open follow-ups instead)
//   POST /admin/crm/:id/interactions/:iid/delete remove one timeline entry           (admin only)
//   POST /admin/crm/:id/consent                  record consent given or withdrawn   (editor, admin)
//   POST /admin/crm/:id/inquiries/:qid           change an inquiry's status or who it is assigned to (editor, admin)
//   POST /admin/crm/:id/inquiries/:qid/triage    accept the AI triage suggestion, or save different choices (editor, admin; audited)
//   POST /admin/crm/:id/inquiries/:qid/triage/refresh   ask for a fresh suggestion, e.g. after the AI was down (editor, admin; audited)
//
// Who may do what comes from CRM_ACCESS in src/lib/tables.js. Every change and every export writes an audit entry.
// The CSRF check runs for every POST before this router (src/createApp.js).
// =====================================================================================================
const express = require('express');
const { CRM_ACCESS } = require('../lib/tables');
const { audit } = require('../lib/audit');
const { toCsv } = require('../lib/csv');
const { isOverdue, dueDate } = require('../lib/business-days');
const { GIVING_RANGES, SUPPORT_TYPES, splitAnswers } = require('../lib/inquiry');
const crm = require('../lib/crm');
const triageLib = require('../lib/crm-triage');
const { triageInquiry, suggestNextInteraction } = require('../lib/triage');
const nextStepLib = require('../lib/crm-next-step');
const { assignmentNotice } = require('../lib/email-templates');

const { labelOf } = crm;
const notFound = () => Object.assign(new Error('That contact could not be found.'), { status: 404 });
const forbidden = () => Object.assign(new Error('Your role does not allow that. Ask an admin if you need it.'), { status: 403 });
const UNIQUE_VIOLATION = '23505';
const today = () => new Date().toISOString().slice(0, 10);

/**
 * @param triage  the AI triage helper (src/lib/triage.js triageInquiry by default); createApp passes one bound to its env, tests pass a fake.
 * @param mailer  sends the "assigned to you" email (the brief: notify the assigned staff member); without one, nothing is sent. @param siteUrl  for the link in that email.
 * @param nextStep  the "suggested next interaction" helper (src/lib/triage.js suggestNextInteraction by default; tests pass a fake).
 */
function crmRoutes(pool, { triage = (input) => triageInquiry(input), nextStep = (facts) => suggestNextInteraction(facts), log = console, mailer = null, siteUrl = '' } = {}) {
  const router = express.Router();
  // One suggested next step per contact per day per server (see src/lib/crm-next-step.js), so reloading the page costs nothing.
  const nextStepCache = nextStepLib.createNextStepCache();

  /** Tell a staff member a contact was assigned to them. Never emails you about your own change, and a failed email never blocks the save (it is audited instead). */
  async function notifyNewOwner(req, contactId, ownerId, values) {
    if (!mailer || !ownerId || Number(ownerId) === Number(req.session.user.id)) return;
    try {
      const { rows: [owner] } = await pool.query('SELECT user_email FROM users WHERE user_id = $1', [ownerId]);
      if (!owner) return;
      await mailer.send({ to: owner.user_email, ...assignmentNotice({ contactName: crm.fullName(values), typeLabel: labelOf(crm.CONTACT_TYPES, values.contact_type), stageLabel: labelOf(crm.STAGES, values.contact_stage),
        assignedBy: req.session.user.name, adminUrl: siteUrl ? `${siteUrl}/admin/crm/${contactId}` : undefined, logoUrl: siteUrl ? `${siteUrl}/img/srca-logo.jpg` : undefined }) });
    } catch (err) {
      log.error(`Contact ${contactId}: the assignment email failed:`, err.message);
      await audit(pool, req, 'assignment_email_failed', `contact id ${contactId}`);
    }
  }

  // Work out this person's CRM permissions once per request, for the checks below AND for the templates (so a viewer never
  // even sees an Edit button). The server check is what protects the data; hiding buttons is only courtesy.
  router.use((req, res, next) => {
    const role = req.session.user.role;
    if (!CRM_ACCESS.read.includes(role)) return next(forbidden());
    req.crm = Object.fromEntries(['write', 'delete', 'export'].map((k) => [k, CRM_ACCESS[k].includes(role)]));
    res.locals.can = req.crm;
    res.locals.toDay = toDay;
    return next();
  });
  const need = (permission) => (req, res, next) => (req.crm[permission] ? next() : next(forbidden()));

  for (const name of ['id', 'iid', 'qid']) {
    router.param(name, (req, res, next, value) => (/^\d{1,9}$/.test(value) ? next() : next(notFound())));
  }

  // ---- lookups used by several forms ------------------------------------------------------------------------------------
  const staffList = async () => (await pool.query(
    "SELECT user_id, trim(user_first_name || ' ' || user_last_name) AS name FROM users ORDER BY user_first_name, user_last_name")).rows;
  // Two small helpers for the forms: the list of organizations for the "works at" picker, and a Set of the ids that really exist.
  // A posted id is checked against that Set, so a made-up id from the browser can never reach the database.
  const orgList = async () => (await pool.query('SELECT partner_org_id, partner_org_name FROM partner_orgs ORDER BY partner_org_name')).rows;
  const idSet = (rows, key) => new Set(rows.map((r) => r[key]));

  // One contact with their organization, owner's name and tags, or null if there is no such contact. Every single-contact page starts here.
  async function findContact(id) {
    const { rows: [row] } = await pool.query(
      `SELECT c.*, o.partner_org_name, nullif(trim(coalesce(u.user_first_name, '') || ' ' || coalesce(u.user_last_name, '')), '') AS owner_name,
              coalesce((SELECT string_agg(t.tag, ', ' ORDER BY t.tag) FROM contact_tags t WHERE t.contact_id = c.contact_id), '') AS tags
         FROM contacts c
         LEFT JOIN partner_orgs o ON o.partner_org_id = c.partner_org_id
         LEFT JOIN users u ON u.user_id = c.contact_owner_id
        WHERE c.contact_id = $1`, [id]);
    if (row) row.name = crm.fullName(row);
    return row || null;
  }

  /** The id of the OTHER contact that already uses this email, or null. Emails are stored lowercase (see validateContact). */
  async function emailOwner(email, exceptId = null) {
    const { rows: [row] } = await pool.query('SELECT contact_id FROM contacts WHERE contact_email = $1 AND contact_id IS DISTINCT FROM $2', [email, exceptId]);
    return row ? row.contact_id : null;
  }

  /** Replace a contact's tags with exactly this list (inside the caller's transaction). */
  async function saveTags(client, contactId, tags) {
    await client.query('DELETE FROM contact_tags WHERE contact_id = $1', [contactId]);
    for (const tag of tags) await client.query('INSERT INTO contact_tags (contact_id, tag) VALUES ($1, $2)', [contactId, tag]);
  }

  // Run work(client) as ONE database transaction: its changes are all saved together, or (on any error) none of them are.
  // Used where several tables must change at once, such as accepting an AI suggestion.
  async function inTransaction(work) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  // ---- READ: the list ---------------------------------------------------------------------------------------------------
  router.get('/', async (req, res) => {
    const filters = crm.readFilters(req.query);
    const [rows, staff, tags, triageStats] = await Promise.all([crm.listContacts(pool, filters), staffList(),
      pool.query('SELECT DISTINCT tag FROM contact_tags ORDER BY tag').then((r) => r.rows.map((x) => x.tag)),
      // How the AI suggestions are doing (counts only). A failure here must never hide the list.
      triageLib.triageStats(pool).catch((err) => { log.error(`[triage] stats failed: ${err.message}`); return null; })]);
    const active = Object.entries(filters).filter(([, v]) => v).length;
    // The export link carries the same filters, so "export what I am looking at" is one click.
    const exportQuery = new URLSearchParams(Object.entries(req.query).filter(([k, v]) => k in filters && typeof v === 'string' && v)).toString();
    res.render('admin/crm/list', { title: 'CRM', rows, filters, staff, tags, active, exportQuery, crm, triageStats, triageLib });
  });

  // ---- EXPORT (admin only, always audited) ------------------------------------------------------------------------------
  router.get('/export.csv', need('export'), async (req, res) => {
    const filters = crm.readFilters(req.query);
    const rows = (await crm.listContacts(pool, filters)).map((r) => ({
      ...r,
      type_label: labelOf(crm.CONTACT_TYPES, r.contact_type),
      stage_label: labelOf(crm.STAGES, r.contact_stage),
      consent_contact_label: r.consent_contact === null ? 'Not recorded' : r.consent_contact ? 'Yes' : 'Withdrawn',
      consent_newsletter_label: r.consent_newsletter === null ? 'Not recorded' : r.consent_newsletter ? 'Yes' : 'Withdrawn',
      overdue_label: r.overdue ? 'Yes' : 'No',
      last_interaction: r.last_interaction ? toDay(r.last_interaction) : '',
      next_follow_up: r.next_follow_up ? toDay(r.next_follow_up) : '',
      created: toDay(r.created_at),
    }));
    const columns = [
      { key: 'contact_id', label: 'ID' }, { key: 'contact_first_name', label: 'First Name' }, { key: 'contact_last_name', label: 'Last Name' },
      { key: 'contact_email', label: 'Email' }, { key: 'contact_phone', label: 'Phone' }, { key: 'partner_org_name', label: 'Organization' },
      { key: 'contact_job_title', label: 'Role or Title' }, { key: 'contact_country_or_state', label: 'Country or State' },
      { key: 'type_label', label: 'Type' }, { key: 'stage_label', label: 'Stage' }, { key: 'owner_name', label: 'Owner' }, { key: 'tags', label: 'Tags' },
      { key: 'consent_contact_label', label: 'Consent to Contact' }, { key: 'consent_newsletter_label', label: 'Newsletter Consent' },
      { key: 'last_interaction', label: 'Last Interaction' }, { key: 'next_follow_up', label: 'Next Follow-Up' },
      { key: 'overdue_label', label: 'Inquiry Overdue' }, { key: 'created', label: 'Added' },
    ];
    // toCsv() neutralizes cells that start with = + - @ (CSV injection; see src/lib/csv.js). Never hand-join CSV text.
    const csv = toCsv(columns, rows);
    const described = Object.entries(filters).filter(([, v]) => v).map(([k, v]) => `${k}=${v}`).join(' ');
    await audit(pool, req, 'crm_exported', `${rows.length} rows${described ? ` (filters: ${described})` : ''}`);
    res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="srca-crm-${today()}.csv"`, 'Cache-Control': 'no-store' });
    res.send(csv);
  });

  // ---- CREATE -----------------------------------------------------------------------------------------------------------
  router.get('/new', need('write'), async (req, res) => {
    const values = { contact_type: 'donor', contact_stage: 'new', contact_owner_id: String(req.session.user.id), consent_method: '' };
    res.render('admin/crm/form', { title: 'Add a Contact', mode: 'new', values, errors: {}, contact: null, staff: await staffList(), orgs: await orgList(), crm });
  });

  // Add a contact. need('write') means editors and admins only; viewers can look but not change.
  // Order: check the fields, refuse a duplicate email, then save and write an audit entry.
  router.post('/', need('write'), async (req, res) => {
    const [staff, orgs] = await Promise.all([staffList(), orgList()]);
    const { values, errors } = crm.validateContact(req.body, { isNew: true, orgIds: idSet(orgs, 'partner_org_id'), userIds: idSet(staff, 'user_id') });
    let duplicateId = null;
    if (!errors.contact_email && (duplicateId = await emailOwner(values.contact_email))) errors.contact_email = 'A contact with this email is already in the CRM.';
    const again = (status) => res.status(status).render('admin/crm/form', { title: 'Add a Contact', mode: 'new', values: req.body, errors, duplicateId, contact: null, staff, orgs, crm });
    if (Object.keys(errors).length) return again(422);

    let id;
    try {
      id = await inTransaction(async (client) => {
        const { rows: [row] } = await client.query(
          `INSERT INTO contacts (contact_first_name, contact_last_name, contact_email, contact_phone, contact_job_title, contact_country_or_state,
                                 partner_org_id, contact_type, contact_stage, contact_owner_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING contact_id`,
          [values.contact_first_name, values.contact_last_name || null, values.contact_email, values.contact_phone || null, values.contact_job_title || null,
            values.contact_country_or_state || null, values.partner_org_id, values.contact_type, values.contact_stage, values.contact_owner_id]);
        await saveTags(client, row.contact_id, values.tags);
        await client.query(
          "INSERT INTO contact_consents (contact_id, consent_type, consent_given, consent_method, consent_note, consent_recorded_by) VALUES ($1, 'contact', $2, $3, 'Recorded when the contact was added', $4)",
          [row.contact_id, values.consent_given, values.consent_method, req.session.user.id]);
        return row.contact_id;
      });
    } catch (err) {
      // Two people adding the same email at the same moment: the UNIQUE rule catches the second one.
      if (err.code !== UNIQUE_VIOLATION) throw err;
      errors.contact_email = 'A contact with this email is already in the CRM.';
      duplicateId = await emailOwner(values.contact_email);
      return again(422);
    }
    await audit(pool, req, 'crm_contact_created', `contact id ${id}: ${values.contact_first_name} ${values.contact_last_name}`.trim());
    await notifyNewOwner(req, id, values.contact_owner_id, values);
    req.flash('success', `Added ${values.contact_first_name} ${values.contact_last_name}`.trim() + '.');
    return res.redirect(`/admin/crm/${id}`);
  });

  // ---- READ: one contact ------------------------------------------------------------------------------------------------
  /** A contact's inquiries, newest first, with their pillars, kinds of help and stored AI triage suggestion and decision (triage_* columns). */
  const loadInquiries = (contactId) => pool.query(
    `SELECT q.*, nullif(trim(coalesce(u.user_first_name, '') || ' ' || coalesce(u.user_last_name, '')), '') AS assigned_name,
            coalesce((SELECT array_agg(p.pillar_code ORDER BY p.pillar_code) FROM inquiry_pillars p WHERE p.inquiry_id = q.inquiry_id), '{}') AS pillars,
            coalesce((SELECT array_agg(s.support_type ORDER BY s.support_type) FROM inquiry_support_types s WHERE s.inquiry_id = q.inquiry_id), '{}') AS supports,
            ${triageLib.SELECT_SQL}
       FROM inquiries q LEFT JOIN users u ON u.user_id = q.inquiry_assigned_to
       ${triageLib.JOIN_SQL}
      WHERE q.contact_id = $1 ORDER BY q.inquiry_submitted_at DESC`, [contactId]);

  // Draw one contact's page: details, timeline, inquiries (each with its AI suggestion), consent history and gifts.
  // The database questions run together because none of them needs another's answer.
  async function renderDetail(req, res, extra = {}, status = 200) {
    const contact = await findContact(req.params.id);
    if (!contact) throw notFound();
    const id = contact.contact_id;
    let [{ rows: interactions }, { rows: inquiries }, { rows: consents }, staff, { rows: [gifts] }] = await Promise.all([
      pool.query(
        `SELECT i.*, nullif(trim(coalesce(u.user_first_name, '') || ' ' || coalesce(u.user_last_name, '')), '') AS staff_name
           FROM interactions i LEFT JOIN users u ON u.user_id = i.interaction_staff_id
          WHERE i.contact_id = $1 ORDER BY i.interaction_date DESC, i.interaction_id DESC`, [id]),
      loadInquiries(id),
      pool.query(
        `SELECT k.*, nullif(trim(coalesce(u.user_first_name, '') || ' ' || coalesce(u.user_last_name, '')), '') AS recorded_by_name
           FROM contact_consents k LEFT JOIN users u ON u.user_id = k.consent_recorded_by
          WHERE k.contact_id = $1 ORDER BY k.consent_recorded_at DESC, k.consent_id DESC`, [id]),
      staffList(),
      pool.query('SELECT count(*)::int AS n, coalesce(sum(donation_amount_usd), 0)::numeric AS total, max(donation_date) AS latest FROM donations WHERE partner_org_id = $1',
        [contact.partner_org_id]),
    ]);
    // AI triage: an inquiry nobody has asked about yet gets its suggestion now, once, and it is stored (so the AI is called once per
    // inquiry, not on every visit). This only STORES a suggestion; nothing about the inquiry changes until a person decides.
    let triageFailed = [];
    if (inquiries.some((q) => !q.triage_source)) {
      triageFailed = await triageLib.ensureSuggestions(pool, triage, inquiries, contact, log);
      ({ rows: inquiries } = await loadInquiries(id));
    }
    const now = new Date();
    for (const q of inquiries) {
      q.triage = triageLib.fromRow(q);
      q.triageFailed = triageFailed.includes(q.inquiry_id);
      q.overdue = q.inquiry_status === 'new' && isOverdue(q.inquiry_submitted_at, now);
      q.due = dueDate(q.inquiry_submitted_at);
      // The Get Involved form stores type-specific answers after the visitor's words (composeMessage); show them as a labelled list.
      const { message, answers } = splitAnswers(q.inquiry_message);
      q.own_message = message; q.answers = answers;
    }
    // The inquiry whose triage decision was just saved (shown once, next to that panel; see the triage POST below).
    const triageSaved = req.session.triageSaved ?? null;
    delete req.session.triageSaved;
    // Website inquiries still waiting for a reply are the only things on this page that need an action, so they sit apart, above the log.
    for (const q of inquiries) q.waiting = ['new', 'in_progress'].includes(q.inquiry_status);
    const waiting = inquiries.filter((q) => q.waiting);
    // The log: everything that has happened, newest first, read-only (website inquiries and staff-logged interactions side by side).
    const timeline = [
      ...interactions.map((i) => ({ kind: 'interaction', when: new Date(i.interaction_date), item: i })),
      ...inquiries.map((q) => ({ kind: 'inquiry', when: new Date(q.inquiry_submitted_at), item: q })),
    ].sort((a, b) => b.when - a.when);
    // Current consent per type = the newest record of that type (records are append-only).
    const currentConsent = Object.fromEntries(crm.CONSENT_TYPES.map(([code]) => [code, consents.find((k) => k.consent_type === code) || null]));
    const openFollowUps = interactions.filter((i) => i.interaction_follow_up_date && !i.interaction_follow_up_done).length;

    // The suggested next interaction: only for people who can save one (a viewer has no composer, so the helper is not asked).
    // It is a starting point in the form and nothing more; the session remembers what was shown, so the save can log whether it was used.
    let suggestion = null;
    if (req.crm.write) {
      const facts = nextStepLib.nextStepFacts({ contact, interactions, inquiries, consent: currentConsent.contact });
      suggestion = await nextStepCache.get(id, facts, () => nextStepLib.suggestNext(nextStep, facts, log))
        .catch((err) => { log.error(`[next-step] failed: ${err.message}`); return null; });
      req.session.nextStepShown = suggestion ? { contactId: id, type: suggestion.type, summary: suggestion.summary, source: suggestion.source } : null;
    }
    const startValues = {
      interaction_type: suggestion ? suggestion.type : 'call', interaction_date: today(), interaction_staff_id: String(req.session.user.id),
      interaction_summary: suggestion ? suggestion.summary : '', interaction_follow_up_date: nextStepLib.followUpDate(suggestion, today()), close_follow_ups: '1',
    };
    res.status(status).render('admin/crm/show', {
      title: contact.name, contact, timeline, waiting, consents, currentConsent, staff, gifts: contact.partner_org_id ? gifts : null, crm,
      GIVING_RANGES, SUPPORT_TYPES, today: today(), suggestion, openFollowUps,
      interactionValues: startValues,
      interactionErrors: {}, consentValues: { consent_type: 'contact', consent_method: '' }, consentErrors: {},
      triageLib, triageForm: null, triageSaved,
      ...extra,
    });
  }
  router.get('/:id', (req, res) => renderDetail(req, res));

  // ---- UPDATE -----------------------------------------------------------------------------------------------------------
  router.get('/:id/edit', need('write'), async (req, res) => {
    const contact = await findContact(req.params.id);
    if (!contact) throw notFound();
    const values = { ...contact, partner_org_id: contact.partner_org_id ? String(contact.partner_org_id) : '', contact_owner_id: contact.contact_owner_id ? String(contact.contact_owner_id) : '' };
    res.render('admin/crm/form', { title: `Edit ${contact.name}`, mode: 'edit', values, errors: {}, contact, staff: await staffList(), orgs: await orgList(), crm });
  });

  // Save changes to a contact's details. Same checks as adding one, except the contact's own email is not counted as a duplicate.
  router.post('/:id', need('write'), async (req, res) => {
    const contact = await findContact(req.params.id);
    if (!contact) throw notFound();
    const [staff, orgs] = await Promise.all([staffList(), orgList()]);
    const { values, errors } = crm.validateContact(req.body, { orgIds: idSet(orgs, 'partner_org_id'), userIds: idSet(staff, 'user_id') });
    let duplicateId = null;
    if (!errors.contact_email && (duplicateId = await emailOwner(values.contact_email, contact.contact_id))) errors.contact_email = 'Another contact already uses this email.';
    const again = () => res.status(422).render('admin/crm/form', { title: `Edit ${contact.name}`, mode: 'edit', values: req.body, errors, duplicateId, contact, staff, orgs, crm });
    if (Object.keys(errors).length) return again();
    try {
      await inTransaction(async (client) => {
        await client.query(
          `UPDATE contacts SET contact_first_name = $1, contact_last_name = $2, contact_email = $3, contact_phone = $4, contact_job_title = $5,
                  contact_country_or_state = $6, partner_org_id = $7, contact_type = $8, contact_stage = $9, contact_owner_id = $10, contact_updated_at = now()
            WHERE contact_id = $11`,
          [values.contact_first_name, values.contact_last_name || null, values.contact_email, values.contact_phone || null, values.contact_job_title || null,
            values.contact_country_or_state || null, values.partner_org_id, values.contact_type, values.contact_stage, values.contact_owner_id, contact.contact_id]);
        await saveTags(client, contact.contact_id, values.tags);
      });
    } catch (err) {
      if (err.code !== UNIQUE_VIOLATION) throw err;
      errors.contact_email = 'Another contact already uses this email.';
      return again();
    }
    // Record what changed (field names only for personal details; stage and owner moves are worth seeing in full).
    const changed = ['contact_first_name', 'contact_last_name', 'contact_email', 'contact_phone', 'contact_job_title', 'contact_country_or_state',
      'partner_org_id', 'contact_type', 'contact_owner_id'].filter((k) => String(contact[k] ?? '') !== String(values[k] ?? ''));
    if (contact.tags !== values.tags.join(', ')) changed.push('tags');
    const stageNote = contact.contact_stage !== values.contact_stage ? `, stage ${contact.contact_stage} to ${values.contact_stage}` : '';
    await audit(pool, req, 'crm_contact_updated', `contact id ${contact.contact_id}${stageNote}${changed.length ? `, changed ${changed.join(' ')}` : ''}`);
    if (changed.includes('contact_owner_id')) await notifyNewOwner(req, contact.contact_id, values.contact_owner_id, values);
    req.flash('success', 'Saved.');
    return res.redirect(`/admin/crm/${contact.contact_id}`);
  });

  // ---- DELETE (admin only) ----------------------------------------------------------------------------------------------
  // Erases the person completely: their inquiries (which point at the contact with no cascade in 002) go first, then the
  // contact; tags, interactions and consent records cascade. Used for a privacy "please delete my information" request.
  router.post('/:id/delete', need('delete'), async (req, res) => {
    const contact = await findContact(req.params.id);
    if (!contact) throw notFound();
    const inquiries = await inTransaction(async (client) => {
      const { rowCount } = await client.query('DELETE FROM inquiries WHERE contact_id = $1', [contact.contact_id]);
      await client.query('DELETE FROM contacts WHERE contact_id = $1', [contact.contact_id]);
      return rowCount;
    });
    // The audit keeps the id and name so the erase itself is provable, but no email or phone.
    await audit(pool, req, 'crm_contact_deleted', `contact id ${contact.contact_id}: ${contact.name} (and ${inquiries} inquir${inquiries === 1 ? 'y' : 'ies'})`);
    req.flash('success', `Deleted ${contact.name} and their history.`);
    return res.redirect('/admin/crm');
  });

  // ---- interactions -----------------------------------------------------------------------------------------------------
  router.post('/:id/interactions', need('write'), async (req, res) => {
    const contact = await findContact(req.params.id);
    if (!contact) throw notFound();
    const staff = await staffList();
    const { values, errors } = crm.validateInteraction(req.body, { userIds: idSet(staff, 'user_id'), today: today() });
    // What the person did with the suggested next step (shown on the page they saved from): accepted, edited, replaced or none.
    // Read before a 422 re-render, which shows (and remembers) the suggestion again.
    const shown = req.session.nextStepShown && req.session.nextStepShown.contactId === contact.contact_id ? req.session.nextStepShown : null;
    if (Object.keys(errors).length) return renderDetail(req, res, { interactionValues: req.body, interactionErrors: errors }, 422);
    delete req.session.nextStepShown;
    const use = nextStepLib.suggestionUse(shown, values);
    // Logging a new interaction answers any follow-up that was still open (the box is ticked by default and can be unticked).
    const closeFollowUps = req.body.close_follow_ups === '1';
    const { row, closed } = await inTransaction(async (client) => {
      const { rows: [r] } = await client.query(
        `INSERT INTO interactions (contact_id, interaction_type, interaction_date, interaction_staff_id, interaction_summary, interaction_follow_up_date)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING interaction_id`,
        [contact.contact_id, values.interaction_type, values.interaction_date, values.interaction_staff_id, values.interaction_summary, values.interaction_follow_up_date]);
      const { rowCount } = closeFollowUps ? await client.query(
        `UPDATE interactions SET interaction_follow_up_done = TRUE
          WHERE contact_id = $1 AND interaction_id <> $2 AND interaction_follow_up_date IS NOT NULL AND NOT interaction_follow_up_done`,
        [contact.contact_id, r.interaction_id]) : { rowCount: 0 };
      return { row: r, closed: rowCount };
    });
    // Logging a conversation with a brand-new contact moves them to "Contacted" (one less click); later stages are never moved back.
    if (contact.contact_stage === 'new' && values.interaction_type !== 'note') {
      await pool.query("UPDATE contacts SET contact_stage = 'contacted', contact_updated_at = now() WHERE contact_id = $1 AND contact_stage = 'new'", [contact.contact_id]);
    } else {
      await pool.query('UPDATE contacts SET contact_updated_at = now() WHERE contact_id = $1', [contact.contact_id]);
    }
    // Codes only in the audit line (never the summary): which engine suggested, and whether the person used it as written.
    const usedNote = use === 'none' ? ', no suggestion shown' : `, suggested next step (engine ${shown.source}) ${use}`;
    await audit(pool, req, 'crm_interaction_added',
      `contact id ${contact.contact_id}, ${values.interaction_type} ${values.interaction_date} (interaction ${row.interaction_id})${usedNote}${closed ? `, closed ${closed} open follow-up${closed === 1 ? '' : 's'}` : ''}`);
    req.flash('success', `Logged the ${labelOf(crm.INTERACTION_TYPES, values.interaction_type).toLowerCase()}.`);
    return res.redirect(`/admin/crm/${contact.contact_id}#timeline`);
  });

  // Mark a follow-up done. Both ids are in the WHERE clause, so a timeline entry that belongs to a different contact cannot be touched.
  router.post('/:id/interactions/:iid/done', need('write'), async (req, res) => {
    const { rowCount } = await pool.query(
      'UPDATE interactions SET interaction_follow_up_done = TRUE WHERE interaction_id = $1 AND contact_id = $2 AND interaction_follow_up_date IS NOT NULL',
      [req.params.iid, req.params.id]);
    if (!rowCount) throw notFound();
    await audit(pool, req, 'crm_follow_up_done', `contact id ${req.params.id}, interaction ${req.params.iid}`);
    req.flash('success', 'Follow-up marked done.');
    // Only ever redirect to our own two pages (never to a URL taken from the request).
    return res.redirect(req.body.back === 'dashboard' ? '/admin' : `/admin/crm/${req.params.id}#timeline`);
  });

  // Remove a timeline entry. 'delete' is a stricter permission than 'write' (see CRM_ACCESS in src/lib/tables.js).
  router.post('/:id/interactions/:iid/delete', need('delete'), async (req, res) => {
    const { rowCount } = await pool.query('DELETE FROM interactions WHERE interaction_id = $1 AND contact_id = $2', [req.params.iid, req.params.id]);
    if (!rowCount) throw notFound();
    await audit(pool, req, 'crm_interaction_deleted', `contact id ${req.params.id}, interaction ${req.params.iid}`);
    req.flash('success', 'Removed the timeline entry.');
    return res.redirect(`/admin/crm/${req.params.id}#timeline`);
  });

  // ---- consent ----------------------------------------------------------------------------------------------------------
  router.post('/:id/consent', need('write'), async (req, res) => {
    const contact = await findContact(req.params.id);
    if (!contact) throw notFound();
    const { values, errors } = crm.validateConsent(req.body);
    if (Object.keys(errors).length) return renderDetail(req, res, { consentValues: req.body, consentErrors: errors }, 422);
    await pool.query(
      `INSERT INTO contact_consents (contact_id, consent_type, consent_given, consent_method, consent_note, consent_recorded_by)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [contact.contact_id, values.consent_type, values.consent_given, values.consent_method, values.consent_note || null, req.session.user.id]);
    // The newsletter list follows the newsletter consent, so the two never disagree.
    if (values.consent_type === 'newsletter') {
      if (values.consent_given) {
        await pool.query('INSERT INTO subscribers (subscriber_email) VALUES ($1) ON CONFLICT (subscriber_email) DO UPDATE SET subscriber_unsubscribed_at = NULL', [contact.contact_email]);
      } else {
        await pool.query('UPDATE subscribers SET subscriber_unsubscribed_at = now() WHERE subscriber_email = $1 AND subscriber_unsubscribed_at IS NULL', [contact.contact_email]);
      }
    }
    await audit(pool, req, 'crm_consent_recorded', `contact id ${contact.contact_id}, ${values.consent_type} ${values.consent_given ? 'given' : 'withdrawn'} via ${values.consent_method}`);
    req.flash('success', 'Consent recorded.');
    return res.redirect(`/admin/crm/${contact.contact_id}#consent`);
  });

  // ---- inquiries: status and assignment ---------------------------------------------------------------------------------
  router.post('/:id/inquiries/:qid', need('write'), async (req, res) => {
    const { rows: [inquiry] } = await pool.query('SELECT inquiry_id, inquiry_status, inquiry_assigned_to FROM inquiries WHERE inquiry_id = $1 AND contact_id = $2',
      [req.params.qid, req.params.id]);
    if (!inquiry) throw notFound();
    const status = typeof req.body.inquiry_status === 'string' ? req.body.inquiry_status : '';
    const assigned = typeof req.body.inquiry_assigned_to === 'string' && /^\d{1,9}$/.test(req.body.inquiry_assigned_to) ? Number(req.body.inquiry_assigned_to) : null;
    const staff = await staffList();
    if (!crm.INQUIRY_STATUSES.some(([c]) => c === status) || (assigned !== null && !staff.some((s) => s.user_id === assigned))) {
      req.flash('error', 'Choose a status and a staff member from the lists.');
      return res.redirect(`/admin/crm/${req.params.id}#inquiry-${inquiry.inquiry_id}`);
    }
    // The first time an inquiry is marked Responded, stamp when; that is what stops the overdue flag.
    // $1 is cast to varchar in both places: used once as the VARCHAR column and once against a text literal, PostgreSQL cannot pick one
    // type for it ("inconsistent types deduced for parameter $1") and every Save failed with a 500.
    await pool.query(
      `UPDATE inquiries SET inquiry_status = $1::varchar, inquiry_assigned_to = $2,
              inquiry_responded_at = CASE WHEN $1::varchar = 'responded' AND inquiry_responded_at IS NULL THEN now() ELSE inquiry_responded_at END
        WHERE inquiry_id = $3`, [status, assigned, inquiry.inquiry_id]);
    await audit(pool, req, 'crm_inquiry_updated', `inquiry ${inquiry.inquiry_id} (contact id ${req.params.id}), status ${inquiry.inquiry_status} to ${status}, assigned ${inquiry.inquiry_assigned_to ?? 'nobody'} to ${assigned ?? 'nobody'}`);
    req.flash('success', 'Inquiry updated.');
    return res.redirect(`/admin/crm/${req.params.id}#inquiry-${inquiry.inquiry_id}`);
  });

  // ---- AI triage: a person accepts or overrides the suggestion -----------------------------------------------------------
  // "Accept Suggestion" (decision=accept) takes exactly what was suggested; "Save My Choices" takes the four dropdowns. Either way the
  // values are checked against the fixed lists, then applied to the inquiry (its type, an added pillar, the reviewed-by stamp and the
  // edited draft), the decision is stored next to the suggestion, and the audit log gets suggested vs chosen (codes only, no personal details).
  // The draft reply is SAVED, never sent: replying is still a person's job, from their own email.
  async function findTriage(req) {
    const { rows: [q] } = await pool.query(
      `SELECT q.inquiry_id, q.inquiry_ai_draft_reply, q.inquiry_assigned_to, ${triageLib.SELECT_SQL} FROM inquiries q ${triageLib.JOIN_SQL}
        WHERE q.inquiry_id = $1 AND q.contact_id = $2`, [req.params.qid, req.params.id]);
    if (!q) throw notFound();
    return q;
  }

  // A staff member decides on the AI's suggestion for one inquiry: accept it, or change it. A person always decides; nothing the AI suggests takes effect until this runs.
  // The decision is saved with who made it, and whether they accepted or overrode the suggestion is written to the audit log.
  router.post('/:id/inquiries/:qid/triage', need('write'), async (req, res) => {
    const q = await findTriage(req);
    const stored = triageLib.fromRow(q);
    const back = `/admin/crm/${req.params.id}#inquiry-${q.inquiry_id}`;
    if (!stored) {
      req.flash('error', 'There is no suggestion for this inquiry yet. Open the page again to get one.');
      return res.redirect(back);
    }
    const s = stored.suggested;
    const accept = req.body.decision === 'accept';
    // Accept takes the four suggested values; the draft and who answers it are always the person's own (they are not suggested).
    const body = accept
      ? { triage_type: s.type, triage_pillar: s.pillar || '', triage_owner: s.owner, triage_priority: s.priority,
        triage_draft: req.body.triage_draft, triage_assigned_to: req.body.triage_assigned_to }
      : req.body;
    const staffIds = idSet(await staffList(), 'user_id');
    const { values, errors } = triageLib.validateChoice(body, { staffIds });
    if (Object.keys(errors).length) {
      return renderDetail(req, res, { triageForm: { qid: q.inquiry_id, values: req.body, errors } }, 422);
    }
    const decision = triageLib.changedFields(s, values).length ? 'overridden' : 'accepted';
    const draftEdited = values.draft !== undefined && values.draft !== String(q.inquiry_ai_draft_reply || '').trim();
    const assigned = values.assignedTo !== undefined && values.assignedTo !== (q.inquiry_assigned_to ?? null)
      ? { from: q.inquiry_assigned_to ?? null, to: values.assignedTo } : null;
    await inTransaction(async (client) => {
      await client.query(
        `UPDATE inquiry_triage SET chosen_type = $2, chosen_pillar = $3, chosen_owner = $4, chosen_priority = $5, decision = $6, decided_by = $7, decided_at = now()
          WHERE inquiry_id = $1`, [q.inquiry_id, values.type, values.pillar, values.owner, values.priority, decision, req.session.user.id]);
      // The person's choice becomes the inquiry's type. A chosen pillar is ADDED to the ones the visitor ticked, never replacing them.
      await client.query(
        `UPDATE inquiries SET inquiry_type = $2, inquiry_ai_reviewed_by = $3, inquiry_ai_draft_reply = CASE WHEN $4::boolean THEN $5 ELSE inquiry_ai_draft_reply END,
                inquiry_assigned_to = CASE WHEN $6::boolean THEN $7::integer ELSE inquiry_assigned_to END
          WHERE inquiry_id = $1`,
        [q.inquiry_id, values.type, req.session.user.id, values.draft !== undefined, values.draft || null, assigned !== null, assigned ? assigned.to : null]);
      if (values.pillar) {
        await client.query('INSERT INTO inquiry_pillars (inquiry_id, pillar_code) VALUES ($1, $2) ON CONFLICT DO NOTHING', [q.inquiry_id, values.pillar]);
      }
    });
    await audit(pool, req, `ai_triage_${decision}`,
      triageLib.auditDetail({ inquiryId: q.inquiry_id, contactId: req.params.id, suggested: s, chosen: values, decision, draftEdited, assigned }));
    req.flash('success', decision === 'accepted' ? 'Suggestion accepted and saved.' : 'Your choices are saved. The change from the suggestion is logged.');
    // The page lands on this inquiry's panel, far below the flash at the top, so the panel says "Saved" itself (once: renderDetail clears it).
    req.session.triageSaved = q.inquiry_id;
    return res.redirect(`/admin/crm/${req.params.id}#tri-${q.inquiry_id}-saved`);
  });

  // Suggest Again: a fresh suggestion, e.g. after the AI was down. An AI suggestion less than REFRESH_COOLDOWN_SECONDS old is not asked
  // again (it costs money and rarely gives a better answer). If the new suggestion differs, the old decision is cleared
  // (storeSuggestion) so the panel never shows "Accepted" next to values nobody accepted.
  router.post('/:id/inquiries/:qid/triage/refresh', need('write'), async (req, res) => {
    const before = triageLib.fromRow(await findTriage(req));
    const back = `/admin/crm/${req.params.id}#inquiry-${req.params.qid}`;
    if (before && before.cooling) {
      req.flash('error', `The AI answered less than ${triageLib.REFRESH_COOLDOWN_SECONDS} seconds ago. Please wait a moment before asking again.`);
      return res.redirect(back);
    }
    const contact = await findContact(req.params.id);
    const { rows: [inquiry] } = await pool.query('SELECT * FROM inquiries WHERE inquiry_id = $1', [req.params.qid]);
    const s = await triageLib.suggest(triage, triageLib.triageInput(inquiry, contact), log);
    const { decision } = await triageLib.storeSuggestion(pool, inquiry.inquiry_id, s, { replace: true });
    const cleared = Boolean(before && before.decision && !decision);
    await audit(pool, req, 'ai_triage_refreshed',
      `inquiry ${inquiry.inquiry_id} (contact id ${contact.contact_id}), engine ${s.source}${before && before.decision ? (cleared ? ', earlier decision cleared' : ', earlier decision kept') : ''}`);
    const from = s.source === 'ai' ? 'New suggestion from the AI model.' : 'New suggestion from the keyword rules (the AI is off or did not answer).';
    req.flash('success', cleared ? `${from} It differs from the one decided earlier, so please review it again.` : from);
    return res.redirect(back);
  });

  return router;
}

/** "2026-12-02" for a DATE or TIMESTAMPTZ value from pg (DATE values arrive as a local-midnight Date). */
function toDay(value) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

module.exports = { crmRoutes, toDay };
