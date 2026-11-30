// =====================================================================================================
// src/lib/results.js: the headline results shown on the public site.
//
// THE RULE (from the client): results on the public site must be CALCULATED from data staff record, never typed into a
// page. So pages never contain these numbers; they call getHeadlineResults() and print what it returns, with its "as of" date.
//
// Today (no field-entries table yet) this returns a BASELINE: the totals SRCA gave the student teams in its kickoff briefing
// ("SR&C program data, November 2026"), clearly dated and attributed. When the field entries table exists, replace the body
// with a SQL query over APPROVED entries (and add the baseline as the first imported entries so the totals still add up).
// The shape of the returned object stays the same, so no page changes.
// =====================================================================================================

const BASELINE = {
  asOf: '2026-11-30',
  asOfLabel: 'November 2026',
  source: 'SRCA program data shared at the November 2026 kickoff',
  items: [
    { key: 'wash_stations', value: 105, label: 'Water and sanitation stations built', detail: 'Each has a water tank, toilet, shower and sink, serving more than 450 people' },
    { key: 'children_in_school', value: 977, label: 'Children and youth in school', detail: 'Helped with school fees from nursery through Form 7' },
    { key: 'local_team', value: 110, label: 'Local team members', detail: 'Employed in the Solomon Islands' },
    { key: 'food_support', value: 65, label: 'Widows and single mothers', detail: 'Receiving food support' },
    { key: 'microloans', value: 600, plus: true, label: 'Microloans provided', detail: 'To help members start small businesses' },
  ],
};

/**
 * @param {import('pg').Pool} [pool]  unused for now; will run the query over approved field entries
 * @returns {Promise<{asOf: string, asOfLabel: string, source: string, items: Array<{key:string, value:number, plus?:boolean, label:string, detail:string}>}>}
 */
async function getHeadlineResults(pool) { // eslint-disable-line no-unused-vars
  return BASELINE;
}

module.exports = { getHeadlineResults };
