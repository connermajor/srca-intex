// =====================================================================================================
// src/lib/geocode.js: find a town or village in the Solomon Islands by name, or name the place at a map position.
// Used by the place picker on the admin Projects form (GET /admin/projects/places/search and /places/reverse), so staff can pick a
// place on a map instead of typing latitude and longitude.
//
// THE SERVICE: OpenStreetMap's Nominatim (https://nominatim.org), free, no key. What we send: the words typed in the search box, or
// a map position that a staff member clicked. Never anything about a person. Cost: $0. When it is down or slow, the form still works:
// staff type the town and province, and can drop a pin on the map, which needs no lookup at all.
//
// WHY THE SERVER CALLS IT, not the browser: (1) the page's Content-Security-Policy stays "connect to ourselves only"; (2) Nominatim's
// usage policy asks for an identifying User-Agent, at most one request a second, and caching, which only one central caller can
// promise; (3) the answer is checked here before any of it reaches a page.
//
// The reply is UNTRUSTED input: every name is cut to the length our form accepts, and every position must be a real number inside
// the Solomon Islands, or that result is dropped.
// =====================================================================================================

const DEFAULT_URL = 'https://nominatim.openstreetmap.org';
// Generic, as the usage policy asks, with no personal details: the project's public name and repository.
const USER_AGENT = 'SRC-INTEX-place-picker/1.0 (student non-profit project)';
// A box around the Solomon Islands (with a margin). Results outside it are dropped.
const BOX = { latMin: -13, latMax: -4.5, lngMin: 154.5, lngMax: 171 };
const MAX_TEXT = 80;                   // the same limit as the Town and Province boxes on the form
const CACHE_MS = 24 * 60 * 60 * 1000;  // towns do not move: one day of caching spares the free service
const CACHE_MAX = 300;

// The main town of each province, shown as soon as someone clicks into the place search (GET /admin/projects/places/suggest) and
// matched as they type, so the common places are one click away without asking OpenStreetMap anything. Honiara is listed under
// Guadalcanal, the same spelling as the saved places (database/sample-data.sql). Positions are the town centres, to 5 decimals,
// close enough for a starting pin that staff can drag. Every position is inside BOX (tests/place-picker.test.js checks).
const MAIN_PLACES = [
  { town: 'Honiara', province: 'Guadalcanal', lat: -9.4333, lng: 159.95 },
  { town: 'Auki', province: 'Malaita', lat: -8.7676, lng: 160.7034 },
  { town: 'Gizo', province: 'Western', lat: -8.103, lng: 156.8419 },
  { town: 'Kirakira', province: 'Makira-Ulawa', lat: -10.454, lng: 161.92 },
  { town: 'Buala', province: 'Isabel', lat: -8.1449, lng: 159.5921 },
  { town: 'Tulagi', province: 'Central', lat: -9.1028, lng: 160.1497 },
  { town: 'Lata', province: 'Temotu', lat: -10.738, lng: 165.8567 },
  { town: 'Taro', province: 'Choiseul', lat: -6.7111, lng: 156.3969 },
  { town: 'Tigoa', province: 'Rennell and Bellona', lat: -11.5527, lng: 160.064 },
].map((p) => ({ ...p, label: `${p.town}, ${p.province}` }));

const inBox = (lat, lng) => Number.isFinite(lat) && Number.isFinite(lng) && lat >= BOX.latMin && lat <= BOX.latMax && lng >= BOX.lngMin && lng <= BOX.lngMax;
const clean = (s) => (typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT) : '');
const round5 = (n) => Math.round(n * 1e5) / 1e5;     // the database keeps 5 decimal places

/** "Malaita Province" -> "Malaita". The form's examples, and most saved places, use the short name. */
const provinceName = (state) => clean(state).replace(/\s+Province$/i, '');

/**
 * One Nominatim result -> { town, province, lat, lng, label }, or null when it is not usable.
 * Exported so the rules can be tested without a network.
 */
function toPlace(r) {
  if (!r || typeof r !== 'object') return null;
  const lat = round5(Number(r.lat));
  const lng = round5(Number(r.lon));
  if (!inBox(lat, lng)) return null;
  const a = r.address && typeof r.address === 'object' ? r.address : {};
  const town = clean(a.village || a.town || a.city || a.hamlet || a.suburb || a.island || r.name || '');
  if (!town) return null;
  const province = provinceName(a.state || a.province || a.region || '');
  return { town, province, lat, lng, label: province ? `${town}, ${province}` : town };
}

/**
 * @param {{ fetchImpl?: typeof fetch, baseUrl?: string, timeoutMs?: number, now?: () => number, minGapMs?: number }} [opts]
 * tests pass baseUrl (a fake server on this machine) so they never use the internet.
 */
function createGeocoder({ fetchImpl = globalThis.fetch, baseUrl = DEFAULT_URL, timeoutMs = 4000, now = Date.now, minGapMs = 1000 } = {}) {
  const cache = new Map();             // url -> { at, places }
  let last = 0;                        // when we last called the service (its policy: at most one request a second)

  async function call(path, params) {
    const url = `${baseUrl.replace(/\/$/, '')}${path}?${new URLSearchParams({ format: 'jsonv2', addressdetails: '1', 'accept-language': 'en', ...params })}`;
    const hit = cache.get(url);
    if (hit && now() - hit.at < CACHE_MS) return { ok: true, places: hit.places };

    const wait = last + minGapMs - now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    last = now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetchImpl(url, { signal: controller.signal, headers: { accept: 'application/json', 'user-agent': USER_AGENT } });
      if (!res.ok) return { ok: false, places: [] };
      const body = await res.json();
      const list = Array.isArray(body) ? body : [body];
      const seen = new Set();
      const places = list.map(toPlace).filter((p) => p && !seen.has(p.label) && seen.add(p.label));
      if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
      cache.set(url, { at: now(), places });
      return { ok: true, places };
    } catch {
      return { ok: false, places: [] };   // down, slow or unreadable: the caller says so, and the form still works by hand
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    /** Towns and villages in the Solomon Islands whose name matches the words typed. */
    search: (q) => call('/search', { q: clean(q), countrycodes: 'sb', limit: '8' }),
    /** The town or village at (or nearest) a map position. zoom 14 asks for a village-level answer. */
    reverse: (lat, lng) => call('/reverse', { lat: String(round5(lat)), lon: String(round5(lng)), zoom: '14' }),
  };
}

module.exports = { createGeocoder, toPlace, provinceName, inBox, BOX, MAIN_PLACES };
