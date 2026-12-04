// =====================================================================================================
// src/lib/inquiry.js: the public inquiry form, as pure code (no database and no web server in here).
//
// Three jobs:
//   1. The lists of choices (ways to get involved, inquiry types, pillars, kinds of support, giving ranges, places), in ONE spot so the form, the
//      validation, the CRM filters, and the exports can never disagree.
//   2. validateInquiry(): checks what a visitor sent on the Get Involved form. Which questions count depends on the FIRST answer
//      (how they want to get involved); it returns clean values. The server ALWAYS runs this, whatever the browser already checked or hid.
//   3. Spam checks that cost a real person nothing: a hidden "honeypot" box a person never sees, a minimum time to fill in the
//      form, and a signed timestamp so the timing cannot simply be faked.
//
// What we deliberately do NOT do: store the visitor's IP address with the inquiry (the privacy policy promises we do not).
// Rate limiting by address is done in memory by the route, never written to the database.
// =====================================================================================================
const crypto = require('node:crypto');

// [stored code, label shown to people]. Codes are what the database stores; labels are what people read.
const INQUIRY_TYPES = [['donor', 'Individual Donor'], ['funder', 'Institutional Funder'], ['university', 'University'],
  ['business', 'Business'], ['volunteer_mentor', 'Volunteer or Mentor'], ['other', 'Other']];
const PILLARS = [['education', 'Education'], ['basic_human_needs', 'Clean Water & Shelter'], ['job_creation', 'Small-Business Job Creation']];
const SUPPORT_TYPES = [['funding', 'Funding'], ['student_projects', 'Student Projects'], ['mentoring', 'Mentoring'],
  ['expertise', 'Expertise'], ['in_kind', 'In-Kind Support']];
const GIVING_RANGES = [['under_500', 'Under $500'], ['500_2500', '$500 to $2,500'], ['2500_10000', '$2,500 to $10,000'],
  ['10000_50000', '$10,000 to $50,000'], ['over_50000', 'Over $50,000'], ['not_sure', 'Not Sure Yet']];
const US_STATES = ['Alabama', 'Alaska', 'Arizona', 'Arkansas', 'California', 'Colorado', 'Connecticut', 'Delaware', 'District of Columbia', 'Florida', 'Georgia',
  'Hawaii', 'Idaho', 'Illinois', 'Indiana', 'Iowa', 'Kansas', 'Kentucky', 'Louisiana', 'Maine', 'Maryland', 'Massachusetts', 'Michigan', 'Minnesota',
  'Mississippi', 'Missouri', 'Montana', 'Nebraska', 'Nevada', 'New Hampshire', 'New Jersey', 'New Mexico', 'New York', 'North Carolina', 'North Dakota',
  'Ohio', 'Oklahoma', 'Oregon', 'Pennsylvania', 'Rhode Island', 'South Carolina', 'South Dakota', 'Tennessee', 'Texas', 'Utah', 'Vermont', 'Virginia',
  'Washington', 'West Virginia', 'Wisconsin', 'Wyoming'];
// "Country / state" in the brief: US visitors choose a state, everyone else a country. (Short list on purpose; "Other country" covers the rest.)
const LOCATIONS = [...US_STATES.map((s) => `United States: ${s}`), 'Solomon Islands', 'Australia', 'New Zealand', 'Canada', 'United Kingdom', 'Papua New Guinea', 'Fiji', 'Other Country'];

const codes = (list) => list.map(([code]) => code);
const labelOf = (list, code) => (list.find(([c]) => c === code) || [code, code])[1];

// ---- the Get Involved form: one first question, then only the questions for that kind of supporter -------------------------
// The first question is HOW someone wants to be involved. Each answer maps to the CRM relationship type (contacts.contact_type,
// db/migrations/003_crm.sql) and to the stored inquiry type (inquiries.inquiry_type, 002), so staff can filter by either.
const INVOLVEMENT_TYPES = [['give', 'Give'], ['partner', 'Partner as an Organization'], ['volunteer', 'Volunteer or Bring a Group'], ['question', 'Ask a Question']];
// How the choice reads in a sentence ("We received your message about ..."), for the visitor's email and the CRM.
const INVOLVEMENT_ABOUT = { give: 'giving to SR&C', partner: 'partnering with SR&C', volunteer: 'volunteering with SR&C', question: 'your question' };
const CONTACT_TYPE_FROM_INVOLVEMENT = { give: 'donor', partner: 'partner', volunteer: 'volunteer', question: 'other' };

// Donors: how they would like to give. There is no column for this, so it is stored in the inquiry's answers (composeMessage below).
const GIVING_FREQUENCIES = [['one_time', 'A One-Time Gift'], ['monthly', 'A Monthly Gift'], ['not_sure', 'Not Sure Yet']];
// Partners: the codes are exactly partner_orgs.partner_org_type (002), so staff can copy the answer when they add the organization.
const ORG_TYPES = [['foundation', 'Foundation or Grant Maker'], ['family_trust', 'Family Trust'], ['business', 'Business'], ['university', 'University or School'],
  ['church', 'Church or Faith Group'], ['ngo', 'Non-Profit (NGO)'], ['government', 'Government'], ['other', 'Other']];
// The stored inquiry type for a partner follows their kind of organization (inquiries.inquiry_type only allows the six codes in INQUIRY_TYPES).
const INQUIRY_TYPE_FROM_ORG = { foundation: 'funder', family_trust: 'funder', business: 'business', university: 'university', church: 'other', ngo: 'other', government: 'other', other: 'other' };
// Volunteers: who is coming, and what they can offer. The offers are a subset of SUPPORT_TYPES, so they land in inquiry_support_types.
const GROUP_KINDS = [['individual', 'Just Me'], ['group', 'A Group (Family, Church, Club or Company)'], ['student_group', 'A Student or University Group']];
const VOLUNTEER_HELP = SUPPORT_TYPES.filter(([code]) => ['mentoring', 'expertise', 'student_projects', 'in_kind'].includes(code));

// ---- step 1 of the Get Involved form: six buttons, each opening a short form of its own ----------------------------------------------
// A visitor first picks who they are (a "path"), and only then sees that path's questions, so the form can never be filled in out of order.
// The paths are a friendlier front door ONLY: every path is saved as one of the four involvement types above, so the CRM, the emails and
// the AI triage see exactly the same data as before. A path may also fill in an answer for the visitor (a student group is a group_kind)
// or narrow a list (a charity picks from church, non-profit or other). The server applies all of this in applyPath(), never the browser.
const GET_INVOLVED_PATHS = [
  { code: 'donor', label: 'Donor', icon: 'heart', involvement: 'give',
    blurb: 'Give once or monthly to school fees, clean water, homes and local jobs.', heading: 'Tell Us About Your Gift' },
  { code: 'organization', label: 'Foundation or Business', icon: 'building', involvement: 'partner',
    orgTypes: ['foundation', 'family_trust', 'business', 'government', 'other'],
    blurb: 'Fund a project, give in kind, or share your expertise.', heading: 'Tell Us About Your Organization' },
  { code: 'charity', label: 'Church, Charity or Non-Profit', icon: 'home', involvement: 'partner',
    orgTypes: ['church', 'ngo', 'other'],
    blurb: 'Work alongside SR&C to serve families in the Solomon Islands.', heading: 'Tell Us About Your Organization' },
  { code: 'university', label: 'University or Student Group', icon: 'book', involvement: 'volunteer', preset: { group_kind: 'student_group' },
    blurb: 'Bring a class or student team to work on a real SR&C problem.', heading: 'Tell Us About Your Group' },
  { code: 'volunteer', label: 'Volunteer', icon: 'users', involvement: 'volunteer', groupKinds: ['individual', 'group'],
    blurb: 'Just you, or a family, church, club or company group.', heading: 'Tell Us How You Could Help' },
  { code: 'question', label: 'Ask a Question', icon: 'chat', involvement: 'question',
    blurb: 'Not sure where you fit? Ask us anything. A person writes back.', heading: 'Ask Us a Question' },
];
const pathByCode = (code) => GET_INVOLVED_PATHS.find((p) => p.code === code) || null;

/**
 * Turn the chosen path into the answers the rest of the form understands. Returns { path, body }: path is null when none (or an unknown
 * one) was sent, and then body is left exactly as it came, so a form that sends `involvement` directly still works.
 * A path always decides the involvement (whatever else arrived), fills in its preset, and blanks an answer outside its narrowed list,
 * so validateInquiry() then asks for it again.
 */
function applyPath(body = {}) {
  const path = pathByCode(oneLine(body.path));
  if (!path) return { path: null, body };
  const out = { ...body, involvement: path.involvement, ...(path.preset || {}) };
  if (path.orgTypes && !path.orgTypes.includes(oneLine(out.org_type))) out.org_type = '';
  if (path.groupKinds && !path.groupKinds.includes(oneLine(out.group_kind))) out.group_kind = '';
  return { path, body: out };
}

/** The path that fits answers already given (a form sent back with mistakes, or an old ?type= link). Null if it is not clear. */
function pathFromValues(values = {}) {
  switch (values.involvement) {
    case 'give': return pathByCode('donor');
    case 'question': return pathByCode('question');
    case 'volunteer': return pathByCode(values.group_kind === 'student_group' ? 'university' : 'volunteer');
    // A partner whose kind is not chosen yet gets the wider of the two partner forms, so nothing they typed is lost.
    case 'partner': return GET_INVOLVED_PATHS.find((p) => p.orgTypes && p.orgTypes.includes(values.org_type)) || pathByCode('organization');
    default: return null;
  }
}


const LIMITS = { name: 120, email: 254, phone: 30, organization: 200, role: 120, website: 300, university: 160, skills: 300, timeframe: 120,
  groupMin: 2, groupMax: 1000, messageMin: 10, messageMax: 4000 };
const EMAIL_PATTERN = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;

// ---- small helpers ------------------------------------------------------------------------------------------------------
/** A value from a form may be missing, a string, or (for several ticked boxes) an array. Always return an array of strings. */
const asList = (v) => (Array.isArray(v) ? v : v === undefined || v === null || v === '' ? [] : [v]).filter((x) => typeof x === 'string');
/** One line of text: remove control characters, collapse runs of spaces, trim. */
const oneLine = (v) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim() : '');
/** A longer message: keep line breaks, drop other control characters, trim. */
const multiLine = (v) => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim() : '');
const isChecked = (v) => v === true || v === 'on' || v === 'true' || v === '1' || v === 'yes';

/** A website the visitor typed: "example.org" or "https://example.org/about". Returns the full https?:// address, or null if it is not one. */
function cleanWebsite(text) {
  if (!text) return null;
  const withScheme = /^[a-z][a-z0-9+.\-]*:/i.test(text) ? text : `https://${text}`;
  try {
    const url = new URL(withScheme);
    // Only plain web addresses with a dotted host name. No "javascript:", no user:password@, no bare words.
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || !/^[a-z0-9\-.]+\.[a-z]{2,}$/i.test(url.hostname)) return null;
    return url.href.length <= LIMITS.website ? url.href : null;
  } catch { return null; }
}

/** Ticked boxes from a list: [] if none, or null if any value is not one of the list's codes (a forged form). */
function pickList(value, list) {
  const picked = [...new Set(asList(value))];
  return picked.every((x) => codes(list).includes(x)) ? picked : null;
}

/**
 * Check the Get Involved form. The FIRST answer (involvement) decides which other questions count:
 *   give       giving_frequency*, giving_range*, pillars
 *   partner    org_name*, org_website, org_role*, org_type*, partner_support* (one or more), pillars
 *   volunteer  group_kind*, group_size* (groups only), school_program* (student groups only), volunteer_help* (one or more), skills, timeframe, pillars
 *   question   nothing extra
 *   everyone   name*, email*, phone, country_state*, message (* for questions; optional for the others), newsletter, consent*
 * Answers to the OTHER types' questions are ignored, never required and never stored: without JavaScript every section is on the page,
 * and someone may type in one and then pick another type. The browser's hiding is a convenience; this function is the rule.
 *
 * Besides the visitor's own answers, `values` carries what the database needs, worked out here so the rules live in ONE place:
 *   inquiry_type        the inquiries.inquiry_type code (from the involvement, and for partners from their kind of organization)
 *   support_types       inquiry_support_types rows (partner_support or volunteer_help; a donor is offering funding)
 *   organization_role   contacts.contact_job_title for a partner ("Role, Organization")
 *   university_program  contacts.contact_job_title for a student group
 *
 * @param {Record<string, unknown>} body  what the visitor submitted (req.body)
 * @returns {{ values: Record<string, unknown>, errors: Record<string, string> }}  errors is empty when the inquiry is acceptable
 */
function validateInquiry(body = {}) {
  const errors = {};
  const values = {};

  values.involvement = oneLine(body.involvement);
  if (!codes(INVOLVEMENT_TYPES).includes(values.involvement)) { errors.involvement = 'Choose how you would like to get involved.'; values.involvement = ''; }
  const type = values.involvement;

  // ---- about you (everyone) ----
  values.name = oneLine(body.name);
  if (values.name.length < 2) errors.name = 'Enter your name.';
  else if (values.name.length > LIMITS.name) errors.name = `Your name can be at most ${LIMITS.name} characters.`;

  values.email = oneLine(body.email).toLowerCase();
  if (!EMAIL_PATTERN.test(values.email) || values.email.length > LIMITS.email) errors.email = 'Enter a valid email address.';

  values.phone = oneLine(body.phone);                    // optional
  if (values.phone && (!/^[0-9+()\-.\s]{6,30}$/.test(values.phone) || values.phone.replace(/\D/g, '').length < 6)) errors.phone = 'Enter a valid phone number, or leave it blank.';

  values.country_state = oneLine(body.country_state);
  if (!LOCATIONS.includes(values.country_state)) errors.country_state = 'Choose your country or state.';

  // ---- every type-specific answer starts empty; only the chosen type's section fills it in ----
  Object.assign(values, {
    giving_frequency: '', giving_range: '', org_name: '', org_website: '', org_role: '', org_type: '', partner_support: [],
    group_kind: '', group_size: '', school_program: '', volunteer_help: [], skills: '', timeframe: '',
    pillars: [], support_types: [], organization_role: '', university_program: '', inquiry_type: 'other',
  });

  if (type === 'give') {
    values.inquiry_type = 'donor';
    values.support_types = ['funding'];                  // the help a donor offers; lets staff filter the CRM the same way for every type
    values.giving_frequency = oneLine(body.giving_frequency);
    if (!codes(GIVING_FREQUENCIES).includes(values.giving_frequency)) { errors.giving_frequency = 'Choose a one-time gift, a monthly gift, or not sure yet.'; values.giving_frequency = ''; }
    values.giving_range = oneLine(body.giving_range);
    if (!codes(GIVING_RANGES).includes(values.giving_range)) { errors.giving_range = 'Choose a giving range (or "Not Sure Yet").'; values.giving_range = ''; }
  }

  if (type === 'partner') {
    values.org_name = oneLine(body.org_name);
    if (values.org_name.length < 2) errors.org_name = 'Enter the name of your organization.';
    else if (values.org_name.length > LIMITS.organization) errors.org_name = `The name can be at most ${LIMITS.organization} characters.`;
    const site = oneLine(body.org_website);
    values.org_website = site;                           // shown back as typed if it is wrong; replaced by the cleaned address if right
    if (site) { const clean = cleanWebsite(site); if (clean) values.org_website = clean; else errors.org_website = 'Enter a web address like example.org, or leave it blank.'; }
    values.org_role = oneLine(body.org_role);
    if (values.org_role.length < 2) errors.org_role = 'Enter your role at the organization.';
    else if (values.org_role.length > LIMITS.role) errors.org_role = `Your role can be at most ${LIMITS.role} characters.`;
    values.org_type = oneLine(body.org_type);
    if (!codes(ORG_TYPES).includes(values.org_type)) { errors.org_type = 'Choose the kind of organization.'; values.org_type = ''; }
    values.inquiry_type = INQUIRY_TYPE_FROM_ORG[values.org_type] || 'other';
    const support = pickList(body.partner_support, SUPPORT_TYPES);
    if (!support) errors.partner_support = 'Choose kinds of partnership from the list.';
    else if (!support.length) errors.partner_support = 'Choose at least one kind of partnership.';
    values.partner_support = support || [];
    values.support_types = values.partner_support;
    values.organization_role = values.org_role && values.org_name ? `${values.org_role}, ${values.org_name}` : '';
  }

  if (type === 'volunteer') {
    values.inquiry_type = 'volunteer_mentor';
    values.group_kind = oneLine(body.group_kind);
    if (!codes(GROUP_KINDS).includes(values.group_kind)) { errors.group_kind = 'Choose whether it is just you or a group.'; values.group_kind = ''; }
    if (values.group_kind === 'group' || values.group_kind === 'student_group') {
      values.group_size = oneLine(body.group_size);
      const n = /^\d{1,4}$/.test(values.group_size) ? Number(values.group_size) : NaN;
      if (!(n >= LIMITS.groupMin && n <= LIMITS.groupMax)) errors.group_size = `Enter how many people, as a number from ${LIMITS.groupMin} to ${LIMITS.groupMax}.`;
      else values.group_size = String(n);
    }
    if (values.group_kind === 'student_group') {
      values.school_program = oneLine(body.school_program);
      if (values.school_program.length < 2) errors.school_program = 'Enter your school or university and program.';
      else if (values.school_program.length > LIMITS.university) errors.school_program = `This can be at most ${LIMITS.university} characters.`;
      values.university_program = values.school_program;
    }
    const help = pickList(body.volunteer_help, VOLUNTEER_HELP);
    if (!help) errors.volunteer_help = 'Choose ways to help from the list.';
    else if (!help.length) errors.volunteer_help = 'Choose at least one way you could help.';
    values.volunteer_help = help || [];
    values.support_types = values.volunteer_help;
    values.skills = oneLine(body.skills);
    if (values.skills.length > LIMITS.skills) errors.skills = `Skills can be at most ${LIMITS.skills} characters.`;
    values.timeframe = oneLine(body.timeframe);
    if (values.timeframe.length > LIMITS.timeframe) errors.timeframe = `This can be at most ${LIMITS.timeframe} characters.`;
  }

  // Pillars: optional, asked of everyone except a general question.
  if (type && type !== 'question') {
    const pillars = pickList(body.pillars, PILLARS);
    if (!pillars) errors.pillars = 'Choose pillars from the list.';
    values.pillars = pillars || [];
  }

  // The message: required for a question (it IS the question); optional for the others, whose answers above already say a lot.
  values.message = multiLine(body.message);
  if (values.message.length > LIMITS.messageMax) errors.message = `Your message can be at most ${LIMITS.messageMax} characters.`;
  else if ((type === 'question' || values.message) && values.message.length < LIMITS.messageMin) {
    errors.message = type === 'question' ? 'Write your question (at least a sentence).' : 'Tell us a little more (at least a sentence), or leave the message blank.';
  }

  values.newsletter_opt_in = isChecked(body.newsletter_opt_in);          // optional
  values.consent_to_contact = isChecked(body.consent_to_contact);
  if (!values.consent_to_contact) errors.consent_to_contact = 'Please agree that we may contact you about your inquiry.';

  // The page the form was on (captured automatically). Only a plain path on our own site is accepted: never a full address, and no ".." parts.
  const source = typeof body.source_page === 'string' ? body.source_page.trim() : '';
  values.source_page = /^\/[A-Za-z0-9\-._~\/]{0,199}$/.test(source) && !source.includes('//') && !source.includes('..') ? source : '/';

  return { values, errors };
}

/**
 * The chosen type's answers that have no column of their own, as [label, text] lines (labels, not codes, so staff can read them).
 * Answers WITH a home are not repeated here: giving range, pillars and kinds of help have their own columns and tables, and the CRM shows them.
 */
function answerLines(values = {}) {
  const lines = [];
  const add = (label, text) => { if (text) lines.push([label, String(text)]); };
  if (values.involvement) add('Getting involved by', labelOf(INVOLVEMENT_TYPES, values.involvement));
  if (values.involvement === 'give') add('Giving', labelOf(GIVING_FREQUENCIES, values.giving_frequency));
  if (values.involvement === 'partner') {
    add('Organization', values.org_name); add('Kind of organization', values.org_type ? labelOf(ORG_TYPES, values.org_type) : '');
    add('Website', values.org_website); add('Role', values.org_role);
  }
  if (values.involvement === 'volunteer') {
    add('Coming as', values.group_kind ? labelOf(GROUP_KINDS, values.group_kind) : ''); add('Group size', values.group_size);
    add('School or university and program', values.school_program); add('Skills', values.skills); add('When', values.timeframe);
  }
  return lines;
}

/**
 * What is stored in inquiries.inquiry_message: the visitor's own words, then their form answers under a fixed heading, one "Label: text"
 * line each. Kept as text on purpose: these answers are for a person to read when replying, not for filtering, so they did not justify new
 * columns in the schema owner's tables (docs/inquiry-and-email.md). An inquiry from before this form (no involvement) is just its message.
 */
const ANSWERS_HEADING = 'Answers from the Get Involved form:';
function composeMessage(values = {}) {
  const message = String(values.message || '').trim();
  const lines = answerLines(values);
  if (!lines.length) return message;
  const block = [ANSWERS_HEADING, ...lines.map(([label, text]) => `- ${label}: ${text}`)].join('\n');
  return message ? `${message}\n\n${block}` : block;
}

/**
 * The reverse of composeMessage, for showing a stored inquiry in the CRM: { message, answers: [[label, text]] }.
 * Only a block that starts with the exact heading on its own line, followed only by "- Label: text" lines, is read as answers;
 * anything else is shown exactly as stored.
 */
function splitAnswers(stored = '') {
  const text = String(stored);
  const atStart = text.startsWith(`${ANSWERS_HEADING}\n`);
  const at = atStart ? 0 : text.lastIndexOf(`\n\n${ANSWERS_HEADING}\n`);
  if (at === -1) return { message: text, answers: [] };
  const answers = [];
  for (const line of text.slice(atStart ? 0 : at + 2).split('\n').slice(1)) {
    const m = line.match(/^- ([^:]{1,60}): (.*)$/);
    if (!m) return { message: text, answers: [] };
    answers.push([m[1], m[2]]);
  }
  return { message: atStart ? '' : text.slice(0, at), answers };
}

// ---- spam checks --------------------------------------------------------------------------------------------------------
// None of these needs a third-party CAPTCHA, and none asks a person to do anything: a puzzle would shut out some screen-reader and
// keyboard users (WCAG 2.2 AA), and sending every visitor to an outside service would break our privacy promise.
// A caught submission is NOT told it was caught: the route shows the normal "thank you", saves nothing, sends no email, and writes
// one audit line with the reason (so staff can see how much is being stopped). A bot learns nothing to adjust to.
//
// The trap field. Hidden from people (moved off screen by CSS) AND from screen readers (aria-hidden), out of the tab order, with
// autocomplete off. Its name is deliberately NOT one a browser or password manager would ever fill in (an earlier name, "website",
// could be autofilled with a real person's web address, which would have silently thrown their message away).
const HONEYPOT_FIELD = 'hp_leave_blank';
const TOKEN_FIELD = 'form_token';
const MIN_SECONDS = 3;                  // a person cannot read and fill this form in under 3 seconds
const MAX_HOURS = 24;                   // a form page left open longer than this is asked to be reloaded
const MAX_LINKS = 5;                    // six or more web links across the answers is link spam; a real partner might paste two or three
// The message box has maxlength=4000, so a browser cannot send more than about that (line breaks are sent as two characters, so a bit
// over 4000 is possible and gets the normal "at most 4000 characters" error a person can fix). Twice the limit only comes from a script.
const SPAM_LENGTH = LIMITS.messageMax * 2;
const LINK_PATTERN = /\bhttps?:\/\/|\bwww\./gi;
// Fields that are allowed to hold a web address, or that are ours rather than the visitor's.
const NOT_COUNTED = new Set([HONEYPOT_FIELD, TOKEN_FIELD, 'org_website', 'source_page', 'path', 'involvement']);

const sign = (secret, text) => crypto.createHmac('sha256', secret).update(text).digest('hex').slice(0, 32);

/** Put this in a hidden field when the form is shown: the time, signed so it cannot be invented. */
function issueFormToken(secret, now = Date.now()) {
  return `${now}.${sign(secret, `inquiry:${now}`)}`;
}

/** Every piece of text the visitor sent (a ticked group of boxes arrives as an array). */
const visitorText = (body) => Object.entries(body).filter(([k]) => !NOT_COUNTED.has(k))
  .flatMap(([, v]) => (Array.isArray(v) ? v : [v])).filter((v) => typeof v === 'string');

/**
 * @returns {{ ok: boolean, reason: null|'honeypot'|'bad_token'|'too_fast'|'expired'|'too_many_links'|'too_long' }}
 *   'expired' is NOT spam (a person left the page open): the route should ask them to reload and try again.
 */
function checkSpam(body, secret, now = Date.now()) {
  if (typeof body[HONEYPOT_FIELD] === 'string' && body[HONEYPOT_FIELD].trim() !== '') return { ok: false, reason: 'honeypot' };
  const token = typeof body[TOKEN_FIELD] === 'string' ? body[TOKEN_FIELD] : '';
  const [stamp, signature = ''] = token.split('.');
  const expected = sign(secret, `inquiry:${stamp}`);
  const valid = /^\d{10,16}$/.test(stamp) && signature.length === expected.length && crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
  if (!valid) return { ok: false, reason: 'bad_token' };
  const age = now - Number(stamp);
  if (age < MIN_SECONDS * 1000) return { ok: false, reason: 'too_fast' };
  if (age > MAX_HOURS * 3600 * 1000) return { ok: false, reason: 'expired' };
  const text = visitorText(body);
  if (text.reduce((n, v) => n + (v.match(LINK_PATTERN) || []).length, 0) > MAX_LINKS) return { ok: false, reason: 'too_many_links' };
  if (typeof body.message === 'string' && body.message.length > SPAM_LENGTH) return { ok: false, reason: 'too_long' };
  return { ok: true, reason: null };
}

module.exports = {
  INQUIRY_TYPES, PILLARS, SUPPORT_TYPES, GIVING_RANGES, LOCATIONS, codes, labelOf,
  INVOLVEMENT_TYPES, INVOLVEMENT_ABOUT, CONTACT_TYPE_FROM_INVOLVEMENT, GIVING_FREQUENCIES, ORG_TYPES, GROUP_KINDS, VOLUNTEER_HELP,
  GET_INVOLVED_PATHS, pathByCode, applyPath, pathFromValues,
  validateInquiry, answerLines, composeMessage, splitAnswers, ANSWERS_HEADING, cleanWebsite, issueFormToken, checkSpam, HONEYPOT_FIELD, TOKEN_FIELD, LIMITS, MAX_LINKS,
};
