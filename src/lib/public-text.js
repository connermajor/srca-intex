// src/lib/public-text.js: checks text that staff write FOR THE PUBLIC, such as a project's description on the Where We Work map.
// We cannot detect a person's name, so the form asks for none; we CAN refuse the obvious leaks: an email address or a phone number.

/**
 * @param {unknown} input   what was typed
 * @param {{ max: number, label: string }} opts
 * @returns {{ ok: true, value: string|null } | { ok: false, error: string }}  value null means "left blank"
 */
function checkPublicText(input, { max, label }) {
  if (input === undefined || input === null) return { ok: true, value: null };
  if (typeof input !== 'string') return { ok: false, error: `${label} must be text.` };
  const text = input.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!text) return { ok: true, value: null };
  if (text.length > max) return { ok: false, error: `${label} must be ${max} characters or fewer (it has ${text.length}).` };
  if (/\S+@\S+\.\S+/.test(text)) return { ok: false, error: `${label} looks like it has an email address in it. Text shown to the public never includes contact details.` };
  if (/(\+?\d[\d\s-]{5,}\d)/.test(text)) return { ok: false, error: `${label} looks like it has a phone number in it. Text shown to the public never includes contact details.` };
  return { ok: true, value: text };
}

module.exports = { checkPublicText };
