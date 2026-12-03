// =====================================================================================================
// src/lib/crm.js: the lite CRM's rules and database work, kept out of the route so they can be tested and reused.
//
//   lists          [code, label] pairs for every CRM choice (one place, so forms, filters and the CSV export agree)
//   validate*()    server-side checks for the staff forms; they return { values, errors } like src/lib/inquiry.js
//   listContacts() the searchable, filterable list (also what the CSV export writes)
//   saveInquiry()  the ONE entry point the public inquiry form calls: matches a repeat sender by email, records consent,
//                  and never creates a duplicate contact. The form is the Get Involved page (src/routes/contact.js).
//
// SQL safety: every value goes in as $1, $2 ...; column names and ORDER BY are fixed strings in this file, never from a request.
// =====================================================================================================
const { LOCATIONS, INQUIRY_TYPES, PILLARS, CONTACT_TYPE_FROM_INVOLVEMENT, composeMessage, codes, labelOf } = require('./inquiry');
const { isOverdue } = require('./business-days');

const CONTACT_TYPES = [['donor', 'Donor'], ['partner', 'Partner'], ['volunteer', 'Volunteer'], ['other', 'Other']];
// The relationship stages from the CRM card (docs/trello-backlog.md): New, Contacted, In conversation, Partner/Donor, Closed.
const STAGES = [['new', 'New'], ['contacted', 'Contacted'], ['in_conversation', 'In Conversation'], ['partner_donor', 'Partner or Donor'], ['closed', 'Closed']];
const INTERACTION_TYPES = [['call', 'Call'], ['email', 'Email'], ['meeting', 'Meeting'], ['messenger', 'Messenger'], ['note', 'Note']];
const CONSENT_TYPES = [['contact', 'May Contact Them'], ['newsletter', 'Newsletter']];
const CONSENT_METHODS = [['web_form', 'Website Form'], ['email', 'Email'], ['phone', 'Phone Call'], ['in_person', 'In Person'], ['messenger', 'Messenger'], ['other', 'Other']];
const INQUIRY_STATUSES = [['new', 'New'], ['in_progress', 'In Progress'], ['responded', 'Responded'], ['closed', 'Closed']];

// The relationship type for a contact made by the web form. The Get Involved form asks directly (CONTACT_TYPE_FROM_INVOLVEMENT in inquiry.js);
// this older map from the inquiry type is the fallback for values without that answer. Staff change the type freely afterwards.
const TYPE_FROM_INQUIRY = { donor: 'donor', funder: 'donor', university: 'partner', business: 'partner', volunteer_mentor: 'volunteer', other: 'other' };

const EMAIL_PATTERN = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;   // same shape check as the public form
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MAX_TAGS = 10;

// ---- small helpers ------------------------------------------------------------------------------------------------------
const oneLine = (v) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim() : '');
const multiLine = (v) => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim() : '');
const idOrNull = (v) => (typeof v === 'string' && /^\d{1,9}$/.test(v) ? Number(v) : null);
/** A real calendar date "YYYY-MM-DD" (rejects 2026-02-31), returned as the same text, or null. */
function validDate(v) {
  if (typeof v !== 'string' || !DATE_PATTERN.test(v)) return null;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v ? v : null;
}
/** "Board referral, gizo-pilot,, GIZO pilot" -> ['board-referral', 'gizo-pilot']: lowercase, hyphens for spaces, no duplicates. */
function parseTags(text) {
  const tags = oneLine(text).split(',').map((t) => t.trim().toLowerCase().replace(/\s+/g, '-')).filter(Boolean);
  return [...new Set(tags)];
}
const fullName = (row) => [row.contact_first_name, row.contact_last_name].filter(Boolean).join(' ');

// ---- validation ---------------------------------------------------------------------------------------------------------
/**
 * The staff "Add / Edit Contact" form.
 * @param body          req.body
 * @param {{isNew?: boolean, orgIds?: Set<number>, userIds?: Set<number>}} known  which organizations and staff exist, so a forged id is refused politely
 */
function validateContact(body = {}, { isNew = false, orgIds = new Set(), userIds = new Set() } = {}) {
  const errors = {};
  const values = {};
  values.contact_first_name = oneLine(body.contact_first_name);
  if (!values.contact_first_name) errors.contact_first_name = 'Enter a first name (or the one name they use).';
  else if (values.contact_first_name.length > 60) errors.contact_first_name = 'First name can be at most 60 characters.';

  values.contact_last_name = oneLine(body.contact_last_name);               // optional: some people use one name
  if (values.contact_last_name.length > 60) errors.contact_last_name = 'Last name can be at most 60 characters.';

  values.contact_email = oneLine(body.contact_email).toLowerCase();         // stored lowercase: the duplicate check relies on it
  if (!EMAIL_PATTERN.test(values.contact_email) || values.contact_email.length > 254) errors.contact_email = 'Enter a valid email address.';

  values.contact_phone = oneLine(body.contact_phone);
  if (values.contact_phone && (!/^[0-9+()\-.\s]{6,30}$/.test(values.contact_phone) || values.contact_phone.replace(/\D/g, '').length < 6)) {
    errors.contact_phone = 'Enter a valid phone number, or leave it blank.';
  }

  values.contact_job_title = oneLine(body.contact_job_title);
  if (values.contact_job_title.length > 160) errors.contact_job_title = 'Role or title can be at most 160 characters.';

  values.contact_country_or_state = oneLine(body.contact_country_or_state);
  if (values.contact_country_or_state && !LOCATIONS.includes(values.contact_country_or_state)) errors.contact_country_or_state = 'Choose a country or state from the list.';

  values.partner_org_id = idOrNull(body.partner_org_id);
  if (body.partner_org_id && (values.partner_org_id === null || !orgIds.has(values.partner_org_id))) errors.partner_org_id = 'Choose an organization from the list, or none.';

  values.contact_type = oneLine(body.contact_type);
  if (!codes(CONTACT_TYPES).includes(values.contact_type)) errors.contact_type = 'Choose a relationship type.';

  values.contact_stage = oneLine(body.contact_stage);
  if (!codes(STAGES).includes(values.contact_stage)) errors.contact_stage = 'Choose a stage.';

  values.contact_owner_id = idOrNull(body.contact_owner_id);
  if (body.contact_owner_id && (values.contact_owner_id === null || !userIds.has(values.contact_owner_id))) errors.contact_owner_id = 'Choose a staff member from the list, or nobody.';

  values.tags = parseTags(body.tags);
  if (values.tags.length > MAX_TAGS) errors.tags = `Use at most ${MAX_TAGS} tags.`;
  else if (values.tags.some((t) => t.length > 40 || !/^[a-z0-9][a-z0-9\-]*$/.test(t))) errors.tags = 'Tags use letters, numbers and hyphens, up to 40 characters each, separated by commas.';

  // "Consent on every form": a new contact must say whether they agreed to be contacted, and how we know.
  if (isNew) {
    values.consent_given = body.consent_given === 'yes' ? true : body.consent_given === 'no' ? false : null;
    if (values.consent_given === null) errors.consent_given = 'Say whether this person agreed to be contacted by SR&C.';
    values.consent_method = oneLine(body.consent_method);
    if (!codes(CONSENT_METHODS).includes(values.consent_method)) errors.consent_method = 'Choose how you know.';
  }
  return { values, errors };
}

/** The "Log an Interaction" form. `today` is passed in so tests do not depend on the clock. */
function validateInteraction(body = {}, { userIds = new Set(), today = new Date().toISOString().slice(0, 10) } = {}) {
  const errors = {};
  const values = {};
  values.interaction_type = oneLine(body.interaction_type);
  if (!codes(INTERACTION_TYPES).includes(values.interaction_type)) errors.interaction_type = 'Choose what kind of contact this was.';

  values.interaction_date = validDate(body.interaction_date);
  if (!values.interaction_date) errors.interaction_date = 'Enter the date it happened.';
  else if (values.interaction_date > today) errors.interaction_date = 'The date cannot be in the future. Use the follow-up date for plans.';

  values.interaction_staff_id = idOrNull(body.interaction_staff_id);
  if (body.interaction_staff_id && (values.interaction_staff_id === null || !userIds.has(values.interaction_staff_id))) errors.interaction_staff_id = 'Choose a staff member from the list.';

  values.interaction_summary = multiLine(body.interaction_summary);
  if (!values.interaction_summary) errors.interaction_summary = 'Write a short summary of what was said or agreed.';
  else if (values.interaction_summary.length > 4000) errors.interaction_summary = 'The summary can be at most 4000 characters.';

  const followRaw = typeof body.interaction_follow_up_date === 'string' ? body.interaction_follow_up_date.trim() : '';
  values.interaction_follow_up_date = followRaw ? validDate(followRaw) : null;
  if (followRaw && !values.interaction_follow_up_date) errors.interaction_follow_up_date = 'Enter a real date, or leave it blank.';
  return { values, errors };
}

/** The "Record a Consent Change" form. */
function validateConsent(body = {}) {
  const errors = {};
  const values = {};
  values.consent_type = oneLine(body.consent_type);
  if (!codes(CONSENT_TYPES).includes(values.consent_type)) errors.consent_type = 'Choose which consent this is.';
  values.consent_given = body.consent_given === 'yes' ? true : body.consent_given === 'no' ? false : null;
  if (values.consent_given === null) errors.consent_given = 'Choose whether they agreed or withdrew.';
  values.consent_method = oneLine(body.consent_method);
  if (!codes(CONSENT_METHODS).includes(values.consent_method)) errors.consent_method = 'Choose how they told us.';
  values.consent_note = oneLine(body.consent_note);
  if (values.consent_note.length > 300) errors.consent_note = 'The note can be at most 300 characters.';
  return { values, errors };
}

// ---- reading ------------------------------------------------------------------------------------------------------------
/** Read the list filters from a query string. Anything unknown is ignored rather than trusted. */
function readFilters(query = {}) {
  const pick = (v, list) => (typeof v === 'string' && codes(list).includes(v) ? v : '');
  const owner = typeof query.owner === 'string' && (query.owner === 'none' || /^\d{1,9}$/.test(query.owner)) ? query.owner : '';
  return {
    q: typeof query.q === 'string' ? query.q.trim().slice(0, 80) : '',
    type: pick(query.type, CONTACT_TYPES),
    stage: pick(query.stage, STAGES),
    pillar: pick(query.pillar, PILLARS),
    owner,
    tag: typeof query.tag === 'string' ? parseTags(query.tag)[0] || '' : '',
    due: query.due === '1',               // has a follow-up due today or earlier
    overdue: query.overdue === '1',       // has an inquiry with no reply after 5 business days
    triage: query.triage === '1',         // has an inquiry whose AI triage suggestion no person has accepted or overridden yet
    priority: ['high', 'medium', 'low'].includes(query.priority) ? query.priority : '',   // an open inquiry with this triage priority
  };
}

/**
 * The contact list. One row per contact with everything the list and the CSV export show.
 * The overdue flag uses src/lib/business-days.js in JavaScript (holidays and all), so it is computed after the query.
 */
async function listContacts(pool, filters, { now = new Date(), holidays = [] } = {}) {
  const where = [];
  const params = [];
  const add = (value) => { params.push(value); return `$${params.length}`; };
  if (filters.q) {
    const p = add(`%${filters.q.replace(/[\\%_]/g, '\\$&')}%`);
    where.push(`(c.contact_first_name ILIKE ${p} OR c.contact_last_name ILIKE ${p} OR c.contact_email ILIKE ${p}
                 OR (c.contact_first_name || ' ' || coalesce(c.contact_last_name, '')) ILIKE ${p} OR o.partner_org_name ILIKE ${p})`);
  }
  if (filters.type) where.push(`c.contact_type = ${add(filters.type)}`);
  if (filters.stage) where.push(`c.contact_stage = ${add(filters.stage)}`);
  if (filters.owner === 'none') where.push('c.contact_owner_id IS NULL');
  else if (filters.owner) where.push(`c.contact_owner_id = ${add(Number(filters.owner))}`);
  if (filters.tag) where.push(`EXISTS (SELECT 1 FROM contact_tags t WHERE t.contact_id = c.contact_id AND t.tag = ${add(filters.tag)})`);
  if (filters.pillar) {
    where.push(`EXISTS (SELECT 1 FROM inquiries q JOIN inquiry_pillars ip USING (inquiry_id) WHERE q.contact_id = c.contact_id AND ip.pillar_code = ${add(filters.pillar)})`);
  }
  // "Needs triage": no suggestion stored yet (it is made when the inquiry arrives, or when the contact is first opened) or one nobody has decided on.
  const undecided = `SELECT 1 FROM inquiries q LEFT JOIN inquiry_triage tr ON tr.inquiry_id = q.inquiry_id WHERE q.contact_id = c.contact_id AND tr.decision IS NULL`;
  if (filters.triage) where.push(`EXISTS (${undecided})`);
  // Triage priority of an OPEN inquiry (new or in progress): the person's choice once they decided, else the suggestion.
  const openPriority = `SELECT coalesce(tr.chosen_priority, tr.suggested_priority) AS p FROM inquiries q JOIN inquiry_triage tr ON tr.inquiry_id = q.inquiry_id
                         WHERE q.contact_id = c.contact_id AND q.inquiry_status IN ('new', 'in_progress')`;
  if (filters.priority) where.push(`EXISTS (SELECT 1 FROM (${openPriority}) AS op WHERE op.p = ${add(filters.priority)})`);
  if (filters.due) {
    where.push(`EXISTS (SELECT 1 FROM interactions i WHERE i.contact_id = c.contact_id AND NOT i.interaction_follow_up_done
                          AND i.interaction_follow_up_date <= current_date)`);
  }
  const { rows } = await pool.query(
    `SELECT c.contact_id, c.contact_first_name, c.contact_last_name, c.contact_email, c.contact_phone, c.contact_job_title,
            c.contact_country_or_state, c.contact_type, c.contact_stage, c.contact_owner_id, c.created_at, c.contact_updated_at,
            o.partner_org_name,
            nullif(trim(coalesce(u.user_first_name, '') || ' ' || coalesce(u.user_last_name, '')), '') AS owner_name,
            (SELECT string_agg(t.tag, ', ' ORDER BY t.tag) FROM contact_tags t WHERE t.contact_id = c.contact_id) AS tags,
            (SELECT min(q.inquiry_submitted_at) FROM inquiries q WHERE q.contact_id = c.contact_id AND q.inquiry_status = 'new') AS oldest_new_inquiry,
            (SELECT max(i.interaction_date) FROM interactions i WHERE i.contact_id = c.contact_id) AS last_interaction,
            (SELECT count(*)::int FROM (${undecided}) AS x) AS needs_triage,
            (SELECT max(CASE op.p WHEN 'high' THEN 3 WHEN 'medium' THEN 2 WHEN 'low' THEN 1 END) FROM (${openPriority}) AS op) AS top_priority_rank,
            (SELECT min(i.interaction_follow_up_date) FROM interactions i
              WHERE i.contact_id = c.contact_id AND NOT i.interaction_follow_up_done) AS next_follow_up,
            (SELECT k.consent_given FROM contact_consents k WHERE k.contact_id = c.contact_id AND k.consent_type = 'contact'
              ORDER BY k.consent_recorded_at DESC, k.consent_id DESC LIMIT 1) AS consent_contact,
            (SELECT k.consent_given FROM contact_consents k WHERE k.contact_id = c.contact_id AND k.consent_type = 'newsletter'
              ORDER BY k.consent_recorded_at DESC, k.consent_id DESC LIMIT 1) AS consent_newsletter
       FROM contacts c
       LEFT JOIN partner_orgs o ON o.partner_org_id = c.partner_org_id
       LEFT JOIN users u ON u.user_id = c.contact_owner_id
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY lower(coalesce(c.contact_last_name, c.contact_first_name)), lower(c.contact_first_name), c.contact_id
      LIMIT 2000`, params);
  for (const r of rows) {
    r.name = fullName(r);
    r.overdue = r.oldest_new_inquiry ? isOverdue(r.oldest_new_inquiry, now, { holidays }) : false;
    r.top_priority = [null, 'low', 'medium', 'high'][r.top_priority_rank || 0];   // highest triage priority among open inquiries, or null
    delete r.top_priority_rank;
  }
  return filters.overdue ? rows.filter((r) => r.overdue) : rows;
}

/** Follow-ups not yet done that are due within `days` days (overdue ones first). For the dashboard. */
async function followUpsDue(pool, { days = 7, limit = 10 } = {}) {
  const { rows } = await pool.query(
    `SELECT i.interaction_id, i.interaction_follow_up_date, i.interaction_summary, i.interaction_type, c.contact_id,
            c.contact_first_name, c.contact_last_name, (i.interaction_follow_up_date < current_date) AS late,
            nullif(trim(coalesce(u.user_first_name, '') || ' ' || coalesce(u.user_last_name, '')), '') AS owner_name
       FROM interactions i
       JOIN contacts c ON c.contact_id = i.contact_id
       LEFT JOIN users u ON u.user_id = c.contact_owner_id
      WHERE NOT i.interaction_follow_up_done AND i.interaction_follow_up_date <= current_date + $1::int
      ORDER BY i.interaction_follow_up_date, i.interaction_id
      LIMIT $2`, [days, limit]);
  return rows.map((r) => ({ ...r, name: fullName(r) }));
}

/** The dashboard's CRM numbers. */
async function crmSummary(pool, { now = new Date(), holidays = [] } = {}) {
  const { rows: [counts] } = await pool.query(
    `SELECT (SELECT count(*)::int FROM contacts) AS contacts,
            (SELECT count(*)::int FROM inquiries WHERE inquiry_status = 'new') AS new_inquiries,
            (SELECT count(*)::int FROM interactions WHERE NOT interaction_follow_up_done AND interaction_follow_up_date <= current_date) AS due`);
  const { rows: waiting } = await pool.query("SELECT inquiry_submitted_at FROM inquiries WHERE inquiry_status = 'new'");
  return { ...counts, overdue: waiting.filter((r) => isOverdue(r.inquiry_submitted_at, now, { holidays })).length };
}

// ---- writing: the public inquiry form ---------------------------------------------------------------------------------
/**
 * Save one inquiry from the public form. Call ONLY with the `values` from validateInquiry() after the spam check passed
 * (docs/inquiry-and-email.md, steps 1 to 5).
 *
 * De-duplication: contacts.contact_email is UNIQUE and stored lowercase, so INSERT ... ON CONFLICT attaches a repeat sender to
 * the SAME contact, even when two submissions race. For a repeat sender we only fill in blanks (phone, title, place); we never
 * overwrite what staff have already corrected. The relationship type is treated the same way: 'other' is the blank (the default), so a
 * repeat sender who now says "I want to give" becomes a donor, but a type staff already chose is kept.
 * The stored message is the visitor's words plus their type-specific answers (composeMessage in inquiry.js).
 * Everything is one transaction: an inquiry is never saved half-way.
 *
 * @returns {Promise<{contactId: number, inquiryId: number, created: boolean}>}  created = a new contact was made
 */
async function saveInquiry(pool, values) {
  if (values.consent_to_contact !== true) throw new Error('saveInquiry: the visitor did not consent to be contacted; nothing may be saved.');
  const email = String(values.email || '').trim().toLowerCase();
  if (!EMAIL_PATTERN.test(email)) throw new Error('saveInquiry: a valid email is required.');
  const [first, ...rest] = String(values.name || '').trim().split(/\s+/);
  const title = values.university_program || values.organization_role || null;
  const contactType = CONTACT_TYPE_FROM_INVOLVEMENT[values.involvement] || TYPE_FROM_INQUIRY[values.inquiry_type] || 'other';

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // (xmax = 0) is true only for a freshly inserted row: the standard PostgreSQL way to tell "inserted" from "updated".
    const { rows: [contact] } = await client.query(
      `INSERT INTO contacts (contact_first_name, contact_last_name, contact_email, contact_phone, contact_job_title, contact_country_or_state, contact_type)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (contact_email) DO UPDATE SET
         contact_phone            = coalesce(contacts.contact_phone, EXCLUDED.contact_phone),
         contact_job_title        = coalesce(contacts.contact_job_title, EXCLUDED.contact_job_title),
         contact_country_or_state = coalesce(contacts.contact_country_or_state, EXCLUDED.contact_country_or_state),
         contact_type             = CASE WHEN contacts.contact_type = 'other' THEN EXCLUDED.contact_type ELSE contacts.contact_type END,
         contact_updated_at       = now()
       RETURNING contact_id, (xmax = 0) AS created`,
      [first.slice(0, 60), rest.join(' ').slice(0, 60) || null, email, values.phone || null, title ? title.slice(0, 160) : null,
        values.country_state || null, contactType]);

    const { rows: [inquiry] } = await client.query(
      `INSERT INTO inquiries (contact_id, inquiry_type, inquiry_giving_range, inquiry_message, inquiry_newsletter_opt_in,
                              inquiry_consent_to_contact, inquiry_source_page)
       VALUES ($1, $2, $3, $4, $5, TRUE, $6) RETURNING inquiry_id`,
      [contact.contact_id, values.inquiry_type, values.giving_range || null, composeMessage(values), values.newsletter_opt_in === true, values.source_page || '/']);
    for (const p of values.pillars || []) {
      await client.query('INSERT INTO inquiry_pillars (inquiry_id, pillar_code) VALUES ($1, $2) ON CONFLICT DO NOTHING', [inquiry.inquiry_id, p]);
    }
    for (const s of values.support_types || []) {
      await client.query('INSERT INTO inquiry_support_types (inquiry_id, support_type) VALUES ($1, $2) ON CONFLICT DO NOTHING', [inquiry.inquiry_id, s]);
    }
    // Consent: the form's tick box is the record (what = contact, how = web form, when = now, by = the person themselves).
    await client.query(
      "INSERT INTO contact_consents (contact_id, consent_type, consent_given, consent_method, consent_note) VALUES ($1, 'contact', TRUE, 'web_form', $2)",
      [contact.contact_id, `Inquiry form (${values.source_page || '/'})`]);
    if (values.newsletter_opt_in === true) {
      await client.query(
        "INSERT INTO contact_consents (contact_id, consent_type, consent_given, consent_method, consent_note) VALUES ($1, 'newsletter', TRUE, 'web_form', 'Inquiry form')",
        [contact.contact_id]);
      await client.query(
        'INSERT INTO subscribers (subscriber_email) VALUES ($1) ON CONFLICT (subscriber_email) DO UPDATE SET subscriber_unsubscribed_at = NULL', [email]);
    }
    await client.query('COMMIT');
    return { contactId: contact.contact_id, inquiryId: inquiry.inquiry_id, created: contact.created };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

module.exports = {
  CONTACT_TYPES, STAGES, INTERACTION_TYPES, CONSENT_TYPES, CONSENT_METHODS, INQUIRY_STATUSES, INQUIRY_TYPES, PILLARS, LOCATIONS, labelOf,
  validateContact, validateInteraction, validateConsent, readFilters, parseTags, validDate, fullName,
  listContacts, followUpsDue, crmSummary, saveInquiry,
};
