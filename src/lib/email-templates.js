// =====================================================================================================
// src/lib/email-templates.js: the words and the look of the emails the site sends.
//
// Built to the rules in our email style guide for hostile email programs (Outlook strips most modern CSS): table layout, every style
// written inline on the element, 600 pixels wide, system fonts only, no scripts, a hidden "preheader" line for the inbox preview, and
// a plain-text twin of every message (some people and some spam filters want it).
//
// EVERY value that came from a visitor goes through escapeHtml before it enters the HTML. A name like <script> must show as text.
// No images by default (a logo needs an absolute https address; pass logoUrl once the site has its domain).
//
// Honest wording: we only promise what the product does. We "aim to reply within five business days" because the CRM flags
// anything older than that. A person writes every reply; nothing here claims an automatic answer.
// =====================================================================================================
const { escapeHtml } = require('./format');

const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const ORG = 'Solomon Rise & Care Association';

/** Strip line breaks and control characters from anything that goes in a subject line. */
const subjectSafe = (s, max = 120) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

function shell({ preheader, heading, bodyHtml, footerHtml, logoUrl }) {
  const logo = logoUrl
    ? `<img src="${escapeHtml(logoUrl)}" width="180" alt="${escapeHtml(ORG)}" style="display:block;border:0;height:auto;">`
    : `<span style="font-family:Georgia,'Times New Roman',serif;font-size:22px;font-weight:bold;color:#ffffff;">Solomon Rise &amp; Care</span>`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(heading)}</title></head>
<body style="margin:0;padding:0;background-color:#faf7f0;">
<span style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;">${escapeHtml(preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#faf7f0;"><tr><td align="center" style="padding:24px 12px;">
  <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background-color:#ffffff;border:1px solid #e4e0d4;border-radius:8px;">
    <tr><td style="background-color:#12456f;padding:20px 28px;border-radius:8px 8px 0 0;">${logo}</td></tr>
    <tr><td style="padding:28px;font-family:${FONT};font-size:16px;line-height:1.6;color:#1c2530;">
      <h1 style="margin:0 0 16px 0;font-family:Georgia,'Times New Roman',serif;font-size:24px;line-height:1.25;color:#12456f;">${escapeHtml(heading)}</h1>
      ${bodyHtml}
    </td></tr>
    <tr><td style="padding:16px 28px 24px 28px;border-top:1px solid #e4e0d4;font-family:${FONT};font-size:13px;line-height:1.5;color:#4b5563;">${footerHtml}</td></tr>
  </table>
</td></tr></table>
</body></html>`;
}

const p = (html) => `<p style="margin:0 0 14px 0;">${html}</p>`;
// Line breaks become <br> because Outlook ignores the CSS rule white-space:pre-wrap, which ran a visitor's message and answers together in one line.
const quote = (text) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 14px 0;"><tr><td style="background-color:#f2efe6;border-left:4px solid #1b6f72;padding:12px 16px;font-size:15px;color:#3f4854;white-space:pre-wrap;">${escapeHtml(text).replace(/\r?\n/g, '<br>')}</td></tr></table>`;

/**
 * The confirmation a visitor gets right after sending the inquiry form.
 * @param {{ name: string, typeLabel: string, message: string, replyToEmail?: string, logoUrl?: string }} data
 */
function autoReply({ name, typeLabel, message, replyToEmail, logoUrl }) {
  const first = String(name || '').trim().split(/\s+/)[0] || 'there';
  const snippet = String(message || '').slice(0, 1500);
  const subject = 'We received your message';
  const reply = replyToEmail ? ` You can reply to this email to add anything.` : '';
  const html = shell({
    preheader: `Thank you, ${first}. A member of our team will reply within five business days.`,
    heading: `Thank you, ${first}`,
    logoUrl,
    bodyHtml: p(`We received your message about <strong>${escapeHtml(typeLabel)}</strong>. A member of our team will read it and write back personally. We aim to reply within five business days.${escapeHtml(reply)}`) +
      p('Here is what you sent us:') + quote(snippet) +
      p('If you did not send this message, you can ignore this email.'),
    footerHtml: `You are receiving this one message because you used the contact form on our website. We use your details only to answer you; see our privacy policy on the website for the choices you have.<br>${escapeHtml(ORG)}`,
  });
  const text = [`Thank you, ${first}`, '', `We received your message about ${typeLabel}. A member of our team will read it and write back personally. We aim to reply within five business days.${reply}`,
    '', 'Here is what you sent us:', '', snippet, '', 'If you did not send this message, you can ignore this email.', '', '--', `You are receiving this one message because you used the contact form on our website. ${ORG}`].join('\n');
  return { subject, html, text };
}

/**
 * The note staff get when a new inquiry arrives.
 * @param {{ inquiry: object, adminUrl?: string, logoUrl?: string }} data  inquiry holds already-labelled text (labels, not codes)
 */
function staffNotification({ inquiry, adminUrl, logoUrl, autoReplyFailed = false }) {
  const rows = [['Type', inquiry.typeLabel], ['Name', inquiry.name], ['Email', inquiry.email], ['Phone', inquiry.phone], ['Organization and role', inquiry.organization_role],
    ['Country or state', inquiry.country_state], ['Pillars', inquiry.pillarsLabel], ['Ways to help', inquiry.supportLabel], ['Giving range', inquiry.givingLabel],
    ['University and program', inquiry.university_program],
    // The Get Involved form's type-specific answers, already labelled ([label, text] pairs from answerLines in inquiry.js).
    ...(Array.isArray(inquiry.answers) ? inquiry.answers : [])].filter(([, v]) => v);
  const subject = subjectSafe(`New ${inquiry.typeLabel || 'inquiry'}: ${inquiry.name || 'someone'}`);
  const table = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 14px 0;font-size:15px;">${rows.map(([k, v]) => `<tr><td style="padding:4px 12px 4px 0;color:#4b5563;vertical-align:top;white-space:nowrap;">${escapeHtml(k)}</td><td style="padding:4px 0;color:#1c2530;">${escapeHtml(v)}</td></tr>`).join('')}</table>`;
  const link = adminUrl ? `<p style="margin:0 0 14px 0;"><a href="${escapeHtml(adminUrl)}" target="_blank" style="display:inline-block;background-color:#12456f;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:6px;font-weight:bold;">Open in the Admin Site</a></p>` : '';
  const snippet = String(inquiry.message || '').slice(0, 1200);
  const html = shell({
    preheader: `${inquiry.name || 'Someone'} sent an inquiry. Please reply within five business days.`,
    heading: 'New inquiry',
    logoUrl,
    bodyHtml: (autoReplyFailed ? p('<strong>The automatic reply to this person could not be sent</strong> (for example, their address is not yet allowed while our email account is in test mode). Please reply to them yourself.') : '')
      + table + p('<strong>Message</strong>') + quote(snippet) + link + p('Please reply within five business days. After that the inquiry is flagged as overdue in the admin site.'),
    footerHtml: `Sent automatically to the staff member assigned to new inquiries. ${escapeHtml(ORG)}`,
  });
  const text = ['New inquiry', '', ...(autoReplyFailed ? ['THE AUTOMATIC REPLY TO THIS PERSON COULD NOT BE SENT. Please reply to them yourself.', ''] : []), ...rows.map(([k, v]) => `${k}: ${v}`), '', 'Message:', snippet, '', adminUrl ? `Open in the admin site: ${adminUrl}` : '', 'Please reply within five business days.'].filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n');
  return { subject, html, text };
}

/**
 * The note a staff member gets when a contact is assigned to them. The brief: "notify the assigned staff member by email".
 * Everything that came from a person (names) goes through escapeHtml in the HTML and stays plain text in the text version.
 * @param {{ contactName: string, typeLabel?: string, stageLabel?: string, assignedBy?: string, adminUrl?: string, logoUrl?: string }} data
 */
function assignmentNotice({ contactName, typeLabel, stageLabel, assignedBy, adminUrl, logoUrl }) {
  const subject = subjectSafe(`Assigned to you: ${contactName || 'a contact'}`);
  const who = assignedBy ? `${assignedBy} assigned` : 'A teammate assigned';
  const detail = [typeLabel && `Type: ${typeLabel}`, stageLabel && `Stage: ${stageLabel}`].filter(Boolean).join('. ');
  const link = adminUrl ? `<p style="margin:0 0 14px 0;"><a href="${escapeHtml(adminUrl)}" target="_blank" style="display:inline-block;background-color:#12456f;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:6px;font-weight:bold;">Open in the Admin Site</a></p>` : '';
  const html = shell({
    preheader: `${contactName || 'A contact'} is now yours in the SR&C admin site.`,
    heading: 'A contact is now yours',
    logoUrl,
    bodyHtml: p(`${escapeHtml(who)} <strong>${escapeHtml(contactName || 'a contact')}</strong> to you.${detail ? ` ${escapeHtml(detail)}.` : ''}`) + link
      + p('Please make contact and keep the record up to date. An inquiry with no reply after five business days is flagged as overdue in the admin site.'),
    footerHtml: `Sent automatically when a contact is assigned to you. ${escapeHtml(ORG)}`,
  });
  const text = [`${who} ${contactName || 'a contact'} to you.`, detail, '', adminUrl ? `Open in the admin site: ${adminUrl}` : '', 'Please make contact and keep the record up to date. An inquiry with no reply after five business days is flagged as overdue.']
    .filter((l, i) => l !== '' || i > 0).join('\n');
  return { subject, html, text };
}

module.exports = { autoReply, staffNotification, assignmentNotice, subjectSafe };
