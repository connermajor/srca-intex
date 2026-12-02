// =====================================================================================================
// src/lib/results.js: the headline results shown on the public site.
//
// THE RULE (from the client): results on the public site must be CALCULATED from data staff record, never typed into a
// page. So pages never contain these numbers; they call getHeadlineResults() and print what it returns, with its "as of" date.
//
// There are TWO kinds of number, and the site says which is which:
//
//   1. BASELINE: SR&C's own program totals, as they gave them to the student teams at the November 2026 kickoff ("SR&C program
//      data, November 2026"). They describe work done BEFORE the field app existed (water stations built since 2025, children
//      in school, microloans), and nothing in the field app records those things, so they cannot be calculated here. They stay
//      clearly dated and attributed to SR&C, never presented as something this system measured.
//
//   2. RECORDED: everything the field app has sent since the baseline date AND a reviewer has approved (src/routes/review.js).
//      This is calculated live from the database. Pending and rejected entries never count. The result carries an "as of" date,
//      and it changes the moment a reviewer approves another entry. Heber's public map (src/lib/map-data.js) follows the same rule.
//
// =====================================================================================================

const BASELINE = {
  asOf: '2026-11-30',
  asOfLabel: 'November 2026',
  source: 'SR&C program data shared at the November 2026 kickoff',
  items: [
    { key: 'wash_stations', value: 105, label: 'Water and sanitation stations built', detail: 'Each has a water tank, toilet, shower and sink, serving more than 450 people' },
    { key: 'children_in_school', value: 977, label: 'Children and youth in school', detail: 'Helped with school fees from nursery through Form 7' },
    { key: 'local_team', value: 110, label: 'Local team members', detail: 'Employed in the Solomon Islands' },
    { key: 'food_support', value: 65, label: 'Widows and single mothers', detail: 'Receiving food support' },
    { key: 'microloans', value: 600, plus: true, label: 'Microloans provided', detail: 'To help members start small businesses' },
  ],
};

const longDate = (d) => new Date(d).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

/**
 * What the field team has recorded since the baseline date, counting ONLY approved entries.
 * "Since" is strictly after the baseline's as-of date, so nothing is counted twice (SR&C's totals already include the day itself).
 * @param {import('pg').Pool} pool
 */
async function getRecordedResults(pool) {
  const { rows: [row] } = await pool.query(
    `SELECT count(*)::int AS entries,
            count(*) FILTER (WHERE field_entry_type = 'visit')::int AS visits,
            count(DISTINCT project_id)::int AS projects,
            coalesce((SELECT sum(m.metric_value) FROM field_entry_metrics m
                        JOIN field_entries e ON e.field_entry_id = m.field_entry_id
                       WHERE e.field_entry_review_status = 'approved' AND e.field_entry_date > $1 AND m.metric_type = 'people_served'), 0) AS people_served
       FROM field_entries
      WHERE field_entry_review_status = 'approved' AND field_entry_date > $1`, [BASELINE.asOf]);
  const now = new Date();
  return {
    entries: row.entries, visits: row.visits, projects: row.projects, peopleServed: Math.round(Number(row.people_served)),
    since: BASELINE.asOf, sinceLabel: longDate(BASELINE.asOf), asOf: now.toISOString(), asOfLabel: longDate(now),
    source: 'Approved SR&C field entries',
  };
}

/**
 * @param {import('pg').Pool} [pool]  when given, the result also carries `recorded` (calculated from approved field entries); without it, only the baseline
 * @returns {Promise<{asOf: string, asOfLabel: string, source: string, items: Array<{key:string, value:number, plus?:boolean, label:string, detail:string}>, recorded: null|object}>}
 */
async function getHeadlineResults(pool) {
  return { ...BASELINE, recorded: pool ? await getRecordedResults(pool) : null };
}

module.exports = { getHeadlineResults, getRecordedResults, BASELINE };
