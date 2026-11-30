// =====================================================================================================
// src/lib/secretbox.js: encrypts small secrets (each person's authenticator secret) before they go in the database.
//
// Why: if someone ever copies the database, the stored authenticator secrets would let them generate valid
// sign-in codes. Encrypted with a key that is NOT in the database (it lives in AWS Secrets Manager), a copied
// database alone is not enough.
//
// AES-256-GCM: encrypts AND detects tampering. Each value gets its own random IV. Format: v1.<iv>.<tag>.<data> (base64).
// The key is MFA_ENCRYPTION_KEY. If it is missing we fall back to SESSION_SECRET. Do not change the key later: values
// encrypted with the old key cannot be read and those people would need their authenticator reset.
// =====================================================================================================
const crypto = require('node:crypto');

function keyFrom(env) {
  const raw = env.MFA_ENCRYPTION_KEY || env.SESSION_SECRET || (env.NODE_ENV === 'production' ? '' : 'development-only-key');
  if (!raw) throw new Error('Set MFA_ENCRYPTION_KEY (or SESSION_SECRET) so authenticator secrets can be encrypted.');
  return crypto.createHash('sha256').update(String(raw)).digest();   // always 32 bytes, whatever the text length
}

function encrypt(plain, env = process.env) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', keyFrom(env), iv);
  const data = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64'), cipher.getAuthTag().toString('base64'), data.toString('base64')].join('.');
}

function decrypt(packed, env = process.env) {
  const [version, iv, tag, data] = String(packed).split('.');
  if (version !== 'v1' || !iv || !tag || !data) throw new Error('Unreadable secret.');
  const decipher = crypto.createDecipheriv('aes-256-gcm', keyFrom(env), Buffer.from(iv, 'base64'));
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8');
}

module.exports = { encrypt, decrypt };
