// =====================================================================================================
// public/field/app.js: the screen of the field app (the form, the list of saved entries, the Send button).
//
// Rules for this file:
//   * It only ever writes text with textContent (never innerHTML), so nothing typed or received can inject HTML.
//   * It saves to the phone first (db.js), then tries to send (sync.js). Being offline is a normal state, not an error.
//   * Everything the user sees must work without video or large downloads.
// =====================================================================================================
import { saveEntryWithPhotos, listEntries, listPhotos, getMeta } from './db.js';
import { compressImage } from './image.js';
import { syncAll, refreshLookups } from './sync.js';

const $ = (id) => document.getElementById(id);
const form = $('entry-form');

// Which number boxes each entry type needs. (The brief: people served, employees, hours, monthly revenue.)
const METRICS_BY_TYPE = {
  visit: [],
  people_served: ['people_served'],
  business_metrics: ['employees', 'hours', 'monthly_revenue'],
  story: [],
};
const ALL_METRICS = ['people_served', 'employees', 'hours', 'monthly_revenue'];

let location = null;          // { lat, lng, accuracy } once the phone gives us a position
let pendingPhotos = [];       // compressed photos chosen for the entry being filled in

// ---- small helpers ----------------------------------------------------------------------------------
function setText(id, text) { $(id).textContent = text; }
const todayLocal = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };

function updateOnlineLine() {
  setText('online-line', navigator.onLine ? 'Online. Entries are sent automatically.' : 'Offline. Entries are saved on this phone and sent when you are back online.');
}

// ---- the project/business dropdown ---------------------------------------------------------------------
async function fillLookups() {
  const lookups = await getMeta('lookups');
  const select = $('target');
  select.replaceChildren(new Option('Choose One', ''));
  if (!lookups || (!lookups.projects.length && !lookups.businesses.length)) {
    setText('lookup-help', 'Connect to the internet once so the project and business lists can be saved on this phone.');
    return;
  }
  setText('lookup-help', '');
  for (const p of lookups.projects) select.append(new Option(`Project: ${p.name}`, `project:${p.id}`));
  for (const b of lookups.businesses) select.append(new Option(`Business: ${b.name}`, `business:${b.id}`));
}

// ---- location ----------------------------------------------------------------------------------------
function captureLocation() {
  setText('location-line', 'Finding your location…');
  if (!('geolocation' in navigator)) { setText('location-line', 'This phone cannot share a location. The entry will be flagged for review.'); return; }
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      location = { lat: Number(pos.coords.latitude.toFixed(6)), lng: Number(pos.coords.longitude.toFixed(6)), accuracy: Math.round(pos.coords.accuracy) };
      setText('location-line', `Location saved (about ${location.accuracy} meters).`);
    },
    () => { location = null; setText('location-line', 'No location yet. You can still save; the entry will be flagged for review.'); },
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
}

// ---- which fields are visible ---------------------------------------------------------------------------
function showMetricsForType() {
  const needed = METRICS_BY_TYPE[$('entry-type').value] || [];
  for (const name of ALL_METRICS) $(`row-${name}`).hidden = !needed.includes(name);
}

function showConsentRows() {
  const hasPhotos = pendingPhotos.length > 0;
  const isStory = $('entry-type').value === 'story';
  $('consent-block').hidden = !(hasPhotos || isStory);
  $('guardian-row').hidden = !$('has-child').checked;
}

// ---- photos ---------------------------------------------------------------------------------------------
async function onPhotosChosen(event) {
  const files = [...event.target.files];
  event.target.value = '';
  for (const file of files) {
    try {
      const blob = await compressImage(file);
      pendingPhotos.push({ client_photo_id: crypto.randomUUID(), blob, size: blob.size });
    } catch (err) {
      setText('form-error', err.message);
    }
  }
  renderPendingPhotos();
  showConsentRows();
}

function renderPendingPhotos() {
  const list = $('photo-list');
  list.replaceChildren();
  pendingPhotos.forEach((photo, index) => {
    const item = document.createElement('li');
    item.textContent = `Photo ${index + 1}: ${Math.round(photo.size / 1024)} KB `;
    const remove = document.createElement('button');
    remove.type = 'button'; remove.textContent = 'Remove';
    remove.addEventListener('click', () => { pendingPhotos.splice(index, 1); renderPendingPhotos(); showConsentRows(); });
    item.append(remove);
    list.append(item);
  });
}

// ---- validating and saving ------------------------------------------------------------------------------
function readForm() {
  const type = $('entry-type').value;
  const metrics = {};
  for (const name of METRICS_BY_TYPE[type] || []) {
    const raw = $(name).value.trim();
    metrics[name] = raw === '' ? null : Number(raw);
  }
  return {
    target: $('target').value,
    pillar: $('pillar').value,
    entry_type: type,
    entry_date: $('entry-date').value,
    location,
    location_missing: !location,
    metrics,
    note: $('note').value.trim(),
    consent: {
      recorded: $('consent').checked,
      names: $('consent-names').value.trim(),
      includes_child: $('has-child').checked,
      guardian_consent: $('guardian').checked,
    },
    photo_count: pendingPhotos.length,
    recorded_at: new Date().toISOString(),
  };
}

/** @returns {string|null} a message for the person, or null when the entry is fine to save */
function problemWith(data) {
  if (!data.target) return 'Choose the project or business.';
  if (!data.pillar) return 'Choose the pillar.';
  if (!data.entry_type) return 'Choose the entry type.';
  if (!data.entry_date) return 'Enter the date.';
  for (const [name, value] of Object.entries(data.metrics)) {
    if (value === null || Number.isNaN(value) || value < 0) return `Enter a number for ${name.replaceAll('_', ' ')}.`;
  }
  const needsConsent = data.photo_count > 0 || data.entry_type === 'story';
  if (needsConsent && !data.consent.recorded) return 'Photos and stories need consent. Tick the consent box and write who gave it.';
  if (needsConsent && !data.consent.names) return 'Write the names of the people who gave consent.';
  if (data.consent.includes_child && !data.consent.guardian_consent) return 'A photo or story of a child needs a guardian’s consent.';
  return null;
}

async function onSave(event) {
  event.preventDefault();
  setText('form-error', '');
  const data = readForm();
  const problem = problemWith(data);
  if (problem) { setText('form-error', problem); return; }
  const entry = { client_id: crypto.randomUUID(), created_at: new Date().toISOString(), status: 'pending', server_id: null, error: null, data };
  const photos = pendingPhotos.map((p) => ({ ...p, entry_id: entry.client_id, uploaded: false }));
  try {
    await saveEntryWithPhotos(entry, photos);
  } catch {
    setText('form-error', 'This phone could not save the entry (storage may be full). Nothing was saved.');
    return;
  }
  pendingPhotos = [];
  form.reset();
  $('entry-date').value = todayLocal();
  renderPendingPhotos(); showMetricsForType(); showConsentRows(); captureLocation();
  setText('form-ok', 'Saved on this phone.');
  await renderEntries();
  trySync();
}

// ---- the list of saved entries --------------------------------------------------------------------------
const STATUS_TEXT = { pending: 'Waiting to send', synced: 'Sent', conflict: 'Needs a decision', rejected: 'Needs fixing' };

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
    const item = document.createElement('li');
    item.dataset.status = entry.status;
    item.dataset.photosLeft = String(photosLeft);
    item.textContent = `${entry.data.entry_date}, ${entry.data.entry_type.replaceAll('_', ' ')}, ${photos.length} photo${photos.length === 1 ? '' : 's'}: ${status}`;
    if (entry.error) item.textContent += `. ${entry.error}`;
    items.push(item);
  }
  $('entry-list').replaceChildren(...items);
  setText('queue-line', waiting === 0 ? (entries.length ? 'Everything has been sent.' : 'No entries yet.') : `${waiting} waiting to send.`);
}

// ---- sending ----------------------------------------------------------------------------------------------
async function trySync() {
  if (!navigator.onLine) return;
  const summary = await syncAll(renderEntries);
  const needsSignIn = summary.stopped === 'signin';
  if (needsSignIn) setText('sync-line', 'Please sign in again to send. Your entries are safe on this phone.');
  else setText('sync-line', '');
  $('signin-link').hidden = !needsSignIn;          // a link to the real sign-in page; it brings you back here afterwards
  await renderEntries();
}

// ---- start up ---------------------------------------------------------------------------------------------
async function start() {
  $('entry-date').value = todayLocal();
  updateOnlineLine();
  await fillLookups();
  await renderEntries();
  showMetricsForType(); showConsentRows(); captureLocation();

  form.addEventListener('submit', onSave);
  $('photos').addEventListener('change', onPhotosChosen);
  $('entry-type').addEventListener('change', () => { showMetricsForType(); showConsentRows(); });
  $('has-child').addEventListener('change', showConsentRows);
  $('retry-location').addEventListener('click', captureLocation);
  $('send-now').addEventListener('click', trySync);

  window.addEventListener('online', async () => { updateOnlineLine(); try { await refreshLookups(); await fillLookups(); } catch { /* signed out */ } trySync(); });
  window.addEventListener('offline', updateOnlineLine);
  setInterval(trySync, 30000);          // a gentle retry while the app is open

  if (navigator.onLine) {
    try { await refreshLookups(); await fillLookups(); } catch (err) { if (err.signin) { setText('sync-line', 'Please sign in to load the project list and to send entries.'); $('signin-link').hidden = false; } }
    trySync();
  }
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/field/sw.js', { scope: '/field/' }).catch(() => {});
start();
