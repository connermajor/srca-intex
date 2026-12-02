// =====================================================================================================
// src/lib/photo-store.js: where field photos are kept, read and written.
//
//   get(key)        -> the bytes, or null if there is no such photo           (used by the public map and the admin review queue)
//   put(key, bytes) -> saves a photo                                          (used by the field app's upload route, src/routes/field.js)
//   remove(key)     -> deletes a photo (used to drop a duplicate copy)
//
//   On AWS (PHOTO_BUCKET is set): a private S3 bucket. CLAUDE.md: uploads live in S3, never on the instance disk,
//     because the disk is wiped on redeploy and each load-balanced instance has its own.
//   On a developer's computer (no PHOTO_BUCKET): photos you upload are kept IN MEMORY (gone when the program stops), and photos are READ from
//     PHOTO_LOCAL_DIR, which defaults to database/sample-photos (generated placeholder pictures for the sample data; no real people).
//   In production with no PHOTO_BUCKET: the site still runs, saving a photo fails with a clear message (503), and nothing is stored on the disk.
//
// The caller decides WHETHER a photo may be shown (src/lib/map-data.js getPublicPhotoKey); this file only moves bytes.
// =====================================================================================================
const fs = require('node:fs/promises');
const path = require('node:path');

const MAX_BYTES = 1024 * 1024;           // same cap as the upload contract: a field photo is about 150 KB, never over 1 MB
// Keys are made by the server ("photos/<random>.jpg"), but check anyway: no "..", no leading slash, no odd characters.
const SAFE_KEY = /^[A-Za-z0-9][A-Za-z0-9/_.-]{0,299}$/;
const KEY_PATTERN = /^photos\/[0-9a-f-]{36}\.jpg$/;   // the only shape of key the upload route makes; also what the server's IAM role may touch
const safe = (key) => SAFE_KEY.test(key) && !key.includes('..');

function createPhotoStore(env = process.env) {
  if (env.PHOTO_BUCKET) return s3Store(env.PHOTO_BUCKET, env.AWS_REGION || 'us-west-2');
  if (env.NODE_ENV === 'production') return unavailableStore();
  const sampleFolder = localStore(env.PHOTO_LOCAL_DIR || path.join(__dirname, '..', '..', 'database', 'sample-photos'));
  const uploaded = memoryStore();
  return {
    kind: 'local',
    async get(key) { return (await uploaded.get(key)) || sampleFolder.get(key); },
    put: uploaded.put, remove: uploaded.remove,
  };
}

/** Everything in memory. Tests use this directly so they can look inside (`files`). */
function memoryStore() {
  const files = new Map();
  return {
    kind: 'memory',
    files,
    async get(key) { return files.has(key) ? files.get(key) : null; },
    async put(key, bytes) { files.set(key, Buffer.from(bytes)); },
    async remove(key) { files.delete(key); },
  };
}

/** Read-only: a folder of sample pictures. */
function localStore(root) {
  const base = path.resolve(root);
  return {
    /** @returns {Promise<Buffer|null>} the bytes, or null if there is no such photo */
    async get(key) {
      if (!safe(key)) return null;
      const file = path.resolve(base, key);
      if (!file.startsWith(base + path.sep)) return null;     // belt and braces: never read outside the folder
      try {
        const stat = await fs.stat(file);
        if (!stat.isFile() || stat.size > MAX_BYTES) return null;
        return await fs.readFile(file);
      } catch { return null; }
    },
  };
}

function s3Store(bucket, region) {
  // Loaded only on AWS, so local development and tests never need AWS credentials. The instance role grants s3:GetObject, PutObject and
  // DeleteObject on photos/* only (docs/is404/aws-setup-guide.md, least privilege). The role's credentials arrive on their own: none in our code.
  const { S3Client, GetObjectCommand, PutObjectCommand, DeleteObjectCommand } = require('@aws-sdk/client-s3');
  const client = new S3Client(region ? { region } : {});
  return {
    kind: 's3',
    async get(key) {
      if (!safe(key)) return null;
      try {
        const res = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
        if (res.ContentLength && res.ContentLength > MAX_BYTES) return null;
        return Buffer.from(await res.Body.transformToByteArray());
      } catch (err) {
        if (err.name === 'NoSuchKey' || err.$metadata?.httpStatusCode === 404) return null;
        throw err;                                           // anything else (permissions, network) is a real error: log it
      }
    },
    async put(key, bytes) {
      await client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: bytes, ContentType: 'image/jpeg', ServerSideEncryption: 'AES256' }));
    },
    async remove(key) { await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key })); },
  };
}

/** In production without a bucket: nothing can be shown, and saving fails loudly instead of quietly losing photos. */
function unavailableStore() {
  console.error('WARNING: PHOTO_BUCKET is not set. Photos cannot be saved or shown until it is (they must go to S3, never the server disk).');
  const fail = () => { throw Object.assign(new Error('Photo storage is not set up (PHOTO_BUCKET is missing).'), { status: 503 }); };
  return { kind: 'unavailable', async get() { return null; }, put: fail, remove: fail };
}

/** True when the bytes start like a JPEG (FF D8 FF). We never trust a file name or a stored content type. */
const isJpeg = (buf) => Buffer.isBuffer(buf) && buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;

module.exports = { createPhotoStore, memoryStore, isJpeg, KEY_PATTERN };
