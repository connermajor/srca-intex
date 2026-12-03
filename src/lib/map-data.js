// =====================================================================================================
// src/lib/map-data.js: the data behind the public "Where We Work" map (/where-we-work and GET /api/map).
//
// THE RULES this file enforces (from the brief and the privacy policy):
//   1. Every number is CALCULATED from APPROVED field entries, never typed in. Pending, rejected and "not_required"
//      entries never count. The result carries an "as of" date.
//   2. A photo is shown only when its entry is approved AND consent was recorded on that entry. (A child also needs a
//      guardian's consent, which the field_entries CHECK constraint already guarantees whenever a child is included.)
//   3. No personal information leaves this file: no consent names, no student, no staff names, no device, no single GPS reading
//      of the phone. Entry NOTES are left out too: they are free text written in the field and can contain a name
//      ("Guardian paid half"), and approving an entry checks that it is accurate, not that its notes are fit to publish.
//   4. THE CARDS are projects, one per project with approved work at a place on the map: a cover photo from one of its approved entries
//      (consent rules as in 2), the project's public description (written for the public on the Projects form), and its numbers, which
//      are calculated from its approved entries. Single entries are never shown: they only change a project's numbers. Dates are months.
//
// A "site" (a pin) is a row in `locations` (a town or village) with AT LEAST ONE APPROVED ENTRY. A project typed into the admin
// with no approved work does not make a pin: the map is proof of work done, not a plan. An entry's place is its own
// location_id, otherwise its project's location. Entries whose project has no place have no town to name, so they are left off.
//
// WHERE THE PIN GOES: the town's saved position (staff set it in /admin/projects) when there is one. Otherwise, for a place first
// added from a phone, the AVERAGE of its approved entries' phone GPS readings, using only readings accurate to GPS_MAX_ERROR_M,
// rounded to 2 decimal places (about 1 km) so the pin marks the village, never a house. A single entry's GPS is never sent out.
// =====================================================================================================
const { PILLARS } = require('./content');

// Pillar codes in the database -> the public page for that pillar (slug and words in content.js).
const PILLAR_SLUG = { education: 'education', basic_human_needs: 'clean-water-and-shelter', job_creation: 'jobs' };
const PILLAR_INFO = Object.fromEntries(Object.entries(PILLAR_SLUG).map(([code, slug]) => {
  const p = PILLARS.find((x) => x.slug === slug);
  return [code, { code, slug, name: p.title, summary: p.summary, icon: p.icon }];   // icon: a name in src/lib/icons.js
}));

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
  employees: 'Employees',
  hours: 'Hours worked',
  monthly_revenue: 'Monthly revenue (SBD)',
};
const metricLabel = (code) => METRIC_LABEL[code] || code.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

// Business figures describe the business NOW (how many employees, this month's revenue), so a project shows the value from its LATEST approved
// entry that reported it, not a sum over months. Every other number (people served, homes repaired) is added up over all approved entries.
const LATEST_METRICS = ['employees', 'hours', 'monthly_revenue'];
// The most photos one project sends to the page for the viewer: the page stays small on a slow phone connection.
const MAX_PHOTOS = 12;

const GPS_MAX_ERROR_M = 500;   // a phone reading less accurate than this is not used to place a pin
const GPS_DECIMALS = 2;        // 0.01 degree is about 1.1 km: enough to find the village, not the household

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
  // Every approved entry with the place it counts toward. Used by the site and project queries below.
  const OK = `
    ok AS (
      SELECT fe.field_entry_id, fe.field_entry_date, fe.field_entry_reviewed_at, fe.field_entry_latitude, fe.field_entry_longitude,
             fe.field_entry_gps_accuracy_m, fe.project_id, p.project_name, p.pillar_code, p.project_status,
             coalesce(fe.location_id, p.location_id) AS location_id
        FROM field_entries fe JOIN projects p ON p.project_id = fe.project_id
       WHERE ${APPROVED})`;

  // Sites: places with approved entries and a position (the town's saved one, else the rounded average of good phone readings).
  const sitesQ = pool.query(`
    WITH ${OK},
    gps AS (
      SELECT location_id, round(avg(field_entry_latitude), ${GPS_DECIMALS}) AS lat, round(avg(field_entry_longitude), ${GPS_DECIMALS}) AS lng
        FROM ok
       WHERE field_entry_latitude IS NOT NULL AND field_entry_longitude IS NOT NULL
         AND field_entry_gps_accuracy_m IS NOT NULL AND field_entry_gps_accuracy_m <= ${GPS_MAX_ERROR_M}
       GROUP BY location_id),
    sites AS (
      SELECT l.location_id, l.location_town, l.location_province,
             CASE WHEN l.location_latitude IS NOT NULL AND l.location_longitude IS NOT NULL THEN l.location_latitude  ELSE g.lat END AS lat,
             CASE WHEN l.location_latitude IS NOT NULL AND l.location_longitude IS NOT NULL THEN l.location_longitude ELSE g.lng END AS lng,
             count(*)::int AS entry_count, max(ok.field_entry_date) AS latest_entry
        FROM ok JOIN locations l ON l.location_id = ok.location_id
        LEFT JOIN gps g ON g.location_id = l.location_id
       GROUP BY l.location_id, g.lat, g.lng)
    SELECT location_id, location_town, location_province, lat::float8 AS lat, lng::float8 AS lng, entry_count, latest_entry
      FROM sites WHERE lat IS NOT NULL AND lng IS NOT NULL
     ORDER BY location_province, location_town`);

  // The cards: each project with approved work, where its latest approved entry was, how much work, and its photos: the ones the
  // public may see (approved, consent recorded, a guardian's consent for a child), newest first, at most MAX_PHOTOS. The first is the
  // card's cover; the photo viewer swipes through the rest. No note, no consent names, no staff, no GPS.
  const cardsQ = pool.query(`
    WITH ${OK},
    pics AS (
      SELECT fe.project_id, count(*)::int AS n,
             (array_agg(ph.photo_id ORDER BY fe.field_entry_date DESC, fe.field_entry_id DESC, ph.photo_id))[1:$1] AS photo_ids
        FROM field_entry_photos ph JOIN field_entries fe ON fe.field_entry_id = ph.field_entry_id
       WHERE ${PHOTO_OK} GROUP BY fe.project_id)
    SELECT p.project_id, p.project_name, p.pillar_code, p.project_status, p.project_public_description,
           (array_agg(ok.location_id ORDER BY ok.field_entry_date DESC, ok.field_entry_id DESC))[1] AS location_id,
           count(*)::int AS entry_count, max(ok.field_entry_date) AS latest_entry, pics.photo_ids, coalesce(pics.n, 0) AS photo_count
      FROM ok JOIN projects p ON p.project_id = ok.project_id
      LEFT JOIN pics ON pics.project_id = p.project_id
     WHERE ok.location_id IS NOT NULL
     GROUP BY p.project_id, pics.photo_ids, pics.n
     ORDER BY max(ok.field_entry_date) DESC, p.project_name`, [MAX_PHOTOS]);

  // Each project's numbers over its approved entries: a sum, or for business figures the latest value (LATEST_METRICS).
  const metricsQ = pool.query(`
    SELECT fe.project_id, m.metric_type,
           CASE WHEN m.metric_type = ANY($1) THEN (array_agg(m.metric_value ORDER BY fe.field_entry_date DESC, fe.field_entry_id DESC))[1]
                ELSE sum(m.metric_value) END::float8 AS value
      FROM field_entry_metrics m JOIN field_entries fe ON fe.field_entry_id = m.field_entry_id
     WHERE ${APPROVED}
     GROUP BY fe.project_id, m.metric_type
     ORDER BY fe.project_id, m.metric_type`, [LATEST_METRICS]);

  // "As of": the latest approval behind these numbers. With no approval time recorded, the moment this was calculated (never an entry's
  // own date: that would publish the exact day of a visit, which the cards deliberately round to the month).
  const asOfQ = pool.query(`SELECT max(fe.field_entry_reviewed_at) AS as_of FROM field_entries fe WHERE ${APPROVED}`);

  const [sites, cards, metrics, asOfRow] = await Promise.all([sitesQ, cardsQ, metricsQ, asOfQ]);
  const asOf = asOfRow.rows[0].as_of;
  const statsOf = (projectId) => metrics.rows.filter((m) => m.project_id === projectId)
    .map((m) => ({ type: m.metric_type, label: metricLabel(m.metric_type), value: m.value, latest: LATEST_METRICS.includes(m.metric_type) }));

  const out = sites.rows.map((s) => ({
    id: s.location_id,
    slug: `site-${s.location_id}`,
    name: s.location_town,
    province: s.location_province,
    lat: s.lat,
    lng: s.lng,
    entryCount: s.entry_count,
    latestMonth: s.latest_entry ? isoDate(s.latest_entry).slice(0, 7) : null,   // the month only, like the cards
  }));
  const placed = new Map(out.map((x) => [x.id, x]));

  // Only projects at a pinned place: a card always has a place on the map to go to.
  const projects = cards.rows.filter((r) => placed.has(r.location_id)).map((r) => {
    const site = placed.get(r.location_id);
    const photos = (r.photo_ids || []).map((id) => ({ id, url: photoUrl(id) }));
    return {
      id: r.project_id,
      slug: `project-${r.project_id}`,
      name: r.project_name,
      pillar: r.pillar_code,
      status: r.project_status,
      description: r.project_public_description || null,
      siteId: site.id,
      place: site.name,
      province: site.province,
      entryCount: r.entry_count,
      latestMonth: isoDate(r.latest_entry).slice(0, 7),
      photo: photos[0] || null,       // the cover
      photos,                         // newest first, for the photo viewer
      photoCount: r.photo_count,      // every shared photo, even past MAX_PHOTOS
      metrics: statsOf(r.project_id),
    };
  });

  // Each place: its projects' pillars and names, and its numbers (the sum of its projects' numbers).
  for (const site of out) {
    const here = projects.filter((p) => p.siteId === site.id);
    site.pillars = [...new Set(here.map((p) => p.pillar))].filter((c) => PILLAR_INFO[c]);
    site.projects = here.map((p) => ({ id: p.id, name: p.name, pillar: p.pillar, status: p.status }));
    const totals = new Map();
    for (const m of here.flatMap((p) => p.metrics)) {
      const t = totals.get(m.type) || { ...m, value: 0 };
      t.value += m.value; totals.set(m.type, t);
    }
    site.metrics = [...totals.values()].sort((a, b) => a.type.localeCompare(b.type));
  }

  return {
    // "As of" is the latest approval behind these numbers; they change the moment a reviewer approves another entry.
    asOf: (asOf || new Date()).toISOString(),
    calculatedAt: new Date().toISOString(),
    source: 'Approved SR&C field entries',
    pillars: Object.values(PILLAR_INFO),
    sites: out,
    projects,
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
