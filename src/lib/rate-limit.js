// =====================================================================================================
// src/lib/rate-limit.js: request limits that every server shares, kept in PostgreSQL.
//
// WHY POSTGRES, NOT MEMORY: production runs two or more instances behind the load balancer (multi-AZ). A limit kept in one instance's
// memory gives an attacker a fresh allowance on every instance and is wiped by every restart or deploy. One small table
// (rate_limits, db/migrations/007_rate_limits.sql) gives every instance the same count. One row per key, updated in a single statement,
// so two instances counting the same visitor at the same moment can never both "win" a free request.
//
// PRIVACY: the key (an IP address, or "user:12") is never stored as it is. It is run through an HMAC with SESSION_SECRET first, so the
// table holds only opaque hashes that cannot be turned back into an address, and each row is deleted soon after its window ends.
// The privacy policy promises we do not keep a visitor's address with their inquiry; this keeps that promise.
//
// TWO KINDS OF LIMIT, BOTH ON THE SAME TABLE:
//   createRateLimit()      every request counts (express-rate-limit with the store below). Used for the sign-in pages, the public form,
//                          the field app and staff saves. Different limits for each (src/createApp.js, RATE_LIMITS).
//   createPgLoginLimiter() only FAILURES count, and a success clears them (the same { blocked, fail, clear } shape as the old in-memory
//                          one in src/middleware.js). Used for "10 wrong passwords for this email from this address" style lockouts.
//
// IF THE TABLE IS MISSING OR THE DATABASE HICCUPS, THE LIMIT LETS THE REQUEST THROUGH (and logs it). On AWS the migrations are run by
// hand (DATABASE_INIT=off), so a forgotten migration must not lock every staff member out of the site. Fail-open is the safer mistake
// here: the other defences (bcrypt, two-step codes, the form's trap field and token) still stand.
// =====================================================================================================
const crypto = require('node:crypto');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');

const PRUNE_EVERY = 500;           // about every 500 counted requests (per instance), delete rows whose window has ended

/** The stored key: an HMAC, never the raw address or user id. 32 characters is plenty to avoid two keys colliding. */
const hashKey = (secret, name, key) => crypto.createHmac('sha256', secret).update(`${name}\n${key}`).digest('base64url').slice(0, 32);

/** Count one hit for `key` in a fixed window. Returns { hits, resetAt }. A window that has ended starts again at 1. */
async function countHit(pool, storedKey, windowMs) {
  const { rows: [row] } = await pool.query(
    `INSERT INTO rate_limits (rl_key, rl_hits, rl_reset_at) VALUES ($1, 1, now() + make_interval(secs => $2))
     ON CONFLICT (rl_key) DO UPDATE SET
       rl_hits     = CASE WHEN rate_limits.rl_reset_at <= now() THEN 1 ELSE rate_limits.rl_hits + 1 END,
       rl_reset_at = CASE WHEN rate_limits.rl_reset_at <= now() THEN EXCLUDED.rl_reset_at ELSE rate_limits.rl_reset_at END
     RETURNING rl_hits, rl_reset_at`, [storedKey, windowMs / 1000]);
  return { hits: row.rl_hits, resetAt: row.rl_reset_at };
}

let sincePrune = 0;
function maybePrune(pool) {
  sincePrune += 1;
  if (sincePrune < PRUNE_EVERY) return;
  sincePrune = 0;
  pool.query('DELETE FROM rate_limits WHERE rl_reset_at < now()').catch(() => {});   // housekeeping only; a failure changes nothing
}

/** A store for express-rate-limit (its documented Store interface: init, increment, decrement, resetKey). One per limiter. */
class PgStore {
  constructor(pool, { secret, name }) {
    this.pool = pool;
    this.secret = secret;
    this.prefix = name;              // keeps the limits apart: the same address has separate counts for "auth" and "inquiry"
    this.localKeys = false;          // the counts live in the database, shared by every instance
    this.windowMs = 60_000;
  }

  init(options) { this.windowMs = options.windowMs; }

  key(key) { return hashKey(this.secret, this.prefix, key); }

  async increment(key) {
    maybePrune(this.pool);
    const { hits, resetAt } = await countHit(this.pool, this.key(key), this.windowMs);
    return { totalHits: hits, resetTime: resetAt };
  }

  async decrement(key) {
    await this.pool.query('UPDATE rate_limits SET rl_hits = GREATEST(rl_hits - 1, 0) WHERE rl_key = $1', [this.key(key)]);
  }

  async resetKey(key) {
    await this.pool.query('DELETE FROM rate_limits WHERE rl_key = $1', [this.key(key)]);
  }
}

/** The address a limit is counted against. ipKeyGenerator groups an IPv6 address by its /56 network, because one home or phone gets a
 *  whole block of IPv6 addresses and could otherwise step around the limit just by changing the last part. req.ip is only trustworthy
 *  because of the 'trust proxy' setting in createApp.js (see trustProxySetting below). */
const byAddress = (req) => ipKeyGenerator(req.ip || 'unknown');

/** Signed-in staff are counted per person, not per address: a field team sharing one phone hotspot must not use up each other's allowance. */
const byUserOrAddress = (req) => (req.session && req.session.user ? `user:${req.session.user.id}` : byAddress(req));

/**
 * One request limit. `onLimit(req, res, retryAfterSeconds)` draws the answer (a page or JSON); it must set the status itself.
 * @param name      which limit this is ('auth', 'inquiry', 'field', 'admin'); counts for different names never mix
 * @param max       requests allowed per window; @param windowMs  the window
 * @param skip      optional (req) => true to not count a request (for example GETs)
 */
function createRateLimit(pool, { name, max, windowMs, secret, keyBy = byAddress, skip, onLimit }) {
  return rateLimit({
    windowMs,
    limit: max,
    store: new PgStore(pool, { secret, name }),
    keyGenerator: keyBy,
    skip: skip || (() => false),
    standardHeaders: 'draft-6',      // RateLimit-Limit / -Remaining / -Reset and Retry-After, so well-behaved clients know when to come back
    legacyHeaders: false,
    passOnStoreError: true,          // fail open: see the note at the top of this file
    validate: { keyGeneratorIpFallback: false },   // our key functions DO use ipKeyGenerator for addresses (byAddress above)
    handler: (req, res, next, options) => {
      const resetTime = req.rateLimit && req.rateLimit.resetTime;
      const seconds = resetTime ? Math.max(1, Math.ceil((resetTime.getTime() - Date.now()) / 1000)) : Math.ceil(options.windowMs / 1000);
      res.set('Retry-After', String(seconds));
      return onLimit(req, res, seconds);
    },
  });
}

/**
 * The failures-only lockout (wrong passwords, wrong two-step codes), in PostgreSQL so every instance shares it.
 * Same shape as createLoginLimiter in src/middleware.js, but async: callers `await` it (awaiting the in-memory one works too).
 */
function createPgLoginLimiter(pool, { max = 10, windowMs = 15 * 60 * 1000, secret, name = 'login-fail' } = {}) {
  const stored = (key) => hashKey(secret, name, key);
  const warn = (err) => console.error(`[rate-limit] ${name}: ${err.message} (letting the request through)`);
  return {
    async blocked(key) {
      try {
        const { rows: [row] } = await pool.query('SELECT rl_hits FROM rate_limits WHERE rl_key = $1 AND rl_reset_at > now()', [stored(key)]);
        return Boolean(row && row.rl_hits >= max);
      } catch (err) { warn(err); return false; }
    },
    async fail(key) {
      try { maybePrune(pool); await countHit(pool, stored(key), windowMs); } catch (err) { warn(err); }
    },
    async clear(key) {
      try { await pool.query('DELETE FROM rate_limits WHERE rl_key = $1', [stored(key)]); } catch (err) { warn(err); }
    },
  };
}

/**
 * The 'trust proxy' setting, which decides what req.ip is.
 *
 * On Elastic Beanstalk a request passes: visitor -> Application Load Balancer -> nginx (on the same instance) -> Node.
 * The load balancer APPENDS the visitor's real address to X-Forwarded-For, and nginx appends the load balancer's address. So Node sees
 *     X-Forwarded-For: <anything the visitor typed>, <visitor's real address>, <load balancer's private address>
 * from a socket on 127.0.0.1 (nginx).
 *
 * The old setting, 1 ("trust one hop"), took the right-most entry: the load balancer's private address. Every visitor in the world
 * shared ONE limit, so five people using the form would have blocked everyone. A bigger hop count is fragile (if nginx is ever removed,
 * "2" would trust a value the visitor wrote). Instead we trust ADDRESSES that can only be ours: loopback (nginx) and the private ranges
 * (the load balancer lives in our VPC). Express walks the list from the right, skips trusted addresses, and stops at the first public
 * one: the address the load balancer itself saw. Anything a visitor puts in the header sits to the LEFT of that, so it is never used,
 * which means a forged X-Forwarded-For cannot change which limit a request counts against.
 * TRUST_PROXY can override this (a hop count like "2", or a list of addresses/ranges). "true" is refused: it would trust the visitor.
 */
function trustProxySetting(env = process.env) {
  const value = String(env.TRUST_PROXY || '').trim();
  if (/^\d+$/.test(value)) return Number(value);
  if (value && value.toLowerCase() !== 'true') return value;
  return 'loopback, linklocal, uniquelocal';
}

module.exports = { createRateLimit, createPgLoginLimiter, trustProxySetting, byAddress, byUserOrAddress, PgStore, hashKey };
