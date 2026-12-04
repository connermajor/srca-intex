// =====================================================================================================
// public/field/sync.js: sends saved entries and photos to the server, safely.
//
// The rules that make "nothing lost, nothing duplicated" true:
//   1. Every entry carries client_id, a UUID made on the phone. The server treats a second POST with the
//      same client_id as "already have it" and answers with the same result. So if the signal drops AFTER
//      the server saved the entry but BEFORE the phone heard the answer, the retry cannot create a duplicate.
//   2. The entry is marked "synced" on the phone only after the server says it has it.
//   3. Each photo is sent on its own (PUT .../photos/<client_photo_id>), also idempotent. If a photo upload is
//      interrupted, it simply goes again next time. Photos are deleted from the phone only after the server
//      confirms them.
//   4. Any network failure just stops the run. Everything stays queued for the next attempt.
//
// The server side of this contract is described in docs/field-api.md.
// =====================================================================================================
import { listEntries, putEntry, listPhotos, putPhoto, getMeta, setMeta, listProjects, putProject, getProject } from './db.js';

let running = false;
let runAgain = false;

/** Let go of an answer we are not going to read. An answer whose body is never read can keep the request open in the browser
 *  (and so the page never looks finished), especially when the server says "do not store this" (Cache-Control: no-store). */
const drain = (response) => { try { response.body?.cancel().catch(() => {}); } catch { /* nothing to let go of */ } };

/** Ask the server for the project/business lists and a CSRF token; cache them for offline use. */
export async function refreshLookups() {
  const response = await fetch('/api/field/lookups', { credentials: 'same-origin', headers: { accept: 'application/json' } });
  if (response.status === 401 || response.status === 403) { drain(response); throw Object.assign(new Error('Sign in required'), { signin: true }); }
  if (!response.ok) { drain(response); throw new Error(`Lookups failed (${response.status})`); }
  const data = await response.json();
  await setMeta('lookups', { projects: data.projects || [], businesses: data.businesses || [] });
  await setMeta('csrf', data.csrf || '');
  return data;
}

// Every request to the server goes through here: it sends the session cookie and the CSRF token saved on the phone (the server rejects a change without it).
async function send(method, url, body, headers = {}) {
  const csrf = (await getMeta('csrf')) || '';
  return fetch(url, { method, body, credentials: 'same-origin', headers: { 'x-csrf-token': csrf, ...headers } });
}

/**
 * Send everything that is waiting. Safe to call at any time and as often as you like.
 * @param {(summary: object) => void} onChange  called after each step so the screen can update
 * @returns {Promise<{sent:number, photos:number, stopped:string|null}>}
 */
export async function syncAll(onChange = () => {}) {
  if (running) { runAgain = true; return { sent: 0, photos: 0, stopped: 'busy' }; }
  running = true;
  const summary = { sent: 0, photos: 0, stopped: null };
  try {
    // Loop again if someone pressed Send Now while this run was going (runAgain), so a request made mid-run is never lost.
    do {
      runAgain = false;
      // Projects and businesses added on this phone go FIRST: an entry recorded against a new one cannot be sent until the server knows it.
      for (const project of await listProjects()) {
        if (project.status !== 'pending') continue;
        const outcome = await sendProject(project);
        if (outcome !== 'ok' && outcome !== 'skip') { summary.stopped = outcome; break; }
      }
      if (summary.stopped) break;
      for (const entry of await listEntries()) {
        if (entry.status === 'pending') {
          const outcome = await sendEntry(entry);
          if (outcome === 'ok') summary.sent += 1;
          else if (outcome !== 'skip') { summary.stopped = outcome; break; }
          onChange(summary);
        }
        if (entry.status === 'synced' || entry.status === 'pending') {
          const result = await sendPhotos(entry);
          summary.photos += result.sent;
          if (result.stopped) { summary.stopped = result.stopped; break; }
          onChange(summary);
        }
      }
      if (summary.stopped) break;
    } while (runAgain);
  } finally {
    running = false;
  }
  return summary;
}

/** Add one project or business made on this phone. The server answers with the same project if it already has one of that name, so a retry is safe.
 *  @returns 'ok' | 'skip' | 'offline' | 'signin' */
async function sendProject(project) {
  let response;
  try {
    response = await send('POST', '/api/field/projects', JSON.stringify({ name: project.name, pillar: project.pillar, town: project.town || '', province: project.province || '' }), { 'content-type': 'application/json' });
  } catch {
    return 'offline';
  }
  if (response.status === 200 || response.status === 201) {
    const result = await response.json().catch(() => ({}));
    await putProject({ ...project, status: 'synced', server_id: result.id ?? null, kind: result.kind || project.kind, error: null });
    return 'ok';
  }
  if (response.status === 401) { drain(response); return 'signin'; }
  if (response.status === 403) { drain(response); try { await refreshLookups(); } catch { /* still offline or signed out */ } return 'offline'; }
  if (response.status === 429) { drain(response); return 'offline'; }        // the server's rate limit: keep it queued and try again later
  if (response.status >= 400 && response.status < 500) {
    const detail = await response.json().catch(() => ({}));
    await putProject({ ...project, status: 'rejected', error: detail.error || `The server refused this project (${response.status}).` });
    return 'skip';
  }
  drain(response);
  return 'offline';
}

/** An entry recorded against a project added on this phone has the target "local:<id>". Once the server has that project, point the entry at the real one.
 *  @returns {Promise<{entry: object}|{outcome: string}>}  the entry ready to send, or a stop reason for sendEntry to return */
async function resolveTarget(entry) {
  if (!String(entry.data.target).startsWith('local:')) return { entry };
  const project = await getProject(entry.data.target.slice('local:'.length));
  if (!project) {
    await putEntry({ ...entry, status: 'rejected', error: 'The new project this entry belongs to is missing from this phone. Choose a project and record it again.' });
    return { outcome: 'skip' };
  }
  if (project.status === 'rejected') {
    await putEntry({ ...entry, status: 'rejected', error: `The new project "${project.name}" could not be added: ${project.error}` });
    return { outcome: 'skip' };
  }
  if (project.status !== 'synced' || !project.server_id) return { outcome: 'offline' };       // the project goes first; try again on the next run
  const resolved = { ...entry, data: { ...entry.data, target: `${project.kind}:${project.server_id}` } };
  await putEntry(resolved);
  return { entry: resolved };
}

/** @returns 'ok' | 'skip' | 'offline' | 'signin' (a stop reason means: stop this whole run) */
async function sendEntry(entry) {
  const resolution = await resolveTarget(entry);
  if (resolution.outcome) return resolution.outcome;
  entry = resolution.entry;
  let response;
  try {
    response = await send('POST', '/api/field/entries', JSON.stringify({ client_id: entry.client_id, ...entry.data }), { 'content-type': 'application/json' });
  } catch {
    return 'offline';                                      // no signal: keep it queued
  }
  // What the server's answer means for this entry:
  //   200 or 201  the server has it (201 new, 200 "already had it"): mark it synced.
  //   401          the session ended: stop the run and ask the person to sign in.
  //   403          the CSRF token is old: fetch a fresh one and try again next run.
  //   409          the server holds a different version of this record: keep it on the phone, marked as a conflict.
  //   other 4xx    the server refused it for good (bad data): mark it rejected with the reason, and move on to the next entry.
  //   5xx          the server is struggling: keep it queued and try later.
  if (response.status === 200 || response.status === 201) {
    const result = await response.json().catch(() => ({}));
    await putEntry({ ...entry, status: 'synced', server_id: result.server_id ?? null, error: null });
    return 'ok';
  }
  if (response.status === 401) { drain(response); return 'signin'; }
  if (response.status === 403) {                           // the CSRF token may have expired: get a fresh one, try next run
    drain(response);
    try { await refreshLookups(); } catch { /* still offline or signed out */ }
    return 'offline';
  }
  if (response.status === 429) { drain(response); return 'offline'; }        // the server's rate limit, never a refusal: keep it queued, try later
  if (response.status === 409) {
    drain(response);
    await putEntry({ ...entry, status: 'conflict', error: 'The server has a different version of this record.' });
    return 'skip';
  }
  if (response.status >= 400 && response.status < 500) {
    const detail = await response.json().catch(() => ({}));
    await putEntry({ ...entry, status: 'rejected', error: detail.error || `The server refused this entry (${response.status}).` });
    return 'skip';
  }
  drain(response);
  return 'offline';                                         // 5xx: the server is struggling; try again later
}

// Send the photos of one entry, one at a time. Each is a PUT with the photo's own id, so sending it twice is harmless.
// A photo marked uploaded is kept only as a record (the picture itself is dropped to free space on the phone).
// Stops at the first failure and tells syncAll why: 'signin' (the session ended) or 'offline' (anything else; the rest waits for the next run).
async function sendPhotos(entry) {
  const result = { sent: 0, stopped: null };
  for (const photo of await listPhotos(entry.client_id)) {
    if (photo.uploaded) continue;
    let response;
    try {
      response = await send('PUT', `/api/field/entries/${entry.client_id}/photos/${photo.client_photo_id}`, photo.blob, { 'content-type': 'image/jpeg' });
    } catch {
      result.stopped = 'offline';
      return result;
    }
    drain(response);                                        // we only need the status code
    if (response.status === 200 || response.status === 201) {
      await putPhoto({ client_photo_id: photo.client_photo_id, entry_id: photo.entry_id, size: photo.size, uploaded: true });   // drop the Blob: the server has it
      result.sent += 1;
    } else if (response.status === 401) {
      result.stopped = 'signin';
      return result;
    } else {
      result.stopped = 'offline';                           // 403, 404 (entry not synced yet), 429 (rate limit), 5xx: try again next run
      return result;
    }
  }
  return result;
}
