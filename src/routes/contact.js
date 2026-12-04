// =====================================================================================================
// src/routes/contact.js: the public Get Involved page (the ways to help) and its inquiry form.
//
//   GET  /get-involved          the page: ways to help and the inquiry form, in two steps:
//                               step 1 shows six buttons (GET_INVOLVED_PATHS in inquiry.js); each is a plain link to ?path=...
//                               step 2 (?path=donor|organization|charity|university|volunteer|question) shows ONLY that path's form.
//                               Plain links and a server-drawn step 2 mean it works the same without JavaScript, and nobody can
//                               start typing before choosing. The old ?type=give|volunteer|question still opens the matching path.
//   POST /get-involved          receive the form (the order of the steps below matters; docs/inquiry-and-email.md explains each)
//   GET  /get-involved/form     just the form card (step 1, or ?path=... step 2), which get-involved.js swaps in without a new page
//   GET  /get-involved/thanks   what a visitor sees afterwards (the form answers with a redirect, so a refresh never sends it twice)
//   /contact, /contact/thanks   the page's old address: 301 (GET) or 308 (POST, which keeps the form body) to the new one,
//                               so old links, bookmarks and a form left open across the rename keep working.
//                               (A separate Contact page was tried and removed: Get Involved's "Ask a Question" path covers it.)
//
// The file keeps its old name (contact.js) so the many links to it from docs/ stay right; the page itself is "Get Involved".
// There is deliberately NO donation here: SR&C told us visitors who want to give or partner go through this inquiry form and the CRM.
//
// PRIVACY PROMISES THIS FILE KEEPS (docs/privacy-policy.md):
//   * The visitor's IP address is never saved with the inquiry. The only use of it is the rate limit (5 an hour), which every server shares
//     through PostgreSQL but which stores only an HMAC of the address (never the address) and deletes it after the hour
//     (src/lib/rate-limit.js). The audit entries for a new inquiry, and for one caught as spam, are written WITHOUT an address on purpose.
//   * No cookie is given to someone just reading or filling in the form (no session is created), which is why this form is not protected by
//     the session-based CSRF token like the staff forms. Its protection is the signed, time-limited form token, the hidden trap field,
//     the 3-second minimum, the link and length checks (checkSpam in src/lib/inquiry.js), the per-address limit, and the fact that the
//     only thing a forged submission can do is create one more inquiry.
//   * Consent to be contacted is required. Nothing is saved without it (validateInquiry, and again inside saveInquiry).
// =====================================================================================================
const express = require('express');
const {
  INQUIRY_TYPES, PILLARS, SUPPORT_TYPES, GIVING_RANGES, LOCATIONS, INVOLVEMENT_TYPES, INVOLVEMENT_ABOUT, GIVING_FREQUENCIES, ORG_TYPES, GROUP_KINDS, VOLUNTEER_HELP,
  GET_INVOLVED_PATHS, pathByCode, applyPath, pathFromValues,
  labelOf, validateInquiry, answerLines, composeMessage, issueFormToken, checkSpam, HONEYPOT_FIELD, TOKEN_FIELD,
} = require('../lib/inquiry');
const { saveInquiry } = require('../lib/crm');
const { suggestForNewInquiry } = require('../lib/crm-triage');
const { autoReply, staffNotification } = require('../lib/email-templates');
const { audit } = require('../lib/audit');
const { WAYS_TO_HELP, GET_INVOLVED_PHOTOS, photoBySlug } = require('../lib/content');
const { getHeadlineResults } = require('../lib/results');

// An audit entry with NO address and no signed-in person: the visitor is anonymous, and the privacy policy says we do not keep their address.
const ANONYMOUS = { session: {}, ip: '' };
const LISTS = { INVOLVEMENT_TYPES, PILLARS, SUPPORT_TYPES, GIVING_RANGES, GIVING_FREQUENCIES, ORG_TYPES, GROUP_KINDS, VOLUNTEER_HELP, LOCATIONS };
const PAGE = '/get-involved';
const THANKS = '/get-involved/thanks';

/**
 * @param limit   (onLimit) => middleware: the shared per-address limit from createApp.js (src/lib/rate-limit.js). Optional, so a test can build
 *                the routes alone; createApp always passes it.
 * @param triage  the AI triage helper (createApp passes src/lib/triage.js bound to its env; tests pass a fake). Optional: without it the
 *                suggestion is made later, when staff first open the contact in the CRM.
 */
function contactRoutes(pool, { env = process.env, mailer = null, limit = null, triage = null }) {
  const router = express.Router();
  const secret = env.SESSION_SECRET || 'development-only';
  const siteUrl = (env.SITE_URL || '').replace(/\/+$/, '');          // used in emails only; never taken from the visitor's request

  // What the form card needs (views/partials/gi-form.ejs), on the page and on its own. `state` holds earlier answers and any errors.
  const formLocals = (req, state = {}) => {
    const source = validateInquiry({ source_page: state.source_page ?? req.query.from }).values.source_page;
    const values = state.values || {};
    // Which step to draw. Step 2 needs a path: the one just posted, else ?path=, else an old ?type= link, else whatever the answers
    // already sent imply (a form sent back with mistakes). Unknown values are ignored and step 1 is shown.
    // (?type=partner is left out: it cannot say which of the two partner buttons fits, so that visitor chooses on step 1.)
    const legacyType = typeof req.query.type === 'string' && ['give', 'volunteer', 'question'].includes(req.query.type) ? req.query.type : '';
    const path = state.path || pathByCode(typeof req.query.path === 'string' ? req.query.path : '')
      || pathFromValues(values.involvement ? values : { involvement: legacyType });
    // On step 1 the only mistake that can be shown is "choose one": the other questions are not on the page yet.
    const errors = path ? (state.errors || {}) : (state.errors && state.errors.involvement ? { involvement: state.errors.involvement } : {});
    // Links between the steps keep the page the visitor came from (?from=), which is saved with the inquiry. Null = step 1.
    const fromQ = source !== '/' ? `from=${encodeURIComponent(source)}` : '';
    const giHref = (code) => (code ? `${PAGE}?path=${code}${fromQ ? `&${fromQ}` : ''}` : `${PAGE}${fromQ ? `?${fromQ}` : ''}`) + '#inquiry-form';
    return {
      lists: LISTS, paths: GET_INVOLVED_PATHS, chosenPath: path, giHref,   // step 1's buttons are icon cards (each path's icon), no photos
      values, errors, notice: state.notice || null,
      formToken: issueFormToken(secret), sourcePage: source, honeypot: HONEYPOT_FIELD, tokenField: TOKEN_FIELD,
    };
  };

  // The whole page. The headline results are the same ones the home page shows (with their as-of date): seeing what support has
  // already done is the best reason to trust a new ask.
  const page = async (req, res, state = {}, status = 200) => {
    res.set('Cache-Control', 'no-store');                              // a form page with a token in it should not be reused from a cache
    return res.status(status).render('contact', {
      title: 'Get Involved',
      results: await getHeadlineResults(pool),
      ways: WAYS_TO_HELP.map((w) => ({ ...w, photo: photoBySlug(w.photo) })),
      photos: Object.fromEntries(GET_INVOLVED_PHOTOS.map((ph) => [ph.slug, ph])),
      ...formLocals(req, state),
    });
  };

  // ---- the old address ----
  // 301 for GET: a permanent move, so search engines and bookmarks update. The query string (?from=, ?type=) is carried over.
  const query = (req) => { const i = req.originalUrl.indexOf('?'); return i === -1 ? '' : req.originalUrl.slice(i); };
  router.get('/contact', (req, res) => res.redirect(301, PAGE + query(req)));
  router.get('/contact/thanks', (req, res) => res.redirect(301, THANKS));
  // 308, not 301, for the form: browsers turn a 301 POST into a GET and drop what was typed; a 308 re-sends the same POST.
  router.post('/contact', (req, res) => res.redirect(308, PAGE));

  router.get(PAGE, (req, res) => page(req, res));

  // Just the form card, for get-involved.js: a step-1 button swaps the card in place instead of loading a new page. Same query as the
  // page (?path=, ?from=) and the same rules; only GET, nothing saved, no cookie. Not for search engines (it is a piece of a page).
  router.get(`${PAGE}/form`, (req, res) => {
    res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' }).render('partials/gi-form', formLocals(req));
  });

  router.get(THANKS, (req, res) => {
    res.set('Cache-Control', 'no-store').render('contact-thanks', { title: 'Thank You' });
  });

  // 1) A limit per address (5 an hour), shared by every server. It runs FIRST, so a flood costs one small database write per request and
  //    never reaches the checks, the save or the emails. Each attempt counts, so a person correcting a mistake still has several tries.
  //    A limited visitor gets the form back with everything they typed and a plain explanation (429, with Retry-After).
  const limited = (req, res) => {
    const { path, body } = applyPath(req.body || {});
    const { values } = validateInquiry(body);
    return page(req, res, { values, path, source_page: values.source_page, notice: 'Too many messages were sent from this connection in the last hour. Your message has not been sent yet. Please try again later.' }, 429);
  };
  const perAddress = limit ? limit(limited) : (req, res, next) => next();

  router.post(PAGE, perAddress, async (req, res) => {
    // The path (step 1's button) becomes the involvement and any preset answers before anything else looks at the form.
    const { path, body } = applyPath(req.body || {});

    // 2) Spam. A bot gets the same friendly "thank you", nothing is saved and no email is sent, so it cannot learn what gave it away.
    //    One audit line records the reason (never the address), so staff can see how much is being stopped.
    const spam = checkSpam(body, secret);
    if (!spam.ok && spam.reason !== 'expired') {
      await audit(pool, ANONYMOUS, 'inquiry_spam_blocked', `reason: ${spam.reason}`);
      return res.redirect(303, THANKS);
    }
    if (!spam.ok) {                                                    // a real person who left the page open for a day: ask them to send it again
      const { values } = validateInquiry(body);
      return page(req, res, { values, path, notice: 'This page was open for a long time. Please check your message and send it again.' });
    }

    // 3) Check everything again on the server (the browser's checks and hiding are a convenience, never the protection).
    //    Which questions are required depends on the first answer; answers to the other types' questions are ignored.
    const { values, errors } = validateInquiry(body);
    if (Object.keys(errors).length) return page(req, res, { values, errors, path, source_page: values.source_page }, 422);

    // 4 and 5) Save. One transaction: the contact (matched by email, never duplicated, its type from the first answer), the inquiry,
    //          its choices and the consent record.
    const { contactId, inquiryId, created } = await saveInquiry(pool, values);
    await audit(pool, ANONYMOUS, 'inquiry_received', `inquiry ${inquiryId}, contact ${contactId}${created ? ' (new)' : ''}`);

    // 5b) AI triage, started now but NOT awaited: the visitor never waits on the AI (it can take up to 8 seconds, or be down).
    //     It only STORES a suggestion for staff to accept or change; nothing about the inquiry changes. If this instance stops first,
    //     or the call fails, the CRM contact page makes the suggestion when it is opened. The rate limit above also caps AI calls.
    if (triage) {
      suggestForNewInquiry(pool, triage, inquiryId)
        .then((source) => source && audit(pool, ANONYMOUS, 'ai_triage_suggested', `inquiry ${inquiryId}, engine ${source}`))
        .catch((err) => console.error(`[triage] inquiry ${inquiryId}: ${err.message}`));
    }

    // 6) Two emails. The inquiry is already safely saved, so an email problem is recorded for staff and never shown to the visitor.
    await sendEmails({ values, contactId, inquiryId });

    // 7) Answer with a redirect, so pressing refresh never sends the form a second time.
    return res.redirect(303, THANKS);
  });

  /** The type shown to staff: the detailed inquiry type where it says more ("Institutional Funder", "University"), else the plain choice. */
  const staffTypeLabel = (values) => {
    if (values.involvement === 'question') return 'Question';
    if (values.involvement === 'partner' && values.inquiry_type === 'other') return 'Partner Organization';
    return labelOf(INQUIRY_TYPES, values.inquiry_type);
  };

  async function sendEmails({ values, contactId, inquiryId }) {
    const failed = async (what, err) => { console.error(`Inquiry ${inquiryId}: ${what} failed:`, err.message); await audit(pool, ANONYMOUS, 'inquiry_email_failed', `inquiry ${inquiryId}: ${what}`); };
    if (!mailer) return failed('email is not set up', new Error('no mailer'));
    const logoUrl = siteUrl ? `${siteUrl}/img/srca-logo.jpg` : undefined;
    let replyFailed = false;           // so the staff note can say the visitor got no automatic reply
    try {
      // The visitor sees exactly what was stored: their words and their answers.
      await mailer.send({ to: values.email, ...autoReply({ name: values.name, typeLabel: INVOLVEMENT_ABOUT[values.involvement] || 'your inquiry',
        message: composeMessage(values), replyToEmail: env.EMAIL_REPLY_TO, logoUrl }) });
    } catch (err) { replyFailed = true; await failed('the reply to the visitor', err); }
    try {
      // Who is told. The brief: "notify the assigned staff member". If this person is already a contact WITH an owner, that owner is told AND the team address (INQUIRY_NOTIFY_EMAIL, when
      // one is set), so a notice can never vanish into the inbox of someone who is not watching. With no owner: the team address, else every admin. A person, not a mailbox nobody reads.
      const team = env.INQUIRY_NOTIFY_EMAIL ? env.INQUIRY_NOTIFY_EMAIL.split(',').map((e) => e.trim()).filter(Boolean) : [];
      const { rows: [owner] } = await pool.query('SELECT u.user_email FROM contacts c JOIN users u ON u.user_id = c.contact_owner_id WHERE c.contact_id = $1', [contactId]);
      const everyone = owner ? [owner.user_email, ...team] : team.length ? team : (await pool.query("SELECT user_email FROM users WHERE user_role = 'admin' ORDER BY user_id")).rows.map((r) => r.user_email);
      const recipients = everyone.filter((e, i) => everyone.findIndex((x) => x.toLowerCase() === e.toLowerCase()) === i);     // no address twice
      if (!recipients.length) throw new Error('nobody to notify');
      const label = (list, items) => items.map((c) => labelOf(list, c)).join(', ');
      await mailer.send({ to: recipients, ...staffNotification({
        inquiry: { typeLabel: staffTypeLabel(values), name: values.name, email: values.email, phone: values.phone, organization_role: values.organization_role, country_state: values.country_state,
          pillarsLabel: label(PILLARS, values.pillars), supportLabel: label(SUPPORT_TYPES, values.support_types),
          givingLabel: values.giving_range ? labelOf(GIVING_RANGES, values.giving_range) : '', university_program: values.university_program,
          answers: answerLines(values), message: values.message || '(No message. The answers above are everything they sent.)' },
        adminUrl: siteUrl ? `${siteUrl}/admin/crm/${contactId}` : undefined, logoUrl, autoReplyFailed: replyFailed }) });
    } catch (err) { await failed('the note to staff', err); }
  }

  return router;
}

module.exports = { contactRoutes };
