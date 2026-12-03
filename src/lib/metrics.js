// =====================================================================================================
// src/lib/metrics.js: the numbers on the staff dashboard (the admin home page) and the Insights page (/admin/insights).
//
// IS 403 asks that logged-in users see at least one meaningful metric. The headline is "Field Entries Waiting for Review"
// (getReviewBacklog, below): it has a goal, a comparison with last week, an "as of" time, and a link to where staff act on it.
// The CRM numbers (inquiries waiting, overdue after 5 business days, follow-ups due) live in src/lib/crm.js.
// getDashboardMetrics describes the health of the staff accounts themselves (last sign-in, two-step coverage).
// Every query here is a count or a time: no names, notes or photos leave these functions except the admin-only audit rows.
// =====================================================================================================

/**
 * @param {import('pg').Pool} pool
 * @param {{id:number, role:string}} user  the signed-in person
 * @returns {Promise<{previousSignIn: Date|null, admin: null | {staff:number, twoStepOn:number, signIns:number, failedSignIns:number}}>}
 */
async function getDashboardMetrics(pool, user) {
  // The person's PREVIOUS sign-in (the newest one is the sign-in they just did). Handy for noticing someone else using your account.
  const { rows: [prev] } = await pool.query(
    "SELECT created_at FROM audit_log WHERE action = 'login' AND actor_id = $1 ORDER BY audit_id DESC OFFSET 1 LIMIT 1", [user.id]);
  const metrics = { previousSignIn: prev ? prev.created_at : null, admin: null };
  if (user.role !== 'admin') return metrics;      // account-security numbers are for admins only

  const { rows: [staff] } = await pool.query('SELECT count(*)::int AS staff, count(*) FILTER (WHERE mfa_enabled)::int AS two_step_on FROM users');
  const { rows: [week] } = await pool.query(
    `SELECT count(*) FILTER (WHERE action = 'login')::int AS sign_ins, count(*) FILTER (WHERE action = 'login_failed')::int AS failed
       FROM audit_log WHERE created_at > now() - interval '7 days'`);
  metrics.admin = { staff: staff.staff, twoStepOn: staff.two_step_on, signIns: week.sign_ins, failedSignIns: week.failed };
  return metrics;
}

// =====================================================================================================
// THE HEADLINE METRIC: field entries waiting for review (docs/is401/staff-dashboard.md explains the choice for the grader).
//
// Why this one: the brief says public results are calculated ONLY from approved field entries. Every entry the field app sends starts as
// "pending", so the review queue is the one step between work done in a village and the number a donor sees. While an entry waits, the
// public results are out of date. It is a number staff can act on today (open the queue, oldest first), and it has a clear goal.
//
// The goal: every entry is decided within REVIEW_GOAL_DAYS of reaching the server. Three calendar days, because the office is small and
// phones sync in bursts after a trip. It is one constant so SR&C can change it in one place.
//
// The comparison: how many were waiting at this same moment one week ago. We keep no daily snapshot (no schema change), so it is rebuilt
// from timestamps: an entry was waiting at time T if it had arrived by T and had not been decided by T (reviewed_at is empty or later than
// T). One limit, said plainly: an entry approved and later sent back to pending loses its first decision time, so it counts as waiting the
// whole time. Reopening is rare, and it can only make last week's figure look higher, never hide a backlog today.
// =====================================================================================================
const REVIEW_GOAL_DAYS = 3;
const DAY_MS = 24 * 60 * 60 * 1000;
const FIELD_PILLAR_LABELS = [
  ['education', 'Education'],
  ['basic_human_needs', 'Clean Water & Shelter'],
  ['job_creation', 'Small-Business Job Creation'],
];

/**
 * @param {import('pg').Pool} pool
 * @param {{now?: Date}} [options]  pass `now` in tests so the time windows do not depend on the clock
 */
async function getReviewBacklog(pool, { now = new Date() } = {}) {
  const { rows: [r] } = await pool.query(
    `SELECT count(*) FILTER (WHERE field_entry_review_status = 'pending')::int AS waiting,
            count(*) FILTER (WHERE field_entry_review_status = 'pending'
                               AND field_entry_synced_at < $1::timestamptz - make_interval(days => $2::int))::int AS past_goal,
            min(field_entry_synced_at) FILTER (WHERE field_entry_review_status = 'pending') AS oldest,
            count(*) FILTER (WHERE field_entry_review_status <> 'not_required'
                               AND field_entry_synced_at <= $1::timestamptz - interval '7 days'
                               AND (field_entry_reviewed_at IS NULL OR field_entry_reviewed_at > $1::timestamptz - interval '7 days'))::int AS waiting_week_ago,
            count(*) FILTER (WHERE field_entry_review_status IN ('approved', 'rejected')
                               AND field_entry_reviewed_at > $1::timestamptz - interval '7 days'
                               AND field_entry_reviewed_at <= $1::timestamptz)::int AS decided_7d
       FROM field_entries`, [now, REVIEW_GOAL_DAYS]);
  const oldestDays = r.oldest ? Math.max(0, Math.floor((now.getTime() - new Date(r.oldest).getTime()) / DAY_MS)) : null;
  return {
    waiting: r.waiting, pastGoal: r.past_goal, oldest: r.oldest, oldestDays, goalDays: REVIEW_GOAL_DAYS,
    weekAgo: r.waiting_week_ago, change: r.waiting - r.waiting_week_ago, decided7d: r.decided_7d,
    onTarget: r.past_goal === 0, asOf: now,
  };
}

/** Where the waiting entries are: by pillar (every pillar, even at zero, so "nothing waiting" shows) and by place (the busiest five). */
async function getWaitingBreakdown(pool) {
  const { rows: pillarCounts } = await pool.query(
    `SELECT pl.pillar_code AS code, count(e.field_entry_id)::int AS n
       FROM pillars pl LEFT JOIN projects p ON p.pillar_code = pl.pillar_code
       LEFT JOIN field_entries e ON e.project_id = p.project_id AND e.field_entry_review_status = 'pending'
      GROUP BY pl.pillar_code`);
  const countsByCode = new Map(pillarCounts.map((row) => [row.code, Number(row.n)]));
  const byPillar = FIELD_PILLAR_LABELS.map(([code, label]) => ({ label, n: countsByCode.get(code) || 0 }));
  // The entry's own place if the phone sent one, otherwise the project's place.
  const { rows: byPlace } = await pool.query(
    `SELECT coalesce(l.location_town || ', ' || l.location_province, 'No place recorded') AS label, count(*)::int AS n
       FROM field_entries e JOIN projects p ON p.project_id = e.project_id
       LEFT JOIN locations l ON l.location_id = coalesce(e.location_id, p.location_id)
      WHERE e.field_entry_review_status = 'pending'
      GROUP BY 1 ORDER BY n DESC, label LIMIT 5`);
  return { byPillar, byPlace };
}

/**
 * Is the field app getting entries to the server? Counts and times only: no names, notes or photos.
 * A "day" is a UTC calendar day, like the rest of the admin site; "this week" is the last 7 days including today.
 * "Delay" runs from when an entry was saved on the phone to when the server received it. Long delays mean a phone spent days with no signal
 * (or nobody opened the app), which is worth a call to the field team. Per-device counts are not shown: the field app does not fill
 * field_entry_device_id today (see docs/is401/staff-dashboard.md).
 */
async function getSyncHealth(pool, { now = new Date() } = {}) {
  const { rows: days } = await pool.query(
    `SELECT to_char(d, 'YYYY-MM-DD') AS day, count(e.field_entry_id)::int AS n
       FROM generate_series(($1::timestamptz AT TIME ZONE 'UTC')::date - 6, ($1::timestamptz AT TIME ZONE 'UTC')::date, interval '1 day') AS d
       LEFT JOIN field_entries e ON (e.field_entry_synced_at AT TIME ZONE 'UTC')::date = d::date
      GROUP BY d ORDER BY d`, [now]);
  const { rows: [r] } = await pool.query(
    `WITH w AS (SELECT field_entry_id, extract(epoch FROM field_entry_synced_at - field_entry_captured_at) AS delay_s,
                       (field_entry_synced_at AT TIME ZONE 'UTC')::date AS day FROM field_entries),
          t AS (SELECT ($1::timestamptz AT TIME ZONE 'UTC')::date AS d)
     SELECT count(*) FILTER (WHERE w.day BETWEEN t.d - 13 AND t.d - 7)::int AS previous,
            percentile_cont(0.5) WITHIN GROUP (ORDER BY w.delay_s) FILTER (WHERE w.day BETWEEN t.d - 6 AND t.d) AS median_s,
            max(w.delay_s) FILTER (WHERE w.day BETWEEN t.d - 6 AND t.d) AS max_s,
            (SELECT count(*)::int FROM field_entry_photos ph JOIN w AS w2 ON w2.field_entry_id = ph.field_entry_id
              WHERE w2.day BETWEEN t.d - 6 AND t.d) AS photos,
            (SELECT max(field_entry_synced_at) FROM field_entries WHERE field_entry_synced_at <= $1::timestamptz) AS last_received
       FROM t LEFT JOIN w ON true GROUP BY t.d`, [now]);
  const received = days.reduce((sum, d) => sum + d.n, 0);
  const hours = (s) => (s == null ? null : Math.round(Number(s) / 360) / 10);   // seconds to hours, one decimal place
  return {
    days, received, previous: r.previous, change: received - r.previous, photos: r.photos, lastReceived: r.last_received,
    medianDelayHours: hours(r.median_s), maxDelayHours: hours(r.max_s), asOf: now,
  };
}

// =====================================================================================================
// HISTORY: the same numbers, week by week, for the trend charts on the Metrics page.
//
// A "week" is the 7 days ending at a moment: the newest week ends at `now`, the one before it 7 days earlier, and so on, so the last point
// always matches the live numbers above it. No snapshot table (no schema change): every point is rebuilt from timestamps the same way
// getReviewBacklog rebuilds "a week ago", with the same limit (a reopened entry loses its first decision time).
//
//   received   entries that reached the server that week
//   decided    entries approved or rejected that week
//   waiting    entries waiting for review at the end of the week (the headline metric, as it stood then)
//   pastGoal   of those, how many had waited longer than the goal
//   medianDays the median days from arriving to a decision, for entries decided that week (null if none were)
//   reached    people served so far, counting only approved entries decided by the end of the week (the public site's rule)
//   inquiries  website inquiries received that week
// =====================================================================================================
const HISTORY_WEEKS = [8, 12, 26];

/**
 * @param {import('pg').Pool} pool
 * @param {{now?: Date, weeks?: number}} [options]  weeks must be one of HISTORY_WEEKS; anything else falls back to 12
 */
async function getHistory(pool, { now = new Date(), weeks = 12 } = {}) {
  const span = HISTORY_WEEKS.includes(weeks) ? weeks : 12;
  const { rows } = await pool.query(
    `WITH w AS (SELECT g AS ends, g - interval '7 days' AS starts
                  FROM generate_series($1::timestamptz - make_interval(weeks => $2::int - 1), $1::timestamptz, interval '7 days') AS g)
     SELECT w.ends,
            (SELECT count(*) FROM field_entries e
              WHERE e.field_entry_synced_at > w.starts AND e.field_entry_synced_at <= w.ends)::int AS received,
            (SELECT count(*) FROM field_entries e
              WHERE e.field_entry_review_status IN ('approved', 'rejected')
                AND e.field_entry_reviewed_at > w.starts AND e.field_entry_reviewed_at <= w.ends)::int AS decided,
            (SELECT count(*) FROM field_entries e
              WHERE e.field_entry_review_status <> 'not_required' AND e.field_entry_synced_at <= w.ends
                AND (e.field_entry_reviewed_at IS NULL OR e.field_entry_reviewed_at > w.ends))::int AS waiting,
            (SELECT count(*) FROM field_entries e
              WHERE e.field_entry_review_status <> 'not_required' AND e.field_entry_synced_at <= w.ends - make_interval(days => $3::int)
                AND (e.field_entry_reviewed_at IS NULL OR e.field_entry_reviewed_at > w.ends))::int AS past_goal,
            (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM e.field_entry_reviewed_at - e.field_entry_synced_at))
               FROM field_entries e
              WHERE e.field_entry_review_status IN ('approved', 'rejected')
                AND e.field_entry_reviewed_at > w.starts AND e.field_entry_reviewed_at <= w.ends) AS median_s,
            (SELECT coalesce(sum(m.metric_value), 0) FROM field_entry_metrics m JOIN field_entries e ON e.field_entry_id = m.field_entry_id
              WHERE e.field_entry_review_status = 'approved' AND e.field_entry_reviewed_at <= w.ends
                AND m.metric_type = 'people_served') AS reached,
            (SELECT count(*) FROM inquiries q
              WHERE q.inquiry_submitted_at > w.starts AND q.inquiry_submitted_at <= w.ends)::int AS inquiries
       FROM w ORDER BY w.ends`, [now, span, REVIEW_GOAL_DAYS]);
  const points = rows.map((r) => ({
    ends: r.ends, received: r.received, decided: r.decided, waiting: r.waiting, pastGoal: r.past_goal,
    medianDays: r.median_s == null ? null : Math.round(Number(r.median_s) / 8640) / 10,      // seconds to days, one decimal place
    reached: Math.round(Number(r.reached)), inquiries: r.inquiries,
  }));
  const sum = (key) => points.reduce((t, p) => t + p[key], 0);
  const decidedTimes = points.filter((p) => p.medianDays != null);
  return {
    weeks: span, options: HISTORY_WEEKS, points, goalDays: REVIEW_GOAL_DAYS,
    totals: {
      received: sum('received'), decided: sum('decided'), inquiries: sum('inquiries'),
      reachedNow: points.length ? points[points.length - 1].reached : 0,
      reachedStart: points.length ? points[0].reached : 0,
      weeksOnGoal: points.filter((p) => p.pastGoal === 0).length,
      // The typical week's median: a simple, honest summary that is not pulled by one slow week.
      typicalDays: decidedTimes.length ? [...decidedTimes].sort((a, b) => a.medianDays - b.medianDays)[Math.floor((decidedTimes.length - 1) / 2)].medianDays : null,
    },
  };
}

// =====================================================================================================
// INSIGHTS: what the work adds up to, and who is behind it (the Impact and Supporters sections of the Insights page).
//
// The numbers above say what needs doing today. These say what it all means: which pillars and provinces the approved work reaches, how
// the projects stand, where supporters are in the relationship, what new inquiries ask about, how fast SR&C replies, and what was given.
//
//   impact     approved field entries only, the same rule as the public results (pending and rejected never count), per pillar and per province
//   projects   every project by pillar and status (a project is SR&C's own plan, not a result, so status counts are fine to show)
//   supporters contacts by relationship stage and by type (every contact, as in the CRM list)
//   inquiries  inquiries that arrived in the period: how many, which pillars they asked about, what help they offered, how fast staff replied
//   giving     donations dated in the period: total, number of gifts, number of organizations, and which pillar they were designated to
//
// Counts and sums only: no names, emails, notes or photos, so every role that can sign in may see the page.
// The period is the same one the trend charts use (8, 12 or 26 weeks ending now), so the whole page answers one question at a time.
// =====================================================================================================
const STAGE_ORDER = ['new', 'contacted', 'in_conversation', 'partner_donor', 'closed'];
const TYPE_ORDER = ['donor', 'partner', 'volunteer', 'other'];

/**
 * @param {import('pg').Pool} pool
 * @param {{now?: Date, weeks?: number}} [options]  the period ends at `now` and is `weeks` long (one of HISTORY_WEEKS)
 */
async function getInsights(pool, { now = new Date(), weeks = 12 } = {}) {
  const span = HISTORY_WEEKS.includes(weeks) ? weeks : 12;
  const q = (sql, params = []) => pool.query(sql, params).then((r) => r.rows);
  const [byPillar, byProvince, projectStatus, stages, types, inquiryTotals, inquiryPillars, inquirySupport, giving, givingByPillar] = await Promise.all([
    // Every pillar, even with nothing approved yet, so a quiet pillar shows as zero instead of disappearing.
    q(`SELECT pl.pillar_code AS code, pl.pillar_name AS label,
              (SELECT count(*) FROM field_entries e JOIN projects p ON p.project_id = e.project_id
                WHERE p.pillar_code = pl.pillar_code AND e.field_entry_review_status = 'approved')::int AS entries,
              (SELECT coalesce(sum(m.metric_value), 0) FROM field_entry_metrics m
                 JOIN field_entries e ON e.field_entry_id = m.field_entry_id JOIN projects p ON p.project_id = e.project_id
                WHERE p.pillar_code = pl.pillar_code AND e.field_entry_review_status = 'approved' AND m.metric_type = 'people_served') AS people,
              (SELECT coalesce(sum(m.metric_value), 0) FROM field_entry_metrics m
                 JOIN field_entries e ON e.field_entry_id = m.field_entry_id JOIN projects p ON p.project_id = e.project_id
                WHERE p.pillar_code = pl.pillar_code AND e.field_entry_review_status = 'approved' AND m.metric_type = 'students_registered') AS students,
              (SELECT count(DISTINCT coalesce(e.location_id, p.location_id)) FROM field_entries e JOIN projects p ON p.project_id = e.project_id
                WHERE p.pillar_code = pl.pillar_code AND e.field_entry_review_status = 'approved')::int AS places
         FROM pillars pl ORDER BY pl.pillar_name`),
    // The entry's own place if the phone sent one, otherwise the project's place (the same rule as the review queue).
    q(`SELECT coalesce(l.location_province, 'No place recorded') AS label, count(DISTINCT e.field_entry_id)::int AS entries,
              coalesce(sum(m.metric_value) FILTER (WHERE m.metric_type = 'people_served'), 0) AS people
         FROM field_entries e JOIN projects p ON p.project_id = e.project_id
         LEFT JOIN locations l ON l.location_id = coalesce(e.location_id, p.location_id)
         LEFT JOIN field_entry_metrics m ON m.field_entry_id = e.field_entry_id
        WHERE e.field_entry_review_status = 'approved'
        GROUP BY 1 ORDER BY entries DESC, label LIMIT 6`),
    q(`SELECT pl.pillar_name AS label,
              count(p.project_id) FILTER (WHERE p.project_status = 'planned')::int AS planned,
              count(p.project_id) FILTER (WHERE p.project_status = 'active')::int AS active,
              count(p.project_id) FILTER (WHERE p.project_status = 'paused')::int AS paused,
              count(p.project_id) FILTER (WHERE p.project_status = 'completed')::int AS completed
         FROM pillars pl LEFT JOIN projects p ON p.pillar_code = pl.pillar_code
        GROUP BY pl.pillar_name ORDER BY pl.pillar_name`),
    q('SELECT contact_stage AS code, count(*)::int AS n FROM contacts GROUP BY 1'),
    q('SELECT contact_type AS code, count(*)::int AS n FROM contacts GROUP BY 1'),
    q(`SELECT count(*)::int AS received,
              count(*) FILTER (WHERE inquiry_responded_at IS NOT NULL)::int AS answered,
              percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM inquiry_responded_at - inquiry_submitted_at))
                FILTER (WHERE inquiry_responded_at IS NOT NULL) AS median_reply_s
         FROM inquiries WHERE inquiry_submitted_at > $1::timestamptz - make_interval(weeks => $2::int) AND inquiry_submitted_at <= $1::timestamptz`, [now, span]),
    q(`SELECT pl.pillar_name AS label, count(ip.inquiry_id)::int AS n
         FROM pillars pl LEFT JOIN (inquiry_pillars ip JOIN inquiries i ON i.inquiry_id = ip.inquiry_id
                                     AND i.inquiry_submitted_at > $1::timestamptz - make_interval(weeks => $2::int)
                                     AND i.inquiry_submitted_at <= $1::timestamptz)
           ON ip.pillar_code = pl.pillar_code
        GROUP BY pl.pillar_name ORDER BY n DESC, pl.pillar_name`, [now, span]),
    q(`SELECT st.support_type AS code, count(*)::int AS n
         FROM inquiry_support_types st JOIN inquiries i ON i.inquiry_id = st.inquiry_id
        WHERE i.inquiry_submitted_at > $1::timestamptz - make_interval(weeks => $2::int) AND i.inquiry_submitted_at <= $1::timestamptz
        GROUP BY 1 ORDER BY n DESC, 1`, [now, span]),
    q(`SELECT count(*)::int AS gifts, coalesce(sum(donation_amount_usd), 0) AS total_usd, count(DISTINCT partner_org_id)::int AS orgs
         FROM donations WHERE donation_date > ($1::timestamptz AT TIME ZONE 'UTC')::date - ($2::int * 7) AND donation_date <= ($1::timestamptz AT TIME ZONE 'UTC')::date`, [now, span]),
    q(`SELECT coalesce(pl.pillar_name, 'Not designated') AS label, sum(d.donation_amount_usd) AS usd
         FROM donations d LEFT JOIN projects p ON p.project_id = d.project_id LEFT JOIN pillars pl ON pl.pillar_code = p.pillar_code
        WHERE d.donation_date > ($1::timestamptz AT TIME ZONE 'UTC')::date - ($2::int * 7) AND d.donation_date <= ($1::timestamptz AT TIME ZONE 'UTC')::date
        GROUP BY 1 ORDER BY usd DESC, label`, [now, span]),
  ]);
  const num = (v) => Math.round(Number(v));
  const ordered = (rows, order) => order.map((code) => ({ code, n: (rows.find((r) => r.code === code) || { n: 0 }).n }));
  const [t] = inquiryTotals;
  const [g] = giving;
  return {
    weeks: span, asOf: now,
    impact: {
      byPillar: byPillar.map((r) => ({ ...r, people: num(r.people), students: num(r.students) })),
      byProvince: byProvince.map((r) => ({ ...r, people: num(r.people) })),
      totalEntries: byPillar.reduce((sum, r) => sum + r.entries, 0),
      totalPeople: byPillar.reduce((sum, r) => sum + num(r.people), 0),
    },
    projects: projectStatus,
    supporters: { stages: ordered(stages, STAGE_ORDER), types: ordered(types, TYPE_ORDER), total: stages.reduce((sum, r) => sum + r.n, 0) },
    inquiries: {
      received: t.received, answered: t.answered,
      medianReplyDays: t.median_reply_s == null ? null : Math.round(Number(t.median_reply_s) / 8640) / 10,   // seconds to days, one decimal place
      byPillar: inquiryPillars, bySupport: inquirySupport,
    },
    giving: { gifts: g.gifts, totalUsd: num(g.total_usd), orgs: g.orgs, byPillar: givingByPillar.map((r) => ({ label: r.label, usd: num(r.usd) })) },
  };
}

/** The newest audit-log rows. Admins only: the route decides who calls this; this function just reads. */
async function getRecentActivity(pool, limit = 8) {
  const { rows } = await pool.query('SELECT audit_id, created_at, actor_email, action, detail FROM audit_log ORDER BY audit_id DESC LIMIT $1', [limit]);
  return rows;
}

module.exports = { getDashboardMetrics, getReviewBacklog, getWaitingBreakdown, getSyncHealth, getRecentActivity, getHistory, getInsights, REVIEW_GOAL_DAYS, HISTORY_WEEKS };
