// =====================================================================================================
// public/field/db.js: the phone's local database (IndexedDB) for the field app.
//
// Why it exists: field staff often have no signal. Every entry is saved HERE first, on the phone, and
// sent to the server later. Nothing is ever only in memory, so closing the app or losing power cannot
// lose an entry.
//
// Four stores:
//   entries  one row per field entry. The key is client_id, a random UUID made ON THE PHONE. The server
//            uses that same id to recognise a retry, which is how we avoid duplicates (see sync.js).
//   photos   one row per photo, with the compressed image as a Blob. The key is client_photo_id.
//   meta     small values: the cached project/business lists and the CSRF token.
//   projects projects or businesses ADDED FROM THIS PHONE that the server may not know yet. The key is client_project_id (a UUID made on the phone).
//            An entry recorded against one has the target "local:<client_project_id>"; sync adds the project first, then rewrites the target.
//
// Entry status values:
//   pending   saved on the phone, not yet accepted by the server
//   synced    the server has the entry (photos may still be uploading)
//   conflict  the server has a different version of this record; staff must choose (not built yet)
//   rejected  the server refused it as invalid; staff must fix it
// =====================================================================================================
const DB_NAME = 'srca-field';
const DB_VERSION = 2;                    // 2 adds the projects store; a phone that already has version 1 keeps all its entries and photos
let dbPromise;

export function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        // Only create what is missing, so upgrading from version 1 never touches the entries and photos already saved on the phone.
        if (!db.objectStoreNames.contains('entries')) db.createObjectStore('entries', { keyPath: 'client_id' });
        if (!db.objectStoreNames.contains('photos')) db.createObjectStore('photos', { keyPath: 'client_photo_id' }).createIndex('by_entry', 'entry_id');
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
        if (!db.objectStoreNames.contains('projects')) db.createObjectStore('projects', { keyPath: 'client_project_id' });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  return dbPromise;
}

/** Run one request inside its own transaction and resolve with its result. */
async function run(storeNames, mode, work) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(storeNames, mode);
    const result = work(transaction);
    transaction.oncomplete = () => resolve(result && 'result' in result ? result.result : undefined);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

/** Save an entry AND its photos in ONE transaction: either all of it is saved, or none of it. */
export function saveEntryWithPhotos(entry, photos) {
  return run(['entries', 'photos'], 'readwrite', (t) => {
    t.objectStore('entries').put(entry);
    for (const photo of photos) t.objectStore('photos').put(photo);
  });
}

export const putEntry = (entry) => run('entries', 'readwrite', (t) => t.objectStore('entries').put(entry));
export const getEntry = (id) => run('entries', 'readonly', (t) => t.objectStore('entries').get(id));
export const listEntries = () => run('entries', 'readonly', (t) => t.objectStore('entries').getAll())
  .then((rows) => rows.sort((a, b) => a.created_at.localeCompare(b.created_at)));

export const putProject = (project) => run('projects', 'readwrite', (t) => t.objectStore('projects').put(project));
export const getProject = (id) => run('projects', 'readonly', (t) => t.objectStore('projects').get(id));
export const listProjects = () => run('projects', 'readonly', (t) => t.objectStore('projects').getAll())
  .then((rows) => rows.sort((a, b) => a.created_at.localeCompare(b.created_at)));

export const putPhoto = (photo) => run('photos', 'readwrite', (t) => t.objectStore('photos').put(photo));
export const listPhotos = (entryId) => run('photos', 'readonly', (t) => t.objectStore('photos').index('by_entry').getAll(entryId));

export const getMeta = (key) => run('meta', 'readonly', (t) => t.objectStore('meta').get(key)).then((row) => (row ? row.value : undefined));
export const setMeta = (key, value) => run('meta', 'readwrite', (t) => t.objectStore('meta').put({ key, value }));
