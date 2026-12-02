// =====================================================================================================
// src/lib/photo-store.js: where uploaded photos live.
//
// On AWS the photos go to a private S3 bucket (PHOTO_BUCKET). They NEVER go on the server's disk: the disk is wiped when a server is replaced,
// and there are at least two servers, so a photo saved on one would be missing on the other.
//
// Locally and in tests (no PHOTO_BUCKET) photos are kept in memory, which is gone when the program stops. That is fine for development, and it
// means the tests never need AWS. In production a missing PHOTO_BUCKET makes photo saving fail loudly (503) instead of quietly losing photos, while the rest of the site keeps working.
//
// Every store has the same three calls:  put(key, bytes)   get(key) -> bytes or null   remove(key)
// =====================================================================================================
const { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } = require('@aws-sdk/client-s3');

const KEY_PATTERN = /^photos\/[0-9a-f-]{36}\.jpg$/;   // the only shape of key we ever make; also what the server's IAM role is allowed to touch

function memoryStore() {
  const files = new Map();
  return {
    kind: 'memory',
    files,                                              // exposed for tests
    async put(key, bytes) { files.set(key, Buffer.from(bytes)); },
    async get(key) { return files.has(key) ? files.get(key) : null; },
    async remove(key) { files.delete(key); },
  };
}

function s3Store(bucket, region) {
  const client = new S3Client({ region });              // credentials come from the server's role (no keys in our code or settings)
  return {
    kind: 's3',
    async put(key, bytes) {
      await client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: bytes, ContentType: 'image/jpeg', ServerSideEncryption: 'AES256' }));
    },
    async get(key) {
      try {
        const out = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
        return Buffer.from(await out.Body.transformToByteArray());
      } catch (err) {
        if (err.name === 'NoSuchKey' || err.$metadata?.httpStatusCode === 404) return null;
        throw err;
      }
    },
    async remove(key) { await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key })); },
  };
}

/** In production without a bucket: the site still runs, but saving or showing a photo fails with a clear message (and the log says why). */
function unavailableStore() {
  const fail = () => { throw Object.assign(new Error('Photo storage is not set up (PHOTO_BUCKET is missing).'), { status: 503 }); };
  console.error('WARNING: PHOTO_BUCKET is not set. Photos cannot be saved or shown until it is (they must go to S3, never the server disk).');
  return { kind: 'unavailable', put: fail, get: fail, remove: fail };
}

/** @param {object} env  process.env (or a test's settings) */
function createPhotoStore(env = process.env) {
  if (env.PHOTO_BUCKET) return s3Store(env.PHOTO_BUCKET, env.AWS_REGION || 'us-west-2');
  if (env.NODE_ENV === 'production') return unavailableStore();
  return memoryStore();
}

module.exports = { createPhotoStore, memoryStore, KEY_PATTERN };
