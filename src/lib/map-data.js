// =====================================================================================================
// src/lib/map-data.js: the data behind the public "Where We Work" map (/where-we-work and GET /api/map).
//
// THE RULES this file enforces (from the brief and the privacy policy):
//   1. Every number is CALCULATED from APPROVED field entries, never typed in. Pending, rejected and "not_required"
//      entries never count. The result carries an "as of" date.
//   2. A photo is shown only when its entry is approved AND consent was recorded on that entry. (A child also needs a
//      guardian's consent, which the field_entries CHECK constraint already guarantees whenever a child is included.)
//   3. No personal information leaves this file: no consent names, no student, no staff names, no device, no GPS reading
//      of the phone. Entry NOTES are left out too: they are free text written in the field and can contain a name
//      ("Guardian paid half"), and approving an entry checks that it is accurate, not that its notes are fit to publish.
//      If SR&C wants a public sentence per entry later, it should be a separate, reviewed "public caption" field.
//
// A "site" is a row in `locations` (a town or village) that has latitude and longitude. An entry's place is its own
// location_id when the phone sent one, otherwise its project's location. Sites with no coordinates are left off.
// =====================================================================================================
const { PILLARS } = require('./content');

// Pillar codes in the database -> the public page for that pillar (slug and words in content.js).
const PILLAR_SLUG = { education: 'education', basic_human_needs: 'clean-water-and-shelter', job_creation: 'jobs' };
const PILLAR_INFO = Object.fromEntries(Object.entries(PILLAR_SLUG).map(([code, slug]) => {
  const p = PILLARS.find((x) => x.slug === slug);
  return [code, { code, slug, name: p.title, summary: p.summary, icon: p.icon }];   // icon: a name in src/lib/icons.js
}));

const ENTRY_TYPE_LABEL = { visit: 'Site visit', people_served: 'People served', business_metrics: 'Business figures', story: 'Story' };

// Friendly names for the metric codes the field app sends. Unknown codes fall back to "Words From The Code".
const METRIC_LABEL = {
  people_served: 'People served',
  students_registered: 'Students registered',
  stations_inspected: 'Wash station visits',
  stations_built: 'Wash stations built',
  homes_repaired: 'Homes repaired',
  vendor_sites_scouted: 'Vendor sites scouted',
  jobs_created: 'Jobs created',
  revenue_sbd: 'Revenue (SBD)',
};
const metricLabel = (code) => METRIC_LABEL[code] || code.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

const RECENT_PER_SITE = 3;      // entries shown in a site's panel (each with up to PHOTOS_PER_ENTRY photos)
const PHOTOS_PER_ENTRY = 2;

// One condition, written once, used by every query below: what "may be shown publicly" means.
const APPROVED = "fe.field_entry_review_status = 'approved'";
const PHOTO_OK = `${APPROVED} AND fe.field_entry_consent_recorded AND (NOT fe.field_entry_includes_child OR fe.field_entry_guardian_consent)`;

/** URL a browser uses to fetch one photo. The route re-checks approval and consent, so a guessed id shows nothing. */
const photoUrl = (photoId) => `/where-we-work/photos/${photoId}`;

/**
 * Everything the map page needs, in one object. Four small queries; there are a handful of sites, so no paging.
 * @param {import('pg').Pool} pool
 */
async function getMapData(pool) {
  // Sites: every location with coordinates that has an approved entry or an active/completed project there.
  // (A "planned" project with no approved work yet is not shown: the map is proof of work done, not a plan.)
  const sitesQ = pool.query(`
    WITH entry_place AS (
      SELECT fe.field_entry_id, fe.field_entry_date, p.pillar_code, coalesce(fe.location_id, p.location_id) AS location_id
        FROM field_entries fe JOIN projects p ON p.project_id = fe.project_id
       WHERE ${APPROVED})
    SELECT l.location_id, l.location_town, l.location_province,
           l.location_latitude::float8 AS lat, l.location_longitude::float8 AS lng,
           (SELECT count(*)::int FROM entry_place e WHERE e.location_id = l.location_id) AS entry_count,
           (SELECT max(e.field_entry_date) FROM entry_place e WHERE e.location_id = l.location_id) AS latest_entry
      FROM locations l
     WHERE l.location_latitude IS NOT NULL AND l.location_longitude IS NOT NULL
       AND (EXISTS (SELECT 1 FROM entry_place e WHERE e.location_id = l.location_id)
            OR EXISTS (SELECT 1 FROM projects p WHERE p.location_id = l.location_id AND p.project_status IN ('active', 'completed')))
     ORDER BY l.location_province, l.location_town`);

  // What SR&C does at each site: its projects (active and completed, plus any project with approved entries there).
  const projectsQ = pool.query(`
    SELECT p.project_name, p.pillar_code, p.project_status, p.location_id
      FROM projects p WHERE p.project_status IN ('active', 'completed')
    UNION
    SELECT p.project_name, p.pillar_code, p.project_status, coalesce(fe.location_id, p.location_id)
      FROM projects p JOIN field_entries fe ON fe.project_id = p.project_id WHERE ${APPROVED}
    ORDER BY 1`);

  // Public directory of projects with approved field reports. Keep this separate from the map list above,
  // which also includes active/completed projects so established work can appear before the first report arrives.
  const fieldProjectsQ = pool.query(`
    SELECT p.project_id, p.project_name, p.pillar_code,
           count(DISTINCT fe.field_entry_id)::int AS entry_count,
           max(fe.field_entry_date) AS latest_entry,
           array_agg(DISTINCT nullif(concat_ws(', ', l.location_town, l.location_province), ''))
             FILTER (WHERE l.location_id IS NOT NULL) AS locations
      FROM field_entries fe
      JOIN projects p ON p.project_id = fe.project_id
      LEFT JOIN locations l ON l.location_id = coalesce(fe.location_id, p.location_id)
     WHERE ${APPROVED}
     GROUP BY p.project_id, p.project_name, p.pillar_code
     ORDER BY p.project_name`);

  // Totals per site and metric, over approved entries only.
  const metricsQ = pool.query(`
    SELECT coalesce(fe.location_id, p.location_id) AS location_id, p.pillar_code, m.metric_type, sum(m.metric_value)::float8 AS total
      FROM field_entry_metrics m
      JOIN field_entries fe ON fe.field_entry_id = m.field_entry_id
      JOIN projects p ON p.project_id = fe.project_id
     WHERE ${APPROVED}
     GROUP BY 1, 2, 3
     ORDER BY 1, 2, 3`);

  // The most recent approved entries per site, with ONLY consented photos attached. The entry itself still shows
  // (date, kind of work, pillar) when it has no consented photo: the work happened, we just don't show the picture.
  const recentQ = pool.query(`
    SELECT * FROM (
      SELECT fe.field_entry_id, fe.field_entry_date, fe.field_entry_type, p.pillar_code, p.project_name,
             coalesce(fe.location_id, p.location_id) AS location_id,
             row_number() OVER (PARTITION BY coalesce(fe.location_id, p.location_id)
                                ORDER BY fe.field_entry_date DESC, fe.field_entry_id DESC) AS n,
             coalesce((SELECT array_agg(ph.photo_id ORDER BY ph.photo_id)
                         FROM (SELECT photo_id FROM field_entry_photos x WHERE x.field_entry_id = fe.field_entry_id
                                 AND ${PHOTO_OK} ORDER BY photo_id LIMIT ${PHOTOS_PER_ENTRY}) ph), '{}') AS photo_ids
        FROM field_entries fe JOIN projects p ON p.project_id = fe.project_id
       WHERE ${APPROVED}) r
     WHERE r.n <= ${RECENT_PER_SITE}
     ORDER BY r.location_id, r.n`);

  const [sites, projects, fieldProjects, metrics, recent] = await Promise.all([sitesQ, projectsQ, fieldProjectsQ, metricsQ, recentQ]);

  const out = sites.rows.map((s) => {
    const siteProjects = projects.rows.filter((p) => p.location_id === s.location_id);
    const siteRecent = recent.rows.filter((r) => r.location_id === s.location_id);
    const pillarCodes = [...new Set([...siteProjects.map((p) => p.pillar_code), ...siteRecent.map((r) => r.pillar_code)])]
      .filter((c) => PILLAR_INFO[c]);
    return {
      id: s.location_id,
      slug: `site-${s.location_id}`,
      name: s.location_town,
      province: s.location_province,
      lat: s.lat,
      lng: s.lng,
      pillars: pillarCodes,
      entryCount: s.entry_count,
      latestEntry: s.latest_entry ? isoDate(s.latest_entry) : null,
      projects: siteProjects.map((p) => ({ name: p.project_name, pillar: p.pillar_code, status: p.project_status })),
      metrics: metrics.rows.filter((m) => m.location_id === s.location_id)
        .map((m) => ({ type: m.metric_type, label: metricLabel(m.metric_type), pillar: m.pillar_code, value: m.total })),
      recent: siteRecent.map((r) => ({
        date: isoDate(r.field_entry_date),
        type: r.field_entry_type,
        typeLabel: ENTRY_TYPE_LABEL[r.field_entry_type] || r.field_entry_type,
        pillar: r.pillar_code,
        project: r.project_name,
        photos: r.photo_ids.map((id) => ({ id, url: photoUrl(id) })),
      })),
    };
  });

  return {
    // "As of" is when these counts were calculated. They change the moment a reviewer approves another entry.
    asOf: new Date().toISOString(),
    source: 'Approved SR&C field entries',
    pillars: Object.values(PILLAR_INFO),
    sites: out,
    fieldProjects: fieldProjects.rows.map((p) => ({
      name: p.project_name,
      pillar: p.pillar_code,
      entryCount: p.entry_count,
      latestEntry: p.latest_entry ? isoDate(p.latest_entry) : null,
      locations: (p.locations || []).filter(Boolean),
    })),
  };
}

/**
 * The storage key of one photo, ONLY if the public may see it (approved entry with recorded consent); otherwise null.
 * The photo route calls this on every request, so a photo disappears from the site as soon as its entry is un-approved.
 */
async function getPublicPhotoKey(pool, photoId) {
  const { rows } = await pool.query(`
    SELECT ph.photo_s3_key FROM field_entry_photos ph JOIN field_entries fe ON fe.field_entry_id = ph.field_entry_id
     WHERE ph.photo_id = $1 AND ${PHOTO_OK}`, [photoId]);
  return rows[0] ? rows[0].photo_s3_key : null;
}

// pg returns DATE columns as a JS Date at local midnight; turn it back into the calendar date it was.
function isoDate(d) {
  if (!(d instanceof Date)) return String(d).slice(0, 10);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

module.exports = { getMapData, getPublicPhotoKey, PILLAR_INFO, metricLabel, photoUrl };
