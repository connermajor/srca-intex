// =====================================================================================================
// src/lib/validate.js: checks what a person typed into an admin form.
//
// Never trust the browser: even though the form has "required" and "maxlength", anyone can send a
// request by hand. So the server checks every field again here, using the field descriptions from
// tables.js, and returns either clean values or a list of friendly error messages.
// =====================================================================================================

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
 * @returns { values, errors }  values: { column: cleanValue }   errors: { column: "message" }
 */
function validateForm(fields, body, isEdit = false) {
  const values = {};
  const errors = {};

  for (const f of fields) {
    // Checkboxes: an unticked box sends nothing at all, so "missing" means false.
    if (f.type === 'checkbox') {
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
      else values[f.name] = '';
      continue;
    }
    if (f.max && text.length > f.max) { errors[f.name] = `${f.label} must be ${f.max} characters or fewer.`; continue; }
    if (f.min && text.length < f.min) { errors[f.name] = `${f.label} must be at least ${f.min} characters.`; continue; }

    // Type-specific rules.
    if (f.type === 'email') {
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
  for (const f of fields) out[f.name] = f.defaultValue !== undefined ? f.defaultValue : (f.type === 'checkbox' ? false : '');
  return out;
}

module.exports = { validateForm, blankValues, isWebUrl, EMAIL_PATTERN };
