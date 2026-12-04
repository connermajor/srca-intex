// =====================================================================================================
// public/field/app.js: the screens of the field app.
//
// Design: ONE STEP PER SCREEN. Home has three big buttons (New Entry, Entry History, Sync Entries). A new entry walks through
//   project -> photos -> numbers -> consent (only with photos) -> check and save.
// There is no "entry type" question either (2026-12-03): field staff found the four types confusing. The type is worked out from what they
// enter, and stored with the same codes as before, so admin review and the public counts work unchanged:
//   a business with its three numbers -> business_metrics;  a project with a people count -> people_served;  no numbers -> visit.
// ("story" is no longer offered: a quote goes in the note. Entries saved as a story by the older app still sync; the server still accepts it.)
// There is no pillar question: a project belongs to exactly one pillar, so the project decides it. The pillar is asked only when a worker
// adds a new project from the phone ("Add a New One"). Photos come right after the project because taking them is what people do on site.
// Each choice is a big button with a picture and is taken the moment it is tapped, because many field staff do not read easily.
// The screen shown is named in the address (#/photos), so the phone's own Back button works. The entry being filled in lives in memory
// (`draft`) until Save; only then is it written to the phone's database.
//
// Rules for this file:
//   * It only ever writes text with textContent (never innerHTML), so nothing typed or received can inject HTML.
//   * It saves to the phone first (db.js), then tries to send (sync.js). Being offline is a normal state, not an error.
//   * Everything the user sees must work without video or large downloads.
// =====================================================================================================
import { saveEntryWithPhotos, listEntries, listPhotos, getMeta, listProjects, putProject } from './db.js';
import { compressImage } from './image.js';
import { syncAll, refreshLookups } from './sync.js';

const $ = (id) => document.getElementById(id);

// Which number boxes each stored entry type has. (The brief: people served, employees, hours, monthly revenue.)
const METRICS_BY_TYPE = {
  visit: [],
  people_served: ['people_served'],
  business_metrics: ['employees', 'hours', 'monthly_revenue'],
  story: [],
};
const ALL_METRICS = ['people_served', 'employees', 'hours', 'monthly_revenue'];
const METRIC_LABELS = { people_served: 'People Served', employees: 'Employees', hours: 'Hours', monthly_revenue: 'Revenue (SBD)' };
const PILLARS = { education: ['Education', '/field/pillar-education.jpg'], basic_human_needs: ['Clean Water & Shelter', '/field/pillar-basic-needs.jpg'], job_creation: ['Small-Business Job Creation', '/field/pillar-jobs.jpg'] };
const TYPES = { visit: ['Visit', 'i-visit'], people_served: ['People Served', 'i-people'], business_metrics: ['Business Numbers', 'i-chart'], story: ['Story', 'i-story'] };

// The steps of a new entry, in order. "numbers" and "consent" are skipped when they do not apply.
const STEPS = ['project', 'photos', 'numbers', 'consent', 'review'];

/** The number boxes shown for the chosen project: a business reports its business numbers, any other project the people it served. */
const boxesFor = () => (draft.targetKind === 'business' || draft.pillar === 'job_creation' ? METRICS_BY_TYPE.business_metrics : METRICS_BY_TYPE.people_served);
/** The stored type, from the numbers given: all boxes filled means the numbers kind, none filled means a plain visit. */
const typeFor = (metrics) => (Object.keys(metrics).length === 0 ? 'visit' : boxesFor() === METRICS_BY_TYPE.business_metrics ? 'business_metrics' : 'people_served');

let gps = null;               // { lat, lng, accuracy } once the phone gives us a position
let signedOut = false;        // true when the server said "sign in" the last time we asked
let draft = newDraft();       // the entry being filled in

// A blank entry in progress. Everything the person picks lives here, in memory, until they press Save; only then does it go into the phone's database (so a half-finished entry is never sent).
function newDraft() {
  return { target: '', targetLabel: '', targetKind: '', pillar: '', type: '', metrics: {}, photos: [], photosDone: false,
    consent: { recorded: false, names: '', includes_child: false, guardian_consent: false } };
}

// ---- small helpers ----------------------------------------------------------------------------------
function setText(id, text) { $(id).textContent = text; }
const todayLocal = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const kindLabel = (kind) => (kind === 'business' ? 'Business' : 'Project');

/** A picture from the sprite in index.html, e.g. icon('i-check'). Decorative: the words next to it say the same thing. */
function icon(id) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', 'icon'); svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(ns, 'use'); use.setAttribute('href', `#${id}`);
  svg.append(use);
  return svg;
}

// The Online / Offline badge in the header. Offline is a normal state for this app, so it is shown calmly, not as an error.
function updateOnlineLine() {
  $('net-status').dataset.online = String(navigator.onLine);
  setText('net-text', navigator.onLine ? 'Online' : 'Offline');
  $('howto').hidden = !navigator.onLine;          // the how-to video page needs a connection (and ideally Wi-Fi)
}

// ---- moving between screens ---------------------------------------------------------------------------
const needsNumbers = () => (METRICS_BY_TYPE[draft.type] || []).length > 0;
const needsConsent = () => draft.photos.length > 0;
const stepApplies = (step) => (step === 'consent' ? needsConsent() : true);

// Has this step been answered yet? Used by show() to stop someone landing on a later step by reloading or pressing Back.
function stepDone(step) {
  switch (step) {
    case 'project': return Boolean(draft.target);
    case 'numbers': return Boolean(draft.type);       // set when the numbers screen is passed (blank boxes make a visit)
    case 'photos': return draft.photosDone;
    case 'consent': return consentProblem() === null;
    default: return false;
  }
}
// Moving forward and back skips the steps that do not apply (the consent step exists only when there are photos).
const nextStep = (from) => STEPS.slice(STEPS.indexOf(from) + 1).find(stepApplies) || 'review';
const prevStep = (from) => STEPS.slice(0, STEPS.indexOf(from)).reverse().find(stepApplies) || 'home';
// Changing screens means changing the address (#/photos). That makes the phone's own Back button work, and a reload returns to the same step.
const go = (screen) => { window.location.hash = screen === 'home' ? '#/' : `#/${screen}`; };

const screens = () => [...document.querySelectorAll('section[data-screen]')];
let current = 'home';

// Draw the screen named in the address: hide the others, number the step, run that screen's setup (PREPARE), and move focus to its heading so a screen reader announces it.
function show() {
  let name = window.location.hash.replace(/^#\/?/, '') || 'home';
  if (!screens().some((s) => s.dataset.screen === name)) name = 'home';
  if (STEPS.includes(name)) {
    // Opened a step directly (a reload, or Back after saving): go to the first step that still needs an answer.
    const missing = STEPS.slice(0, STEPS.indexOf(name)).find((s) => stepApplies(s) && !stepDone(s));
    if (missing) { window.location.replace(`#/${missing}`); return; }
    if (!stepApplies(name)) { window.location.replace(`#/${nextStep(name)}`); return; }
  }
  current = name;
  for (const s of screens()) s.hidden = s.dataset.screen !== name;
  document.body.dataset.current = name;          // not data-screen: that marks the screens themselves
  const section = document.querySelector(`[data-screen="${name}"]`);
  const counter = section.querySelector('.step-count');
  // No "of 7": the total changes as steps turn on or off (photos bring the consent step), and a growing total confuses people.
  if (counter) counter.textContent = `Step ${STEPS.filter(stepApplies).indexOf(name) + 1}`;
  PREPARE[name]?.();
  const heading = section.querySelector('h2');
  document.title = `${heading.textContent} - SR&C Field App`;
  heading.focus();                    // screen readers announce the new screen
  window.scrollTo(0, 0);
}

// What each screen needs done when it opens (fill its lists, show only the number boxes this project needs, and so on).
const PREPARE = {
  project: () => fillLookups(),
  numbers: () => {
    const needed = boxesFor();
    for (const name of ALL_METRICS) {
      $(`row-${name}`).hidden = !needed.includes(name);
      $(name).value = draft.metrics[name] ?? '';
    }
    setText('numbers-error', '');
  },
  photos: () => renderPendingPhotos(),
  consent: () => { $('guardian-row').hidden = !$('has-child').checked; setText('consent-error', ''); },
  review: () => renderSummary(),
  history: () => renderEntries(),
  sync: () => { renderEntries(); showSyncState(); },
  'add-project': () => setText('np-error', ''),
};

// Mark one big picture button as chosen (aria-pressed), and the rest as not.
function markPressed(selector, key, value) {
  for (const b of document.querySelectorAll(selector)) b.setAttribute('aria-pressed', String(b.dataset[key] === value));
}

// New Entry: throw away any old draft, start a fresh one dated today, ask the phone for its position in the background, and begin at the project step.
function startNewEntry() {
  for (const p of draft.photos) URL.revokeObjectURL(p.url);
  draft = newDraft();
  for (const id of ['consent', 'has-child', 'guardian']) $(id).checked = false;
  $('consent-names').value = ''; $('note').value = ''; $('entry-date').value = todayLocal();
  captureLocation();
  go('project');
}

// ---- step 1: project or business -----------------------------------------------------------------------
/** The lists the server sent (cached on the phone), plus projects or businesses added on THIS phone that the server may not list yet. */
async function fillLookups() {
  const lookups = (await getMeta('lookups')) || { projects: [], businesses: [] };
  const projects = await listProjects();
  // The project chosen on this phone may have just reached the server and got its real number: follow it.
  if (draft.target.startsWith('local:')) {
    const mine = projects.find((p) => p.client_project_id === draft.target.slice('local:'.length));
    if (mine && mine.status === 'synced' && mine.server_id) draft.target = `${mine.kind}:${mine.server_id}`;
  }
  const buttons = [];
  const known = new Set();
  // pillar: the project's own pillar, which the entry takes. A list saved on the phone by an older version has no pillar; then the entry
  // goes without one, which is fine, because the server always takes the pillar from the project itself (src/routes/field.js).
  const add = (kind, name, value, note, pillar) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'choice';
    Object.assign(b.dataset, { target: value, kind, label: name, pillar: pillar || (kind === 'business' ? 'job_creation' : '') });
    b.setAttribute('aria-pressed', String(draft.target === value));
    const text = document.createElement('span'); text.className = 'choice-text';
    const strong = document.createElement('span'); strong.textContent = name;
    const small = document.createElement('small'); small.textContent = note || kindLabel(kind);
    text.append(strong, small);
    b.append(icon(kind === 'business' ? 'i-business' : 'i-project'), text);
    buttons.push(b); known.add(value);
  };
  for (const p of lookups.projects) add('project', p.name, `project:${p.id}`, '', p.pillar);
  for (const b of lookups.businesses) add('business', b.name, `business:${b.id}`, '', 'job_creation');
  for (const p of projects) {
    if (p.status === 'synced' && p.server_id) {              // the server has it; show it even before the next list refresh brings it
      if (!known.has(`${p.kind}:${p.server_id}`)) add(p.kind, p.name, `${p.kind}:${p.server_id}`, '', p.pillar);
    } else if (p.status === 'pending') {
      add(p.kind, p.name, `local:${p.client_project_id}`, `${kindLabel(p.kind)}. New: added when you are online`, p.pillar);
    }
  }
  $('project-list').replaceChildren(...buttons);

  $('signin-notice').hidden = !signedOut;
  if (buttons.length) setText('lookup-help', '');
  else if (signedOut) setText('lookup-help', 'The list could not load because you are not signed in. Sign in, or add a new one below.');
  else if (navigator.onLine) setText('lookup-help', 'Nothing has been added yet. Add a new one below, or ask office staff to add it.');
  else setText('lookup-help', 'Connect to the internet once so the list can be saved on this phone. You can also add a new one below.');
}

// A project or business was tapped. It decides the pillar, so there is no pillar question. Choosing a different one clears the numbers, because each kind has different number boxes.
function onProjectChosen(event) {
  const b = event.target.closest('button[data-target]');
  if (!b) return;
  if (draft.target !== b.dataset.target) { draft.type = ''; draft.metrics = {}; }   // other project, other number boxes: ask them again
  draft.target = b.dataset.target; draft.targetLabel = b.dataset.label; draft.targetKind = b.dataset.kind;
  draft.pillar = b.dataset.pillar;          // the project decides the pillar, so it is never asked here
  go(nextStep('project'));
}

/** "Add a New One": saved on the phone at once; sync adds it to the server first, then the entries that use it. */
async function onAddProject(event) {
  event.preventDefault();
  setText('np-error', '');
  const name = $('np-name').value.replace(/\s+/g, ' ').trim();
  const pillar = document.querySelector('#np-pillars [aria-pressed="true"]')?.dataset.npPillar || '';
  const town = $('np-town').value.replace(/\s+/g, ' ').trim(), province = $('np-province').value.replace(/\s+/g, ' ').trim();
  if (name.length < 2) { setText('np-error', 'Enter the name (at least 2 letters).'); return; }
  if (!pillar) { setText('np-error', 'Choose the pillar. Small-Business Job Creation means a business.'); return; }
  if ((town && !province) || (province && !town)) { setText('np-error', 'Enter both the town and the province, or leave both blank.'); return; }
  const project = { client_project_id: crypto.randomUUID(), created_at: new Date().toISOString(), status: 'pending', server_id: null, error: null,
    kind: pillar === 'job_creation' ? 'business' : 'project', name, pillar, town, province };
  try { await putProject(project); } catch { setText('np-error', 'This phone could not save it (storage may be full). Nothing was saved.'); return; }
  $('np-form').reset();
  markPressed('#np-pillars [data-np-pillar]', 'npPillar', '');
  // Use it for the entry being recorded, and go on to the step after the project (replace: Back must not reopen this form).
  draft.type = ''; draft.metrics = {};
  draft.target = `local:${project.client_project_id}`; draft.targetLabel = name; draft.targetKind = project.kind; draft.pillar = pillar;
  window.location.replace(`#/${nextStep('project')}`);
  trySync();
}

// ---- numbers ----------------------------------------------------------------------------------------
/** @returns {string|null} a message for the person, or null when every number this type needs is there */
function metricsProblem(metrics = draft.metrics, type = draft.type) {
  for (const name of METRICS_BY_TYPE[type] || []) {
    const value = metrics[name];
    if (typeof value !== 'number' || Number.isNaN(value) || value < 0) return `Enter a number for ${name.replaceAll('_', ' ')}.`;
  }
  return null;
}

// The numbers step. A project asks for people served, a business for three numbers (employees, hours, revenue). All blank means a plain visit, and a business gives all three or none, because a month's report is only useful whole.
function onNumbersNext(event) {
  event.preventDefault();
  const boxes = boxesFor();
  const filled = boxes.filter((name) => $(name).value.trim() !== '');
  // All blank is a visit. A business gives all three numbers or none, because a month's report is only useful whole.
  if (filled.length > 0 && filled.length < boxes.length) { setText('numbers-error', 'Fill in all three numbers, or leave all three empty.'); return; }
  const metrics = {};
  for (const name of filled) metrics[name] = Number($(name).value.trim());
  const type = typeFor(metrics);
  const problem = metricsProblem(metrics, type);
  if (problem) { setText('numbers-error', problem); return; }
  draft.metrics = metrics; draft.type = type;
  go(nextStep('numbers'));
}

// ---- photos (step 2) ---------------------------------------------------------------------------------------
async function onPhotosChosen(event) {
  const files = [...event.target.files];
  event.target.value = '';
  setText('photos-error', '');
  for (const file of files) {
    try {
      const blob = await compressImage(file);
      draft.photos.push({ client_photo_id: crypto.randomUUID(), blob, size: blob.size, url: URL.createObjectURL(blob) });
    } catch (err) {
      setText('photos-error', err.message);
    }
  }
  renderPendingPhotos();
}

// Show the photos taken so far, each with a Remove button. They are already shrunk (image.js) and live in memory until Save.
function renderPendingPhotos() {
  const items = draft.photos.map((photo, index) => {
    const item = document.createElement('li');
    const img = document.createElement('img');
    img.src = photo.url; img.alt = `Photo ${index + 1}`;
    const remove = document.createElement('button');
    remove.type = 'button'; remove.className = 'secondary'; remove.textContent = 'Remove';
    remove.setAttribute('aria-label', `Remove photo ${index + 1}`);
    remove.addEventListener('click', () => { URL.revokeObjectURL(photo.url); draft.photos.splice(index, 1); renderPendingPhotos(); });
    item.append(img, remove);
    return item;
  });
  $('photo-list').replaceChildren(...items);
  setText('photos-next', draft.photos.length ? 'Next' : 'Skip: No Photos');
}

// ---- consent ------------------------------------------------------------------------------------------
function readConsent() {
  return { recorded: $('consent').checked, names: $('consent-names').value.trim(), includes_child: $('has-child').checked, guardian_consent: $('guardian').checked };
}

/** @returns {string|null} */
function consentProblem(consent = draft.consent) {
  if (!needsConsent()) return null;
  if (!consent.recorded) return 'Photos and stories need consent. Tick the box and write who gave it.';
  if (!consent.names) return 'Write the names of the people who gave consent.';
  if (consent.includes_child && !consent.guardian_consent) return 'A photo or story of a child needs a guardian’s consent.';
  return null;
}

// The consent step is shown only when there are photos. Nothing moves on until consent is ticked, names are written, and a child's photo has a guardian's consent: the same rules the server enforces again.
function onConsentNext(event) {
  event.preventDefault();
  const consent = readConsent();
  const problem = consentProblem(consent);
  if (problem) { setText('consent-error', problem); return; }
  draft.consent = consent;
  go('review');
}

// ---- check and save --------------------------------------------------------------------------------
function summaryRow(picture, text, step) {
  const li = document.createElement('li');
  const label = document.createElement('span'); label.textContent = text;
  const change = document.createElement('button');
  change.type = 'button'; change.className = 'secondary'; change.textContent = 'Change';
  change.setAttribute('aria-label', `Change: ${text}`);
  change.addEventListener('click', () => go(step));
  li.append(picture, label, change);
  return li;
}

function renderSummary() {
  const rows = [];
  rows.push(summaryRow(icon(draft.targetKind === 'business' ? 'i-business' : 'i-project'), draft.targetLabel, 'project'));
  if (PILLARS[draft.pillar]) {                    // shown so people can check it; it changes only with the project
    const [pillarName, pillarImage] = PILLARS[draft.pillar];
    const img = document.createElement('img'); img.src = pillarImage; img.alt = ''; img.width = 32; img.height = 32;
    rows.push(summaryRow(img, pillarName, 'project'));
  }
  const numbers = needsNumbers() ? METRICS_BY_TYPE[draft.type].map((m) => `${METRIC_LABELS[m]}: ${draft.metrics[m]}`).join(', ') : 'Visit, no numbers';
  rows.push(summaryRow(icon(needsNumbers() ? 'i-chart' : 'i-visit'), numbers, 'numbers'));
  rows.push(summaryRow(icon('i-camera'), draft.photos.length ? `${draft.photos.length} photo${draft.photos.length === 1 ? '' : 's'}` : 'No photos', 'photos'));
  $('summary').replaceChildren(...rows);
  if (!$('entry-date').value) $('entry-date').value = todayLocal();
  setText('form-error', '');
}

// Ask the phone for its position once per entry. If it cannot or will not, the entry is still saved but flagged for review, so a missing GPS never blocks field work.
function captureLocation() {
  setText('location-line', 'Finding your location…');
  if (!('geolocation' in navigator)) { setText('location-line', 'This phone cannot share a location. The entry will be flagged for review.'); return; }
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      gps = { lat: Number(pos.coords.latitude.toFixed(6)), lng: Number(pos.coords.longitude.toFixed(6)), accuracy: Math.round(pos.coords.accuracy) };
      setText('location-line', `Location saved (about ${gps.accuracy} meters).`);
    },
    () => { gps = null; setText('location-line', 'No location yet. You can still save; the entry will be flagged for review.'); },
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
}

/** The whole entry, in the shape the server expects (docs/field-api.md). */
function entryData() {
  const consent = needsConsent() ? draft.consent : { recorded: false, names: '', includes_child: false, guardian_consent: false };
  const metrics = {};
  for (const name of METRICS_BY_TYPE[draft.type] || []) metrics[name] = draft.metrics[name];
  return {
    target: draft.target,
    pillar: draft.pillar || undefined,            // informational only: the server takes the pillar from the project
    entry_type: draft.type,
    entry_date: $('entry-date').value,
    location: gps,
    location_missing: !gps,
    metrics,
    note: $('note').value.trim(),
    consent,
    photo_count: draft.photos.length,
    recorded_at: new Date().toISOString(),
  };
}

/** @returns {string|null} a message for the person, or null when the entry is fine to save */
function problemWith(data) {
  if (!data.target) return 'Choose the project or business.';
  if (!data.entry_type) return 'Go back to the numbers step.';
  if (!data.entry_date) return 'Enter the date.';
  return metricsProblem() || consentProblem();
}

// Save to the PHONE first. The entry gets an id made right here (crypto.randomUUID), which is what lets a retried send be recognised and never duplicated. The save button is switched off while saving so a double tap cannot save it twice. Then sending is tried (trySync); if there is no signal that simply waits.
async function onSave(event) {
  event.preventDefault();
  setText('form-error', '');
  const data = entryData();
  const problem = problemWith(data);
  if (problem) { setText('form-error', problem); return; }
  // `label` is only for the history list on this phone; it is not sent (sync.js sends client_id plus `data`).
  const entry = { client_id: crypto.randomUUID(), created_at: new Date().toISOString(), status: 'pending', server_id: null, error: null, label: draft.targetLabel, data };
  const photos = draft.photos.map(({ client_photo_id, blob, size }) => ({ client_photo_id, blob, size, entry_id: entry.client_id, uploaded: false }));
  $('save-entry').disabled = true;                // a double tap must not save the entry twice
  try {
    await saveEntryWithPhotos(entry, photos);
  } catch {
    setText('form-error', 'This phone could not save the entry (storage may be full). Nothing was saved.');
    return;
  } finally {
    $('save-entry').disabled = false;
  }
  for (const p of draft.photos) URL.revokeObjectURL(p.url);
  draft = newDraft();
  setText('saved-line', navigator.onLine ? 'It is being sent now.' : 'It will be sent when you are online.');
  window.location.replace('#/saved');              // Back from "Saved" must not reopen the entry that was just saved
  await renderEntries();
  trySync();
}

// ---- entry history and the waiting count ------------------------------------------------------------------
const STATUS_TEXT = { pending: 'Waiting to send', synced: 'Sent', conflict: 'Needs a decision', rejected: 'Needs fixing' };

// Draw the history list and the waiting counts from the phone's database. An entry counts as waiting until it AND all its photos are sent.
async function renderEntries() {
  const entries = (await listEntries()).reverse();
  const items = [];             // built off-screen, then swapped in ONE step: two overlapping redraws can then never interleave and show an entry twice
  let waiting = 0;
  for (const entry of entries) {
    const photos = await listPhotos(entry.client_id);
    const photosLeft = photos.filter((p) => !p.uploaded).length;
    let status = STATUS_TEXT[entry.status] || entry.status;
    if (entry.status === 'synced' && photosLeft > 0) status = `Sent. ${photosLeft} photo${photosLeft === 1 ? '' : 's'} waiting`;
    if (entry.status === 'pending' || photosLeft > 0) waiting += 1;
    const problem = entry.status === 'conflict' || entry.status === 'rejected';
    const done = entry.status === 'synced' && photosLeft === 0;
    const item = document.createElement('li');
    item.dataset.status = entry.status;
    item.dataset.photosLeft = String(photosLeft);
    item.dataset.state = problem ? 'problem' : done ? 'sent' : 'waiting';
    const text = document.createElement('span');
    const type = TYPES[entry.data.entry_type]?.[0] || entry.data.entry_type;
    text.textContent = `${entry.label ? `${entry.label}: ` : ''}${type}, ${photos.length} photo${photos.length === 1 ? '' : 's'}`;
    const detail = document.createElement('small');
    detail.textContent = `${entry.data.entry_date}. ${status}${entry.error ? `. ${entry.error}` : ''}`;
    text.append(detail);
    item.append(icon(problem ? 'i-warn' : done ? 'i-check' : 'i-history'), text);
    items.push(item);
  }
  $('entry-list').replaceChildren(...items);
  setText('queue-line', waiting === 0 ? (entries.length ? 'Everything has been sent.' : 'No entries yet.') : `${waiting} waiting to send.`);
  setText('sync-count', waiting === 0 ? 'Everything has been sent.' : `${waiting} waiting to send.`);
  $('sync-count').dataset.waiting = String(waiting);
  setText('home-waiting', waiting === 0 ? 'All sent' : `${waiting} waiting`);
  $('home-waiting').dataset.waiting = String(waiting);
}

// ---- sending ----------------------------------------------------------------------------------------------
let syncNote = '';

// The one-line message on the Sync screen: the last result, or a reassurance that entries are safe on the phone when offline.
function showSyncState() {
  setText('sync-line', navigator.onLine ? syncNote : 'You are offline. Your entries are safe on this phone and will be sent when you are online.');
  $('signin-link').hidden = !signedOut;
}

/** Show that a send is running: the button greys out, its icon spins and it says "Sending…" (a person who taps and sees nothing taps again, or gives up). */
function setSending(on) {
  const button = $('send-now');
  button.disabled = on; button.classList.toggle('busy', on); button.setAttribute('aria-busy', on ? 'true' : 'false');
  setText('send-label', on ? 'Sending…' : 'Send Now');
}
const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// Press Send Now (or run automatically after a save and when the signal returns). Shows that it is working, runs syncAll (sync.js), then turns the result (done, sign in again, offline, nothing waiting) into one plain sentence.
async function trySync() {
  if (!navigator.onLine) { showSyncState(); return; }
  setSending(true);
  syncNote = 'Sending… please keep this screen open.'; showSyncState();
  let summary;
  try {
    // The 600 ms floor is on purpose: with nothing waiting, a send finishes instantly and the spinner would never be seen.
    [summary] = await Promise.all([syncAll(renderEntries), pause(600)]);
  } finally { setSending(false); }
  if (summary.stopped === 'signin') { signedOut = true; syncNote = 'Please sign in again to send. Your entries are safe on this phone.'; }
  else if (summary.stopped === 'offline') syncNote = 'Could not reach the server. It will try again soon.';
  else if (summary.stopped === 'busy') syncNote = 'Already sending. Please wait a moment.';
  else if (summary.sent === 0 && summary.photos === 0) syncNote = 'Nothing was waiting. Everything has been sent.';
  else syncNote = `Done. Sent ${plural(summary.sent, 'entry', 'entries')}${summary.photos ? ` and ${plural(summary.photos, 'photo', 'photos')}` : ''}.`;
  showSyncState();
  await fillLookups();
  await renderEntries();
}

// ---- start up ---------------------------------------------------------------------------------------------
async function start() {
  $('entry-date').value = todayLocal();
  updateOnlineLine();
  // Buttons are wired BEFORE anything is awaited, so a quick tap on a slow phone is never lost.
  $('go-new').addEventListener('click', startNewEntry);
  $('again').addEventListener('click', startNewEntry);
  $('project-list').addEventListener('click', onProjectChosen);
  $('np-pillars').addEventListener('click', (event) => {
    const b = event.target.closest('button[data-np-pillar]');
    if (b) markPressed('#np-pillars [data-np-pillar]', 'npPillar', b.dataset.npPillar);
  });
  $('np-form').addEventListener('submit', onAddProject);
  $('numbers-form').addEventListener('submit', onNumbersNext);
  $('photos').addEventListener('change', onPhotosChosen);
  $('photos-next').addEventListener('click', () => { draft.photosDone = true; go(nextStep('photos')); });
  $('has-child').addEventListener('change', () => { $('guardian-row').hidden = !$('has-child').checked; });
  $('consent-form').addEventListener('submit', onConsentNext);
  $('entry-form').addEventListener('submit', onSave);
  $('retry-location').addEventListener('click', captureLocation);
  $('send-now').addEventListener('click', trySync);
  for (const b of document.querySelectorAll('[data-back]')) {
    b.addEventListener('click', () => go(b.dataset.back || (STEPS.includes(current) ? prevStep(current) : 'home')));
  }
  // Wire the app together: the address picks the screen, and the online and offline events keep the badge and the sync line honest.
  window.addEventListener('hashchange', show);

  window.addEventListener('online', async () => { updateOnlineLine(); try { await refreshLookups(); signedOut = false; } catch (err) { if (err.signin) signedOut = true; } await fillLookups(); trySync(); });
  window.addEventListener('offline', () => { updateOnlineLine(); showSyncState(); });
  setInterval(trySync, 30000);          // a gentle retry while the app is open

  show();
  captureLocation();
  await fillLookups();
  await renderEntries();
  if (navigator.onLine) {
    try { await refreshLookups(); signedOut = false; } catch (err) { if (err.signin) { signedOut = true; syncNote = 'Please sign in to load the project list and to send entries.'; showSyncState(); } }
    await fillLookups();
    trySync();
  }
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/field/sw.js', { scope: '/field/' }).catch(() => {});
start();
