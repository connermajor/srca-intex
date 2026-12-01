// =====================================================================================================
// src/lib/fx.js: the exchange rate between the US dollar and the Solomon Islands dollar (SBD), from an outside service.
//
// This is the project's call to an EXTERNAL API (an IS 403 requirement). Why this one: SRCA's field staff record business
// money in Solomon Islands dollars, while donors and partners think in US dollars, so the staff pages show both.
//
// Decisions, and why (written down because the brief asks us to explain them):
//   * The free "open" endpoint of ExchangeRate-API needs no account and no key, so there is no secret to leak or rotate.
//   * Its rules (https://www.exchangerate-api.com/docs/free): rates change once a day; ask at most once an hour; a request
//     that comes too often gets HTTP 429 and is blocked for 20 minutes; every page that shows the rate must credit them.
//     So we cache for at least an hour (until the next daily update, at most 24 hours), and back off for 20 minutes on a 429.
//   * We treat the reply as UNTRUSTED input. We accept it only if it says "success" and the SBD rate is a sensible number. Anything
//     else is ignored, so a broken or hostile reply can never put nonsense on a page.
//   * It must never slow down or break a page. There is a short timeout, and if the service is down we show the last good rate
//     (marked old) or simply say the rate is unavailable.
//   * We send nothing about SRCA, its staff, or anyone it serves. The request is the same for everybody.
// =====================================================================================================
const URL_USD = 'https://open.er-api.com/v6/latest/USD';
const HOUR = 60 * 60 * 1000;
const MIN_TTL = HOUR;                 // never ask more than once an hour (their rule)
const MAX_TTL = 24 * HOUR;            // rates only change daily, so a day is the longest worth keeping
const DEFAULT_TTL = 6 * HOUR;         // when the reply does not say when it updates next
const RATE_LIMIT_BACKOFF = 20 * 60 * 1000;   // their rule: a 429 lasts 20 minutes
const FAILURE_BACKOFF = 5 * 60 * 1000;       // after any other failure, wait a few minutes before trying again

/** Is this a believable number of Solomon Islands dollars per US dollar? (It is about 8. Anything outside 1 to 100 is a bad reply.) */
const sensible = (n) => typeof n === 'number' && Number.isFinite(n) && n >= 1 && n <= 100;

/**
 * Makes a client that remembers the last good answer. A function (not a global) so tests can give it a fake network and fake clock.
 * @returns {{ getUsdToSbd: () => Promise<null | {rate:number, asOf:string, stale:boolean}> }}
 */
function createFxClient({ fetchImpl = globalThis.fetch, now = Date.now, timeoutMs = 3000, url = URL_USD } = {}) {
  let cache = null;           // { rate, asOfMs, expiresAt }
  let blockedUntil = 0;       // do not call the service again before this time
  let inflight = null;        // if two pages ask at once, they share one request

  const result = (stale) => (cache ? { rate: cache.rate, asOf: new Date(cache.asOfMs).toISOString(), stale } : null);

  async function fetchRate() {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(url, { signal: controller.signal, headers: { accept: 'application/json' } });
      if (response.status === 429) { blockedUntil = now() + RATE_LIMIT_BACKOFF; return; }
      if (!response.ok) { blockedUntil = now() + FAILURE_BACKOFF; return; }
      const body = await response.json();
      const rate = body && body.result === 'success' && body.rates ? body.rates.SBD : undefined;
      if (!sensible(rate)) { blockedUntil = now() + FAILURE_BACKOFF; return; }
      const next = Number(body.time_next_update_unix) * 1000;
      const ttl = Number.isFinite(next) ? Math.min(MAX_TTL, Math.max(MIN_TTL, next - now())) : DEFAULT_TTL;
      const updated = Number(body.time_last_update_unix) * 1000;
      cache = { rate, asOfMs: Number.isFinite(updated) ? updated : now(), expiresAt: now() + ttl };
    } catch {
      blockedUntil = now() + FAILURE_BACKOFF;        // no network, timeout, or unreadable reply
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    async getUsdToSbd() {
      if (cache && now() < cache.expiresAt) return result(false);     // fresh enough: no call at all
      if (now() < blockedUntil) return result(true);                  // we were told to wait (or it failed recently): use the old one
      inflight ||= fetchRate().finally(() => { inflight = null; });
      await inflight;
      return result(!(cache && now() < cache.expiresAt));
    },
  };
}

module.exports = { createFxClient, getUsdToSbd: createFxClient().getUsdToSbd };
