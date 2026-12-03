// =====================================================================================================
// src/lib/project-form.js: checks what a staff member typed into the Projects form (pure code: no database, no web server).
//
// A "project" is something the field team visits and reports on. SR&C's own businesses (the café, the farm) are projects in the
// job_creation pillar (docs/is402/data-model.md). Each project may have a PLACE (a town and province, with an optional map position):
// the form takes the town and province as text, and the route reuses the existing place of that name or creates it.
//
//   validateProject(body)  ->  { values, errors }   values.place is null, or { town, province, latitude, longitude } (position may be null)
// =====================================================================================================
const PILLAR_OPTIONS = [['education', 'Education'], ['basic_human_needs', 'Clean Water & Shelter'], ['job_creation', 'Small-Business Job Creation']];
const STATUS_OPTIONS = [['planned', 'Planned'], ['active', 'Active'], ['paused', 'Paused'], ['completed', 'Completed']];
const LIMITS = { name: 160, town: 80, province: 80, description: 400 };
const { checkPublicText } = require('./public-text');

const oneLine = (v) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim() : '');

/** A calendar date like 2026-12-01 that really exists, or null. */
function realDate(text) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const d = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === text ? d : null;
}

/** A plain decimal like -9.4333 or 1500.50 (no exponent, no thousands commas), or null. */
const decimal = (text) => (/^-?\d{1,12}(\.\d{1,6})?$/.test(text) ? Number(text) : null);

function validateProject(body = {}) {
  const errors = {};
  const values = {};

  values.project_name = oneLine(body.project_name);
  if (!values.project_name) errors.project_name = 'Project Name is required.';
  else if (values.project_name.length > LIMITS.name) errors.project_name = `Project Name must be ${LIMITS.name} characters or fewer.`;

  values.pillar_code = oneLine(body.pillar_code);
  if (!PILLAR_OPTIONS.some(([c]) => c === values.pillar_code)) errors.pillar_code = 'Choose a pillar.';

  values.project_status = oneLine(body.project_status);
  if (!STATUS_OPTIONS.some(([c]) => c === values.project_status)) errors.project_status = 'Choose a status.';

  const start = oneLine(body.project_start_date);
  values.project_start_date = null;
  if (start) { if (realDate(start)) values.project_start_date = start; else errors.project_start_date = 'Enter the date as year-month-day, for example 2026-12-01, or leave it blank.'; }

  const budgetText = oneLine(body.project_budget_usd).replace(/^\$/, '');
  values.project_budget_usd = null;
  if (budgetText) {
    const n = decimal(budgetText);
    if (n === null || n < 0 || n > 9_999_999_999) errors.project_budget_usd = 'Enter the budget as a plain number in US dollars, for example 2500.50, or leave it blank.';
    else values.project_budget_usd = Math.round(n * 100) / 100;
  }

  // A sentence or two for the project's card on the public map. Public text: no contact details (src/lib/public-text.js).
  const description = checkPublicText(body.project_public_description, { max: LIMITS.description, label: 'Public Description' });
  values.project_public_description = description.ok ? description.value : String(body.project_public_description || '');
  if (!description.ok) errors.project_public_description = description.error;

  // The place. Town and province go together; the map position is optional but latitude and longitude go together.
  const town = oneLine(body.location_town), province = oneLine(body.location_province);
  const latText = oneLine(body.location_latitude), lngText = oneLine(body.location_longitude);
  values.place = null;
  if (town || province || latText || lngText) {
    if (!town) errors.location_town = 'Enter the town (or village) for this place, or clear the whole place.';
    else if (town.length > LIMITS.town) errors.location_town = `Town must be ${LIMITS.town} characters or fewer.`;
    if (!province) errors.location_province = 'Enter the province for this place.';
    else if (province.length > LIMITS.province) errors.location_province = `Province must be ${LIMITS.province} characters or fewer.`;

    let latitude = null, longitude = null;
    if (latText || lngText) {
      latitude = decimal(latText); longitude = decimal(lngText);
      if (!latText || latitude === null || latitude < -90 || latitude > 90) errors.location_latitude = 'Latitude is a number from -90 to 90 (the Solomon Islands are about -6 to -12). Give both latitude and longitude, or neither.';
      if (!lngText || longitude === null || longitude < -180 || longitude > 180) errors.location_longitude = 'Longitude is a number from -180 to 180 (the Solomon Islands are about 155 to 170). Give both latitude and longitude, or neither.';
    }
    if (!errors.location_town && !errors.location_province && !errors.location_latitude && !errors.location_longitude) values.place = { town, province, latitude, longitude };
  }
  return { values, errors };
}

module.exports = { validateProject, PILLAR_OPTIONS, STATUS_OPTIONS, LIMITS };
