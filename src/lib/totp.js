// =====================================================================================================
// src/lib/totp.js: time-based one-time passwords (the 6-digit codes from an authenticator app).
//
// This is the standard from RFC 6238 (which builds on RFC 4226). It is short enough to read in full, and
// tests/units.test.js checks it against the official test values from the RFC, so we can trust it without
// adding a library. Authenticator apps (Google Authenticator, Microsoft Authenticator, Authy) all speak it.
//
// How it works: the server and the phone share a secret. Every 30 seconds both compute
//   HMAC-SHA1(secret, number-of-30-second-steps-since-1970), then cut 6 digits out of the result.
// If the numbers match, the person holds the phone that was set up with that secret.
// =====================================================================================================
const crypto = require('node:crypto');

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';   // the alphabet authenticator apps use for secrets
const STEP_SECONDS = 30;
const DIGITS = 6;

function base32Encode(buffer) {
  let bits = 0; let value = 0; let out = '';
  for (const byte of buffer) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { out += BASE32[(value >>> (bits - 5)) & 31]; bits -= 5; }
    value &= (1 << bits) - 1;                            // keep the number small so it never overflows
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31];
  return out;
}

function base32Decode(text) {
  const clean = String(text).replace(/=+$/, '').replace(/\s+/g, '').toUpperCase();
  let bits = 0; let value = 0; const bytes = [];
  for (const ch of clean) {
    const index = BASE32.indexOf(ch);
    if (index < 0) throw new Error('Secret is not valid base32.');
    value = (value << 5) | index; bits += 5;
    if (bits >= 8) { bytes.push((value >>> (bits - 8)) & 255); bits -= 8; value &= (1 << bits) - 1; }
  }
  return Buffer.from(bytes);
}

/** A new random secret (20 random bytes = 160 bits, the size RFC 4226 recommends), as base32 text. */
const generateSecret = () => base32Encode(crypto.randomBytes(20));

/** The 6-digit code for one 30-second step number (RFC 4226 "HOTP", with the step number as the counter). */
function codeForStep(secret, step) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const hmac = crypto.createHmac('sha1', base32Decode(secret)).update(counter).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;           // "dynamic truncation": the last 4 bits pick where to cut
  const binary = hmac.readUInt32BE(offset) & 0x7fffffff;
  return String(binary % 10 ** DIGITS).padStart(DIGITS, '0');
}

const stepAt = (timeMs) => Math.floor(timeMs / 1000 / STEP_SECONDS);
const totp = (secret, timeMs = Date.now()) => codeForStep(secret, stepAt(timeMs));

/**
 * Check a code. Accepts the current step and one step either side (a phone clock a little off, or typing slowly).
 * `lastStep` is the newest step this person already used: a code from that step or older is refused, so a code that
 * was watched over a shoulder (or captured) cannot be used a second time.
 * @returns {number|null} the step that matched (store it as the new lastStep), or null
 */
function verifyTotp(secret, token, { timeMs = Date.now(), window = 1, lastStep = 0 } = {}) {
  const given = String(token).replace(/\s+/g, '');
  if (!/^\d{6}$/.test(given)) return null;
  const now = stepAt(timeMs);
  let matched = null;
  for (let step = now - window; step <= now + window; step += 1) {
    if (step <= Number(lastStep)) continue;
    const expected = codeForStep(secret, step);
    // Always compare in constant time, and keep checking every step so timing does not reveal which one matched.
    if (crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(given)) && (matched === null || step > matched)) matched = step;
  }
  return matched;
}

/** The link an authenticator app understands (shown as a QR code). */
function otpauthUri({ email, secret, issuer }) {
  return `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(email)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=${DIGITS}&period=${STEP_SECONDS}`;
}

// ---- recovery codes: one-time codes for a lost phone ---------------------------------------------------------
/** Ten codes like "K7QZM-4TXPD". Shown to the person once; only their hashes are stored. */
function generateRecoveryCodes(count = 10) {
  return Array.from({ length: count }, () => {
    const text = base32Encode(crypto.randomBytes(7)).slice(0, 10);   // 10 base32 characters = 50 bits
    return `${text.slice(0, 5)}-${text.slice(5)}`;
  });
}
// A typed zero counts as the letter O: recovery codes never contain a real zero, but O and 0 look alike on screen.
const normalizeRecovery = (code) => String(code).replace(/[\s-]/g, '').toUpperCase().replaceAll('0', 'O');
const looksLikeRecovery = (code) => /^[A-Z2-7]{10}$/.test(normalizeRecovery(code));
const hashRecovery = (code) => crypto.createHash('sha256').update(normalizeRecovery(code)).digest('hex');

module.exports = {
  base32Encode, base32Decode, generateSecret, codeForStep, totp, verifyTotp, otpauthUri, stepAt,
  generateRecoveryCodes, hashRecovery, looksLikeRecovery, STEP_SECONDS,
};
