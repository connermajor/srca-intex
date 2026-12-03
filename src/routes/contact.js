// =====================================================================================================
// src/routes/contact.js: the public Get Involved page (the ways to help) and its inquiry form.
//
//   GET  /get-involved          the page: ways to help, named contacts, Messenger, and the inquiry form.
//                               ?type=give|partner|volunteer|question pre-selects the first question (the "way to help" cards link here)
//   POST /get-involved          receive the form (the order of the steps below matters; docs/inquiry-and-email.md explains each)
//   GET  /get-involved/thanks   what a visitor sees afterwards (the form answers with a redirect, so a refresh never sends it twice)
//   /contact, /contact/thanks   the page's old address: 301 (GET) or 308 (POST, which keeps the form body) to the new one,
//                               so old links, bookmarks and a form left open across the rename keep working
//
// The file keeps its old name (contact.js) so the many links to it from docs/ stay right; the page itself is "Get Involved".
// There is deliberately NO donation here: SR&C told us visitors who want to give or partner go through this inquiry form and the CRM.
//
// PRIVACY PROMISES THIS FILE KEEPS (docs/privacy-policy.md):
//   * The visitor's IP address is never saved with the inquiry. The only use of it is an in-memory rate limit that is gone when the server
//     restarts. The audit entry for a new inquiry is written WITHOUT an address on purpose.
//   * No cookie is given to someone just reading or filling in the form (no session is created), which is why this form is not protected by
//     the session-based CSRF token like the staff forms. Its protection is the signed, time-limited form token, the hidden trap field,
//     the per-address limit, and the fact that the only thing a forged submission can do is create one more inquiry.
//   * Consent to be contacted is required. Nothing is saved without it (validateInquiry, and again inside saveInquiry).
// =====================================================================================================
const express = require('express');
const {
  INQUIRY_TYPES, PILLARS, SUPPORT_TYPES, GIVING_RANGES, LOCATIONS, INVOLVEMENT_TYPES, INVOLVEMENT_ABOUT, GIVING_FREQUENCIES, ORG_TYPES, GROUP_KINDS, VOLUNTEER_HELP,
  codes, labelOf, validateInquiry, answerLines, composeMessage, issueFormToken, checkSpam, HONEYPOT_FIELD, TOKEN_FIELD,
} = require('../lib/inquiry');
const { saveInquiry } = require('../lib/crm');
const { suggestForNewInquiry } = require('../lib/crm-triage');
const { autoReply, staffNotification } = require('../lib/email-templates');
const { audit } = require('../lib/audit');
const { CONTACT_PEOPLE, MESSENGER_URL, WAYS_TO_HELP, GET_INVOLVED_PHOTOS, photoBySlug } = require('../lib/content');
const { getHeadlineResults } = require('../lib/results');

// An audit entry with NO address and no signed-in person: the visitor is anonymous, and the privacy policy says we do not keep their address.
const ANONYMOUS = { session: {}, ip: '' };
const LISTS = { INVOLVEMENT_TYPES, PILLARS, SUPPORT_TYPES, GIVING_RANGES, GIVING_FREQUENCIES, ORG_TYPES, GROUP_KINDS, VOLUNTEER_HELP, LOCATIONS };
const PAGE = '/get-involved';
const THANKS = '/get-involved/thanks';

/**
 * @param triage  the AI triage helper (createApp passes src/lib/triage.js bound to its env; tests pass a fake). Optional: without it the
 *                suggestion is made later, when staff first open the contact in the CRM.
 */
function contactRoutes(pool, { env = process.env, mailer = null, limiter, triage = null }) {
  const router = express.Router();
  const secret = env.SESSION_SECRET || 'development-only';
  const siteUrl = (env.SITE_URL || '').replace(/\/+$/, '');          // used in emails only; never taken from the visitor's request

  // What every rendering of the page needs. `state` holds the visitor's earlier answers and any errors.
  // The headline results are the same ones the home page shows (with their as-of date): seeing what support has already done is
  // the best reason to trust a new ask.
  const page = async (req, res, state = {}, status = 200) => {
    res.set('Cache-Control', 'no-store');                              // a form page with a token in it should not be reused from a cache
    const source = validateInquiry({ source_page: state.source_page ?? req.query.from }).values.source_page;
    const values = state.values || {};
    // A "way to help" card links here with ?type=..., which only pre-selects the first answer. Unknown values are ignored.
    if (!values.involvement && typeof req.query.type === 'string' && codes(INVOLVEMENT_TYPES).includes(req.query.type)) values.involvement = req.query.type;
    return res.status(status).render('contact', {
      title: 'Get Involved',
      people: CONTACT_PEOPLE, messengerUrl: MESSENGER_URL, lists: LISTS, results: await getHeadlineResults(pool),
      ways: WAYS_TO_HELP.map((w) => ({ ...w, photo: photoBySlug(w.photo) })),
      photos: Object.fromEntries(GET_INVOLVED_PHOTOS.map((ph) => [ph.slug, ph])),
      values, errors: state.errors || {}, notice: state.notice || null,
      formToken: issueFormToken(secret), sourcePage: source, honeypot: HONEYPOT_FIELD, tokenField: TOKEN_FIELD,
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

  router.get(THANKS, (req, res) => {
    res.set('Cache-Control', 'no-store').render('contact-thanks', { title: 'Thank You' });
  });

  router.post(PAGE, async (req, res) => {
    const body = req.body || {};

    // 1) Spam first. A bot gets the same friendly "thank you" and nothing is saved, so it cannot learn what gave it away.
    const spam = checkSpam(body, secret);
    if (!spam.ok && spam.reason !== 'expired') return res.redirect(303, THANKS);
    if (!spam.ok) {                                                    // a real person who left the page open for a day: ask them to send it again
      const { values } = validateInquiry(body);
      return page(req, res, { values, notice: 'This page was open for a long time. Please check your message and send it again.' });
    }

    // 2) A limit per address, kept in memory only. Each attempt counts, so a person correcting a mistake still has several tries.
    const key = String(req.ip || 'unknown');
    if (limiter.blocked(key)) {
      const { values } = validateInquiry(body);
      res.set('Retry-After', '3600');
      return page(req, res, { values, source_page: values.source_page, notice: 'Too many messages were sent from this connection in the last hour. Please try again later.' }, 429);
    }
    limiter.fail(key);

    // 3) Check everything again on the server (the browser's checks and hiding are a convenience, never the protection).
    //    Which questions are required depends on the first answer; answers to the other types' questions are ignored.
    const { values, errors } = validateInquiry(body);
    if (Object.keys(errors).length) return page(req, res, { values, errors, source_page: values.source_page }, 422);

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
    try {
      // The visitor sees exactly what was stored: their words and their answers.
      await mailer.send({ to: values.email, ...autoReply({ name: values.name, typeLabel: INVOLVEMENT_ABOUT[values.involvement] || 'your inquiry',
        message: composeMessage(values), replyToEmail: env.EMAIL_REPLY_TO, logoUrl }) });
    } catch (err) { await failed('the reply to the visitor', err); }
    try {
      // Who is told: an address set for this (INQUIRY_NOTIFY_EMAIL), otherwise every admin. A person, not a mailbox nobody reads.
      const recipients = env.INQUIRY_NOTIFY_EMAIL ? env.INQUIRY_NOTIFY_EMAIL.split(',').map((e) => e.trim()).filter(Boolean)
        : (await pool.query("SELECT user_email FROM users WHERE user_role = 'admin' ORDER BY user_id")).rows.map((r) => r.user_email);
      if (!recipients.length) throw new Error('nobody to notify');
      const label = (list, items) => items.map((c) => labelOf(list, c)).join(', ');
      await mailer.send({ to: recipients, ...staffNotification({
        inquiry: { typeLabel: staffTypeLabel(values), name: values.name, email: values.email, phone: values.phone, organization_role: values.organization_role, country_state: values.country_state,
          pillarsLabel: label(PILLARS, values.pillars), supportLabel: label(SUPPORT_TYPES, values.support_types),
          givingLabel: values.giving_range ? labelOf(GIVING_RANGES, values.giving_range) : '', university_program: values.university_program,
          answers: answerLines(values), message: values.message || '(No message. The answers above are everything they sent.)' },
        adminUrl: siteUrl ? `${siteUrl}/admin/crm/${contactId}` : undefined, logoUrl }) });
    } catch (err) { await failed('the note to staff', err); }
  }

  return router;
}

module.exports = { contactRoutes };
