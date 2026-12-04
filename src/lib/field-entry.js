// =====================================================================================================
// src/lib/field-entry.js: checks an entry sent by the field app, and photos sent with it.
//
// The phone already checks all of this to be helpful. The server checks AGAIN because the phone is not trusted: anyone can send any request to
// this address. So: every value is checked for type and range, names that go into the database come from our own lists, and "who recorded it"
// comes from the sign-in, never from what the phone says.
//
//   validateEntry(body, now)  ->  { ok: true, value }  or  { ok: false, error: 'a sentence a person can read' }
//   checkPhoto(bytes)         ->  null when fine, or { status, error }
// =====================================================================================================
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ENTRY_TYPES = ['visit', 'people_served', 'business_metrics', 'story'];
const PILLARS = ['education', 'basic_human_needs', 'job_creation'];

// The number boxes each entry type has on the phone (public/field/app.js METRICS_BY_TYPE). Every one is required for its type, nothing else is allowed.
const METRICS_BY_TYPE = { visit: [], people_served: ['people_served'], business_metrics: ['employees', 'hours', 'monthly_revenue'], story: [] };
const METRIC_MAX = { people_served: 1_000_000, employees: 100_000, hours: 1_000_000, monthly_revenue: 1_000_000_000 };
const MAX_PHOTOS_PER_ENTRY = 20;
const MAX_PHOTO_BYTES = 1_048_576;      // 1 MB: the same cap as the database column and the brief's in-country limit
const DAY_MS = 24 * 60 * 60 * 1000;

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const bad = (error) => ({ ok: false, error });
const number = (v) => typeof v === 'number' && Number.isFinite(v);

/** A calendar date like 2026-12-01 that really exists (so 2026-02-31 is refused). */
function realDate(text) {
  if (typeof text !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const d = new Date(`${text}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== text ? null : d;
}

function validateEntry(body, now = new Date()) {
  if (!isObject(body)) return bad('Send the entry as a JSON object.');

  const clientId = typeof body.client_id === 'string' && UUID.test(body.client_id) ? body.client_id.toLowerCase() : null;
  if (!clientId) return bad('The entry has no valid client_id.');

  // "project:12" or "business:3". Both name a project: SR&C's own businesses are projects in the job_creation pillar (docs/is402).
  const target = typeof body.target === 'string' ? body.target.match(/^(project|business):(\d{1,9})$/) : null;
  if (!target) return bad('Choose the project or business.');
  const projectId = Number(target[2]);

  // The pillar is optional and never stored: the entry's pillar is its project's pillar (projects.pillar_code). The phone stopped asking for it
  // on 2026-12-03; entries saved offline before then still carry one, so a value that IS sent must still be a real pillar.
  if (body.pillar != null && body.pillar !== '' && !PILLARS.includes(body.pillar)) return bad('Choose the pillar.');
  if (!ENTRY_TYPES.includes(body.entry_type)) return bad('Choose the entry type.');
  const type = body.entry_type;

  const date = realDate(body.entry_date);
  if (!date) return bad('Enter the date as year-month-day, for example 2026-12-01.');
  if (date.getTime() > now.getTime() + 2 * DAY_MS) return bad('The date is in the future.');
  if (date.getUTCFullYear() < 2020) return bad('The date is too long ago.');

  const capturedAt = typeof body.recorded_at === 'string' ? new Date(body.recorded_at) : null;
  if (!capturedAt || Number.isNaN(capturedAt.getTime())) return bad('The entry has no valid recorded_at time.');
  if (capturedAt.getTime() > now.getTime() + 2 * DAY_MS) return bad('The recorded time is in the future.');

  // Location is optional (the phone may have no signal for GPS). When it is there, it has to make sense.
  let location = null;
  if (body.location != null && body.location_missing !== true) {
    const l = body.location;
    if (!isObject(l) || !number(l.lat) || !number(l.lng) || l.lat < -90 || l.lat > 90 || l.lng < -180 || l.lng > 180) return bad('The location is not a real latitude and longitude.');
    if (l.accuracy != null && (!number(l.accuracy) || l.accuracy < 0 || l.accuracy > 1_000_000)) return bad('The location accuracy is not a sensible number.');
    location = { lat: l.lat, lng: l.lng, accuracy: l.accuracy ?? null };
  }

  // Numbers: exactly the boxes this type has, each a whole-or-decimal number from 0 up to a generous ceiling.
  const metrics = isObject(body.metrics) ? body.metrics : (body.metrics == null ? {} : null);
  if (!metrics) return bad('The numbers are not in the expected shape.');
  const wanted = METRICS_BY_TYPE[type];
  for (const name of Object.keys(metrics)) if (!wanted.includes(name)) return bad(`"${name}" is not a number this kind of entry has.`);
  const cleanMetrics = {};
  for (const name of wanted) {
    const v = metrics[name];
    if (!number(v) || v < 0) return bad(`Enter a number for ${name.replaceAll('_', ' ')}.`);
    if (v > METRIC_MAX[name]) return bad(`${name.replaceAll('_', ' ')} is larger than we accept. Check for an extra zero.`);
    cleanMetrics[name] = Math.round(v * 100) / 100;
  }

  const note = body.note == null ? '' : body.note;
  if (typeof note !== 'string' || note.length > 5000) return bad('The note must be text of up to 5,000 characters.');

  const photoCount = body.photo_count == null ? 0 : body.photo_count;
  if (!Number.isInteger(photoCount) || photoCount < 0 || photoCount > MAX_PHOTOS_PER_ENTRY) return bad(`An entry can have 0 to ${MAX_PHOTOS_PER_ENTRY} photos.`);

  // Consent (the brief): photos or a story need recorded consent with names; a child also needs a guardian's consent.
  const c = body.consent == null ? {} : body.consent;
  if (!isObject(c)) return bad('The consent section is not in the expected shape.');
  const recorded = c.recorded === true, includesChild = c.includes_child === true, guardian = c.guardian_consent === true;
  const names = typeof c.names === 'string' ? c.names.trim() : '';
  if (names.length > 300) return bad('The consent names are too long (300 characters at most).');
  const needsConsent = photoCount > 0 || type === 'story';
  if (needsConsent && !recorded) return bad('Photos and stories need consent. Tick the consent box and write who gave it.');
  if (recorded && !names) return bad('Write the names of the people who gave consent.');
  if (includesChild && !guardian) return bad('A photo or story of a child needs a guardian’s consent.');

  return {
    ok: true,
    value: {
      clientId, projectId, type, entryDate: body.entry_date, capturedAt: capturedAt.toISOString(), location, locationMissing: location === null,
      metrics: cleanMetrics, note: note.trim(), photoCount,
      consent: { recorded, names: recorded ? names : null, includesChild, guardian },
    },
  };
}

/**
 * A project or business added from the field app. Deliberately small: a name, a pillar, and optionally the town and province.
 * No map position and no status: new ones are always "planned" and office staff finish them in the admin Projects screen.
 * (A Small-Business Job Creation project is what the app calls a business.)
 */
function validateNewProject(body) {
  if (!isObject(body)) return bad('Send the project as a JSON object.');
  const oneLine = (v) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim() : '');
  const name = oneLine(body.name);
  if (name.length < 2) return bad('Enter the name of the project or business (at least 2 letters).');
  if (name.length > 160) return bad('The name can be at most 160 characters.');
  if (!PILLARS.includes(body.pillar)) return bad('Choose the pillar.');
  const town = oneLine(body.town), province = oneLine(body.province);
  if (town.length > 80 || province.length > 80) return bad('The town and province can each be at most 80 characters.');
  if ((town && !province) || (province && !town)) return bad('Enter both the town and the province, or leave both blank.');
  return { ok: true, value: { name, pillar: body.pillar, place: town ? { town, province } : null } };
}

/** Is this really a small JPEG? (The phone says image/jpeg; we look at the first bytes instead of believing it.) */
function checkPhoto(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length === 0) return { status: 415, error: 'Send the photo as a JPEG (Content-Type: image/jpeg).' };
  if (bytes.length > MAX_PHOTO_BYTES) return { status: 413, error: 'That photo is larger than 1 MB. The app shrinks photos before sending; try again from the app.' };
  if (!(bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)) return { status: 415, error: 'That file is not a JPEG photo.' };
  return null;
}

module.exports = { validateEntry, validateNewProject, checkPhoto, UUID, ENTRY_TYPES, PILLARS, MAX_PHOTOS_PER_ENTRY, MAX_PHOTO_BYTES };
