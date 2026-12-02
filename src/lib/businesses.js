// =====================================================================================================
// src/lib/businesses.js: the data for the public "Our Businesses" page: one profile per SR&C business.
//
// A "business" is a project in the job_creation pillar (docs/is402/data-model.md): the cafe, the farm, the shave ice pilot. This file only READS; the
// page (a route in src/routes/public.js and a view) is the designer's. What you get for each business:
//
//   { id, slug, name, status, statusLabel, place, startDate, startLabel,
//     employees, hours, monthlyRevenueSbd,        // each is { value, asOf, asOfLabel } from the LATEST approved entry that reported it, or null
//     approvedEntries, lastEntryLabel, photo }    // photo: { url, alt } for a consented photo, or null
//
// THE RULES (same as the public map, src/lib/map-data.js):
//   1. Every figure is CALCULATED from APPROVED field entries, never typed in. Pending and rejected entries never count. Each figure carries its own as-of date.
//   2. Only businesses that are active, paused or completed are listed: a "planned" one (including anything field staff just added from the app and the
//      office has not reviewed yet) stays off the public site until staff set it to Active in the admin Projects screen.
//   3. A photo is offered only when its entry is approved AND has recorded consent (and a guardian's consent when a child is in it). The photo URL re-checks all
//      of that on every request, so un-approving an entry removes the picture at once.
//   4. No names of staff or of the people who gave consent, no GPS readings and no entry notes leave this file.
//
// "Progress toward self-sustaining" (from the brief) is NOT computed here: we have the monthly revenue the business reported, but nothing in the data says
// what its costs are, so any percentage would be invented. The page should show the revenue figure and its date, and say so honestly.
// =====================================================================================================
const { photoUrl } = require('./map-data');

const LISTED = ['active', 'paused', 'completed'];
const STATUS_LABEL = { active: 'Active', paused: 'Paused', completed: 'Completed' };
const longDate = (d) => new Date(d).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const isoDate = (d) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10));
const slugify = (text) => String(text).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);

// One condition, written once: what "may be shown publicly" means for a photo.
const PHOTO_OK = "e.field_entry_review_status = 'approved' AND e.field_entry_consent_recorded AND (NOT e.field_entry_includes_child OR e.field_entry_guardian_consent)";

/**
 * @param {import('pg').Pool} pool
 * @param {{ id?: number }} [options]  pass { id } to get just that business
 * @returns {Promise<Array<object>>}
 */
async function getBusinesses(pool, { id = null } = {}) {
  const where = id === null ? '' : 'AND p.project_id = $2';
  const params = id === null ? [LISTED] : [LISTED, id];
  const { rows: projects } = await pool.query(
    `SELECT p.project_id, p.project_name, p.project_status, p.project_start_date, l.location_town, l.location_province,
            (SELECT count(*)::int FROM field_entries e WHERE e.project_id = p.project_id AND e.field_entry_review_status = 'approved') AS approved_entries,
            (SELECT max(e.field_entry_date) FROM field_entries e WHERE e.project_id = p.project_id AND e.field_entry_review_status = 'approved') AS last_entry
       FROM projects p LEFT JOIN locations l ON l.location_id = p.location_id
      WHERE p.pillar_code = 'job_creation' AND p.project_status = ANY($1) ${where}
      ORDER BY p.project_name`, params);
  if (!projects.length) return [];
  const ids = projects.map((p) => p.project_id);

  // The LATEST approved report of each figure, per business (a monthly figure is a snapshot, not something to add up across months).
  const { rows: latest } = await pool.query(
    `SELECT DISTINCT ON (e.project_id, m.metric_type) e.project_id, m.metric_type, m.metric_value::float8 AS value, e.field_entry_date
       FROM field_entry_metrics m JOIN field_entries e ON e.field_entry_id = m.field_entry_id
      WHERE e.field_entry_review_status = 'approved' AND e.project_id = ANY($1) AND m.metric_type IN ('employees', 'hours', 'monthly_revenue')
      ORDER BY e.project_id, m.metric_type, e.field_entry_date DESC, e.field_entry_id DESC`, [ids]);

  // The newest consented photo per business.
  const { rows: photos } = await pool.query(
    `SELECT DISTINCT ON (e.project_id) e.project_id, ph.photo_id
       FROM field_entry_photos ph JOIN field_entries e ON e.field_entry_id = ph.field_entry_id
      WHERE ${PHOTO_OK} AND e.project_id = ANY($1)
      ORDER BY e.project_id, e.field_entry_date DESC, ph.photo_id DESC`, [ids]);

  const figure = (projectId, metric) => {
    const row = latest.find((r) => r.project_id === projectId && r.metric_type === metric);
    return row ? { value: row.value, asOf: isoDate(row.field_entry_date), asOfLabel: longDate(row.field_entry_date) } : null;
  };
  return projects.map((p) => {
    const photo = photos.find((x) => x.project_id === p.project_id);
    return {
      id: p.project_id, slug: `${p.project_id}-${slugify(p.project_name)}`, name: p.project_name,
      status: p.project_status, statusLabel: STATUS_LABEL[p.project_status],
      place: p.location_town ? { town: p.location_town, province: p.location_province } : null,
      startDate: p.project_start_date ? isoDate(p.project_start_date) : null, startLabel: p.project_start_date ? longDate(p.project_start_date) : null,
      employees: figure(p.project_id, 'employees'), hours: figure(p.project_id, 'hours'), monthlyRevenueSbd: figure(p.project_id, 'monthly_revenue'),
      approvedEntries: p.approved_entries, lastEntryLabel: p.last_entry ? longDate(p.last_entry) : null,
      photo: photo ? { url: photoUrl(photo.photo_id), alt: `${p.project_name}, an SR&C business` } : null,
    };
  });
}

/** One business by its id, or null (also null for a planned business: it is not public yet). */
async function getBusiness(pool, id) {
  return (await getBusinesses(pool, { id }))[0] || null;
}

module.exports = { getBusinesses, getBusiness, slugify };
