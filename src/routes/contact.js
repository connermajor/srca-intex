// =====================================================================================================
// src/routes/contact.js: the public Contact page and its inquiry form.
//
//   GET  /contact           the page: named contacts, Messenger, and the inquiry form
//   POST /contact           receive the form (the order of the steps below matters; docs/inquiry-and-email.md explains each)
//   GET  /contact/thanks    what a visitor sees afterwards (the form answers with a redirect, so a refresh never sends it twice)
//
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
const { INQUIRY_TYPES, PILLARS, SUPPORT_TYPES, GIVING_RANGES, LOCATIONS, labelOf, validateInquiry, issueFormToken, checkSpam, HONEYPOT_FIELD, TOKEN_FIELD } = require('../lib/inquiry');
const { saveInquiry } = require('../lib/crm');
const { autoReply, staffNotification } = require('../lib/email-templates');
const { audit } = require('../lib/audit');
const { CONTACT_PEOPLE, MESSENGER_URL } = require('../lib/content');

// An audit entry with NO address and no signed-in person: the visitor is anonymous, and the privacy policy says we do not keep their address.
const ANONYMOUS = { session: {}, ip: '' };

function contactRoutes(pool, { env = process.env, mailer = null, limiter }) {
  const router = express.Router();
  const secret = env.SESSION_SECRET || 'development-only';
  const siteUrl = (env.SITE_URL || '').replace(/\/+$/, '');          // used in emails only; never taken from the visitor's request

  // What every rendering of the page needs. `state` holds the visitor's earlier answers and any errors.
  const page = (req, res, state = {}) => {
    res.set('Cache-Control', 'no-store');                              // a form page with a token in it should not be reused from a cache
    const source = validateInquiry({ source_page: state.source_page ?? req.query.from }).values.source_page;
    return res.render('contact', {
      title: 'Contact Us',
      people: CONTACT_PEOPLE, messengerUrl: MESSENGER_URL,
      lists: { INQUIRY_TYPES, PILLARS, SUPPORT_TYPES, GIVING_RANGES, LOCATIONS },
      values: state.values || {}, errors: state.errors || {}, notice: state.notice || null,
      formToken: issueFormToken(secret), sourcePage: source, honeypot: HONEYPOT_FIELD, tokenField: TOKEN_FIELD,
    });
  };

  router.get('/contact', (req, res) => page(req, res));

  router.get('/contact/thanks', (req, res) => {
    res.set('Cache-Control', 'no-store').render('contact-thanks', { title: 'Thank You' });
  });

  router.post('/contact', async (req, res) => {
    const body = req.body || {};

    // 1) Spam first. A bot gets the same friendly "thank you" and nothing is saved, so it cannot learn what gave it away.
    const spam = checkSpam(body, secret);
    if (!spam.ok && spam.reason !== 'expired') return res.redirect(303, '/contact/thanks');
    if (!spam.ok) {                                                    // a real person who left the page open for a day: ask them to send it again
      const { values } = validateInquiry(body);
      return page(req, res, { values, notice: 'This page was open for a long time. Please check your message and send it again.' });
    }

    // 2) A limit per address, kept in memory only. Each attempt counts, so a person correcting a mistake still has several tries.
    const key = String(req.ip || 'unknown');
    if (limiter.blocked(key)) {
      const { values } = validateInquiry(body);
      return res.status(429).set('Retry-After', '3600').render('contact', {
        title: 'Contact Us', people: CONTACT_PEOPLE, messengerUrl: MESSENGER_URL, lists: { INQUIRY_TYPES, PILLARS, SUPPORT_TYPES, GIVING_RANGES, LOCATIONS },
        values, errors: {}, notice: 'Too many messages were sent from this connection in the last hour. Please try again later.',
        formToken: issueFormToken(secret), sourcePage: values.source_page, honeypot: HONEYPOT_FIELD, tokenField: TOKEN_FIELD,
      });
    }
    limiter.fail(key);

    // 3) Check everything again on the server (the browser's checks are a convenience, never the protection).
    const { values, errors } = validateInquiry(body);
    if (Object.keys(errors).length) { res.status(422); return page(req, res, { values, errors, source_page: values.source_page }); }

    // 4 and 5) Save. One transaction: the contact (matched by email, never duplicated), the inquiry, its choices and the consent record.
    const { contactId, inquiryId, created } = await saveInquiry(pool, values);
    await audit(pool, ANONYMOUS, 'inquiry_received', `inquiry ${inquiryId}, contact ${contactId}${created ? ' (new)' : ''}`);

    // 6) Two emails. The inquiry is already safely saved, so an email problem is recorded for staff and never shown to the visitor.
    await sendEmails({ values, contactId, inquiryId });

    // 7) Answer with a redirect, so pressing refresh never sends the form a second time.
    return res.redirect(303, '/contact/thanks');
  });

  async function sendEmails({ values, contactId, inquiryId }) {
    const failed = async (what, err) => { console.error(`Inquiry ${inquiryId}: ${what} failed:`, err.message); await audit(pool, ANONYMOUS, 'inquiry_email_failed', `inquiry ${inquiryId}: ${what}`); };
    if (!mailer) return failed('email is not set up', new Error('no mailer'));
    const logoUrl = siteUrl ? `${siteUrl}/img/srca-logo.jpg` : undefined;
    const typeLabel = labelOf(INQUIRY_TYPES, values.inquiry_type);
    try {
      await mailer.send({ to: values.email, ...autoReply({ name: values.name, typeLabel, message: values.message, replyToEmail: env.EMAIL_REPLY_TO, logoUrl }) });
    } catch (err) { await failed('the reply to the visitor', err); }
    try {
      // Who is told: an address set for this (INQUIRY_NOTIFY_EMAIL), otherwise every admin. A person, not a mailbox nobody reads.
      const recipients = env.INQUIRY_NOTIFY_EMAIL ? env.INQUIRY_NOTIFY_EMAIL.split(',').map((e) => e.trim()).filter(Boolean)
        : (await pool.query("SELECT user_email FROM users WHERE user_role = 'admin' ORDER BY user_id")).rows.map((r) => r.user_email);
      if (!recipients.length) throw new Error('nobody to notify');
      const label = (list, codes) => codes.map((c) => labelOf(list, c)).join(', ');
      await mailer.send({ to: recipients, ...staffNotification({
        inquiry: { typeLabel, name: values.name, email: values.email, phone: values.phone, organization_role: values.organization_role, country_state: values.country_state,
          pillarsLabel: label(PILLARS, values.pillars), supportLabel: label(SUPPORT_TYPES, values.support_types),
          givingLabel: values.giving_range ? labelOf(GIVING_RANGES, values.giving_range) : '', university_program: values.university_program, message: values.message },
        adminUrl: siteUrl ? `${siteUrl}/admin/crm/${contactId}` : undefined, logoUrl }) });
    } catch (err) { await failed('the note to staff', err); }
  }

  return router;
}

module.exports = { contactRoutes };
