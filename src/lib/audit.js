// =====================================================================================================
// src/lib/audit.js: writes one row to the audit log ("who did what, when, from where").
// The brief asks for an audit log of who changed or exported what. Call audit(pool, req, 'action', 'detail') from
// any route. The actor is whoever is signed in (or mid sign-in). A failure to log is reported but never breaks the page.
// =====================================================================================================
async function audit(pool, req, action, detail = '', actor = null) {
  const who = actor || (req.session && (req.session.user || req.session.pending)) || {};
  try {
    await pool.query(
      'INSERT INTO audit_log (actor_id, actor_email, action, detail, ip) VALUES ($1, $2, $3, $4, $5)',
      [who.id ?? null, who.email ?? null, String(action).slice(0, 60), String(detail).slice(0, 500), String(req.ip || '').slice(0, 64)]);
  } catch (err) {
    console.error('Could not write the audit log:', err.message);
  }
}

module.exports = { audit };
