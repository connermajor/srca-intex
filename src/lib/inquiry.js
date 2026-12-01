// =====================================================================================================
// src/lib/inquiry.js: the public inquiry form, as pure code (no database and no web server in here).
//
// Three jobs:
//   1. The lists of choices (inquiry types, pillars, kinds of support, giving ranges, places), in ONE spot so the form, the
//      validation, the CRM filters, and the exports can never disagree.
//   2. validateInquiry(): checks what a visitor sent, follows the brief's draft database fields exactly (which are required,
//      and when), and returns clean values. The server ALWAYS runs this, whatever the browser already checked.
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
const PILLARS = [['education', 'Education'], ['basic_human_needs', 'Clean Water and Shelter'], ['job_creation', 'Job Creation']];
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

// Which types of inquirer must give an organization (the brief: "if not an individual").
const ORGANIZATION_TYPES = new Set(['funder', 'university', 'business']);
const GIVING_TYPES = new Set(['donor', 'funder']);      // the giving range is for donors and funders only

const LIMITS = { name: 120, email: 254, phone: 30, organization: 200, university: 160, messageMin: 10, messageMax: 4000 };
const EMAIL_PATTERN = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;

// ---- small helpers ------------------------------------------------------------------------------------------------------
/** A value from a form may be missing, a string, or (for several ticked boxes) an array. Always return an array of strings. */
const asList = (v) => (Array.isArray(v) ? v : v === undefined || v === null || v === '' ? [] : [v]).filter((x) => typeof x === 'string');
/** One line of text: remove control characters, collapse runs of spaces, trim. */
const oneLine = (v) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim() : '');
/** A longer message: keep line breaks, drop other control characters, trim. */
const multiLine = (v) => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim() : '');
const isChecked = (v) => v === true || v === 'on' || v === 'true' || v === '1' || v === 'yes';

/**
 * @param {Record<string, unknown>} body  what the visitor submitted (req.body)
 * @returns {{ values: Record<string, unknown>, errors: Record<string, string> }}  errors is empty when the inquiry is acceptable
 */
function validateInquiry(body = {}) {
  const errors = {};
  const values = {};

  values.inquiry_type = oneLine(body.inquiry_type);
  if (!codes(INQUIRY_TYPES).includes(values.inquiry_type)) errors.inquiry_type = 'Choose what you are contacting us about.';

  values.name = oneLine(body.name);
  if (values.name.length < 2) errors.name = 'Enter your name.';
  else if (values.name.length > LIMITS.name) errors.name = `Your name can be at most ${LIMITS.name} characters.`;

  values.email = oneLine(body.email).toLowerCase();
  if (!EMAIL_PATTERN.test(values.email) || values.email.length > LIMITS.email) errors.email = 'Enter a valid email address.';

  values.phone = oneLine(body.phone);                    // optional
  if (values.phone && (!/^[0-9+()\-.\s]{6,30}$/.test(values.phone) || values.phone.replace(/\D/g, '').length < 6)) errors.phone = 'Enter a valid phone number, or leave it blank.';

  values.writing_for_organization = isChecked(body.writing_for_organization);
  values.organization_role = oneLine(body.organization_role);
  const needsOrganization = ORGANIZATION_TYPES.has(values.inquiry_type) || values.writing_for_organization;
  if (needsOrganization && !values.organization_role) errors.organization_role = 'Enter your organization and your role.';
  if (values.organization_role.length > LIMITS.organization) errors.organization_role = `This can be at most ${LIMITS.organization} characters.`;

  values.country_state = oneLine(body.country_state);
  if (!LOCATIONS.includes(values.country_state)) errors.country_state = 'Choose your country or state.';

  values.pillars = [...new Set(asList(body.pillars))];
  if (!values.pillars.length) errors.pillars = 'Choose at least one pillar you are interested in.';
  else if (values.pillars.some((p) => !codes(PILLARS).includes(p))) errors.pillars = 'Choose pillars from the list.';

  values.support_types = [...new Set(asList(body.support_types))];
  if (!values.support_types.length) errors.support_types = 'Choose at least one way you would like to help.';
  else if (values.support_types.some((s) => !codes(SUPPORT_TYPES).includes(s))) errors.support_types = 'Choose ways to help from the list.';

  values.giving_range = oneLine(body.giving_range);
  if (GIVING_TYPES.has(values.inquiry_type)) {
    if (!codes(GIVING_RANGES).includes(values.giving_range)) errors.giving_range = 'Choose a giving range.';
  } else {
    values.giving_range = '';                            // not asked of anyone else, so never stored for them
  }

  values.university_program = oneLine(body.university_program);
  if (values.inquiry_type === 'university') {
    if (values.university_program.length < 2) errors.university_program = 'Enter your university and program.';
    else if (values.university_program.length > LIMITS.university) errors.university_program = `This can be at most ${LIMITS.university} characters.`;
  } else {
    values.university_program = '';
  }

  values.message = multiLine(body.message);
  if (values.message.length < LIMITS.messageMin) errors.message = 'Tell us a little more (at least a sentence).';
  else if (values.message.length > LIMITS.messageMax) errors.message = `Your message can be at most ${LIMITS.messageMax} characters.`;

  values.newsletter_opt_in = isChecked(body.newsletter_opt_in);          // optional
  values.consent_to_contact = isChecked(body.consent_to_contact);
  if (!values.consent_to_contact) errors.consent_to_contact = 'Please agree that we may contact you about your inquiry.';

  // The page the form was on (captured automatically). Only a plain path on our own site is accepted: never a full address, and no ".." parts.
  const source = typeof body.source_page === 'string' ? body.source_page.trim() : '';
  values.source_page = /^\/[A-Za-z0-9\-._~\/]{0,199}$/.test(source) && !source.includes('//') && !source.includes('..') ? source : '/';

  return { values, errors };
}

// ---- spam checks --------------------------------------------------------------------------------------------------------
const HONEYPOT_FIELD = 'website';       // a box hidden from people (CSS and aria-hidden); bots fill every box they find
const TOKEN_FIELD = 'form_token';
const MIN_SECONDS = 3;                  // a person cannot read and fill this form in under 3 seconds
const MAX_HOURS = 24;                   // a form page left open longer than this is asked to be reloaded

const sign = (secret, text) => crypto.createHmac('sha256', secret).update(text).digest('hex').slice(0, 32);

/** Put this in a hidden field when the form is shown: the time, signed so it cannot be invented. */
function issueFormToken(secret, now = Date.now()) {
  return `${now}.${sign(secret, `inquiry:${now}`)}`;
}

/**
 * @returns {{ ok: boolean, reason: null|'honeypot'|'bad_token'|'too_fast'|'expired' }}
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
  return { ok: true, reason: null };
}

module.exports = {
  INQUIRY_TYPES, PILLARS, SUPPORT_TYPES, GIVING_RANGES, LOCATIONS, codes, labelOf,
  validateInquiry, issueFormToken, checkSpam, HONEYPOT_FIELD, TOKEN_FIELD, LIMITS,
};
