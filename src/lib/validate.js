// =====================================================================================================
// src/lib/validate.js: checks what a person typed into an admin form.
//
// Never trust the browser: even though the form has "required" and "maxlength", anyone can send a
// request by hand. So the server checks every field again here, using the field descriptions from
// tables.js, and returns either clean values or a list of friendly error messages.
// =====================================================================================================

// The field types whose column is not text, so an empty answer is stored as NULL.
const TYPED = new Set(['number', 'date', 'ref']);
// A plain decimal number: optional minus, up to 10 digits, up to 6 decimals (enough for prices and map coordinates).
const NUMBER_PATTERN = /^-?\d{1,10}(\.\d{1,6})?$/;
/** True for "2026-12-03", false for "2026-02-31" or "yesterday" (a real day on the calendar, years 1900 to 2199). */
function isRealDate(text) {
  const m = /^(19|20|21)(\d{2})-(\d{2})-(\d{2})$/.exec(text);
  if (!m) return false;
  const d = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === text;
}

// Simple email shape check: something@something.something (full verification is impossible without sending mail).
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** True only for real http:// or https:// addresses. This also blocks "javascript:" links. */
function isWebUrl(text) {
  try {
    const u = new URL(text);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch { return false; }
}

/**
 * Validate one submitted form.
 * @param fields  the field descriptions for the table (from tables.js)
 * @param body    req.body (what the browser sent)
 * @param isEdit  true when changing an existing row (a blank password then means "keep the old one")
 * @param refs    for "ref" fields (a dropdown of another table's rows): { column: [{ value, label }] }, loaded by the route.
 *                The submitted value must be one of these, so nobody can link a row to something that is not in the list.
 * @returns { values, errors }  values: { column: cleanValue }   errors: { column: "message" }
 *
 * Field types beyond plain text (added December 2026 so every table can use the generic admin screens):
 *   number    a decimal number, checked against minValue / maxValue. Blank and optional = NULL (a number column cannot hold '').
 *   date      YYYY-MM-DD (what <input type="date"> sends), and a real calendar day. Blank and optional = NULL.
 *   ref       the id of a row in another table (a foreign key), chosen from a dropdown. Blank and optional = NULL.
 *   checkbox  true or false.
 *   stamp     a timestamp that records WHEN something became true (unsubscribed, published). The form sends true or false here;
 *             src/routes/admin.js turns that into a time, keeping the original time when it was already set.
 * Any field may also have:
 *   pattern     a RegExp the text must match (codes like "job_creation"), with patternMessage
 *   lockOnEdit  the value is set when the row is added and never changed afterwards (primary-key codes the site's code depends on)
 */
function validateForm(fields, body, isEdit = false, refs = {}) {
  const values = {};
  const errors = {};

  for (const f of fields) {
    // A locked field (a code other tables and the site's code point at) is ignored on edit, whatever the browser sends.
    if (f.lockOnEdit && isEdit) continue;
    // A stamp that follows another field (a story is "published" when its status says so) has no box of its own.
    if (f.type === 'stamp' && f.follows) continue;
    // Checkboxes: an unticked box sends nothing at all, so "missing" means false.
    if (f.type === 'checkbox' || f.type === 'stamp') {
      values[f.name] = body[f.name] === 'on' || body[f.name] === 'true';
      continue;
    }

    // Everything else arrives as text. Trim stray spaces. (Arrays can arrive if a field is repeated; reject them.)
    const raw = body[f.name];
    const text = typeof raw === 'string' ? raw.trim() : '';

    // A blank password while editing means "do not change it", so skip it completely.
    if (f.type === 'password' && isEdit && text === '') continue;

    if (text === '') {
      if (f.required) errors[f.name] = `${f.label} is required.`;
      // Text columns keep '' (as before). Number, date and foreign-key columns cannot hold '', so an empty optional one is NULL.
      else values[f.name] = TYPED.has(f.type) ? null : '';
      continue;
    }
    if (f.max && text.length > f.max) { errors[f.name] = `${f.label} must be ${f.max} characters or fewer.`; continue; }
    if (f.min && text.length < f.min) { errors[f.name] = `${f.label} must be at least ${f.min} characters.`; continue; }

    if (f.pattern && !f.pattern.test(text)) { errors[f.name] = f.patternMessage || `${f.label} is not in the right format.`; continue; }

    // Type-specific rules.
    if (f.type === 'number') {
      // Digits with an optional decimal part. Number() alone would also accept "1e9", "0x10" and "Infinity".
      if (!NUMBER_PATTERN.test(text)) { errors[f.name] = `${f.label} must be a number.`; continue; }
      const n = Number(text);
      if (f.minValue !== undefined && n < f.minValue) { errors[f.name] = `${f.label} must be at least ${f.minValue}.`; continue; }
      if (f.maxValue !== undefined && n > f.maxValue) { errors[f.name] = `${f.label} must be ${f.maxValue} or less.`; continue; }
      values[f.name] = text;                              // sent as text: PostgreSQL NUMERIC keeps it exact (no floating-point rounding)
    } else if (f.type === 'date') {
      if (!isRealDate(text)) { errors[f.name] = `${f.label} must be a real date.`; continue; }
      values[f.name] = text;
    } else if (f.type === 'ref') {
      const options = refs[f.name] || [];
      if (!options.some((o) => o.value === text)) { errors[f.name] = `Choose a ${f.label.toLowerCase()} from the list.`; continue; }
      values[f.name] = text;
    } else if (f.type === 'email') {
      if (!EMAIL_PATTERN.test(text)) { errors[f.name] = 'Enter a valid email address.'; continue; }
      values[f.name] = text.toLowerCase();               // store emails lowercase so logins are not case-sensitive
    } else if (f.type === 'url') {
      if (!isWebUrl(text)) { errors[f.name] = 'Enter a web address that starts with http:// or https://'; continue; }
      values[f.name] = text;
    } else if (f.type === 'select') {
      if (!f.options.includes(text)) { errors[f.name] = `Choose one of the ${f.label.toLowerCase()} options.`; continue; }
      values[f.name] = text;
    } else {
      values[f.name] = text;                              // text, textarea, password
    }
  }
  return { values, errors };
}

/** The values to show in a blank "Add" form: each field's default (or empty). */
function blankValues(fields) {
  const out = {};
  for (const f of fields) out[f.name] = f.defaultValue !== undefined ? f.defaultValue : (f.type === 'checkbox' || f.type === 'stamp' ? false : '');
  return out;
}

module.exports = { validateForm, blankValues, isWebUrl, isRealDate, EMAIL_PATTERN };
