// =====================================================================================================
// src/lib/mailer.js: sends email, safely, through a swappable "transport".
//
// Why a transport: the same code has to work three ways.
//   * memory   used by tests: remembers what was "sent" so a test can look at it. Nothing leaves the computer.
//   * console  used on a developer's computer: prints the email instead of sending it, so nobody gets real mail by accident.
//   * ses      used on AWS: sends through Amazon SES using the server's own AWS role (no password or key stored in our code).
// Which one runs is chosen by the environment (EMAIL_TRANSPORT), see transportFromEnv().
//
// Safety rules enforced here for every email, because the text often comes from a visitor on the public form:
//   * No line breaks in the subject, addresses, or "from". A line break inside a header lets an attacker add their own headers
//     (for example a hidden Bcc to thousands of people). This is called header injection.
//   * Every address must look like an address. At most 10 recipients. Bodies are size-limited.
//   * Nothing is sent automatically that a person has not been told about; callers decide WHEN to send. This module only sends.
// =====================================================================================================
const EMAIL_PATTERN = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;
const FROM_PATTERN = /^(?:[^\r\n<>]{1,100} )?<[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+>$|^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;
const MAX_RECIPIENTS = 10;
const MAX_BODY = 200 * 1024;

const noBreaks = (value, what) => {
  if (typeof value !== 'string' || /[\r\n]/.test(value)) throw new Error(`${what} must be one line of text.`);
  return value;
};

/**
 * @param {{ transport: { send: Function }, from: string, replyTo?: string }} options
 */
function createMailer({ transport, from, replyTo }) {
  if (!FROM_PATTERN.test(noBreaks(from, 'The from address'))) throw new Error('The from address is not valid.');
  if (replyTo !== undefined && !EMAIL_PATTERN.test(noBreaks(replyTo, 'The reply-to address'))) throw new Error('The reply-to address is not valid.');

  return {
    /** @returns {Promise<{id: string}>} */
    async send({ to, subject, html, text, replyTo: replyToOverride }) {
      const recipients = (Array.isArray(to) ? to : [to]).map((t) => noBreaks(String(t ?? ''), 'An address').trim());
      if (!recipients.length || recipients.length > MAX_RECIPIENTS) throw new Error(`Send to between 1 and ${MAX_RECIPIENTS} recipients.`);
      for (const r of recipients) if (!EMAIL_PATTERN.test(r)) throw new Error(`"${r.slice(0, 60)}" is not a valid email address.`);
      noBreaks(subject, 'The subject');
      if (!subject.trim() || subject.length > 200) throw new Error('The subject must be 1 to 200 characters.');
      if (typeof html !== 'string' || typeof text !== 'string' || !html || !text) throw new Error('Every email needs both an HTML and a plain-text body.');
      if (html.length > MAX_BODY || text.length > MAX_BODY) throw new Error('The email is too large.');
      const reply = replyToOverride ?? replyTo;
      if (reply !== undefined && !EMAIL_PATTERN.test(noBreaks(reply, 'The reply-to address'))) throw new Error('The reply-to address is not valid.');
      return transport.send({ from, to: recipients, subject: subject.trim(), html, text, replyTo: reply });
    },
  };
}

// ---- transports ------------------------------------------------------------------------------------------------------------
function memoryTransport() {
  const sent = [];
  return { sent, async send(message) { sent.push(message); return { id: `memory-${sent.length}` }; } };
}

function consoleTransport(log = console) {
  return {
    async send(message) {
      log.log(`[email not sent: console mode]\n  To: ${message.to.join(', ')}\n  Subject: ${message.subject}\n  ${message.text.split('\n').join('\n  ')}`);
      return { id: 'console' };
    },
  };
}

/**
 * Amazon SES. `client` and `SendEmailCommand` can be passed in so tests never touch AWS; in production they are loaded from the
 * AWS SDK, and the server's own IAM role provides the permission (no keys in our code).
 */
function createSesTransport({ client, SendEmailCommand, region, configurationSet } = {}) {
  const sdk = client && SendEmailCommand ? null : require('@aws-sdk/client-sesv2');
  const ses = client || new sdk.SESv2Client({ region });
  const Command = SendEmailCommand || sdk.SendEmailCommand;
  return {
    async send({ from, to, subject, html, text, replyTo }) {
      const response = await ses.send(new Command({
        FromEmailAddress: from,
        Destination: { ToAddresses: to },
        ReplyToAddresses: replyTo ? [replyTo] : undefined,
        ConfigurationSetName: configurationSet,
        Content: { Simple: { Subject: { Data: subject, Charset: 'UTF-8' }, Body: { Html: { Data: html, Charset: 'UTF-8' }, Text: { Data: text, Charset: 'UTF-8' } } } },
      }));
      return { id: response.MessageId || 'ses' };
    },
  };
}

/** EMAIL_TRANSPORT=ses (AWS) | console (default for development). EMAIL_FROM is required for ses. */
function transportFromEnv(env = process.env) {
  const kind = env.EMAIL_TRANSPORT || 'console';
  if (kind === 'ses') {
    if (!env.EMAIL_FROM) throw new Error('Set EMAIL_FROM (an address on a domain verified in Amazon SES).');
    return { transport: createSesTransport({ region: env.AWS_REGION, configurationSet: env.SES_CONFIGURATION_SET }), from: env.EMAIL_FROM, replyTo: env.EMAIL_REPLY_TO };
  }
  if (kind === 'console') return { transport: consoleTransport(), from: env.EMAIL_FROM || 'SRCA <no-reply@example.org>', replyTo: env.EMAIL_REPLY_TO };
  throw new Error('EMAIL_TRANSPORT must be "ses" or "console".');
}

module.exports = { createMailer, memoryTransport, consoleTransport, createSesTransport, transportFromEnv, EMAIL_PATTERN };
