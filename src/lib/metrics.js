// =====================================================================================================
// src/lib/metrics.js: the numbers on the staff dashboard (the admin home page).
//
// IS 403 asks that logged-in users see at least one meaningful metric. Today's metrics describe the health of the staff
// accounts themselves, because that is the data that exists. As the case data arrives, ADD to this file (do not rewrite it):
//   "Inquiries Waiting for a Reply", "Field Entries Waiting for Review", "Inquiries With No Response After 5 Days".
// Each metric is just one SQL count; the dashboard template prints whatever it is given.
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

module.exports = { getDashboardMetrics };
