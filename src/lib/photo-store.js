// =====================================================================================================
// src/lib/photo-store.js: reads field photos from where they are kept.
//
//   On AWS (PHOTO_BUCKET is set): from the S3 photo bucket. CLAUDE.md: uploads live in S3, never on the instance disk,
//     because the disk is wiped on redeploy and each load-balanced instance has its own.
//   On a developer's computer (no PHOTO_BUCKET): from a local folder, PHOTO_LOCAL_DIR, which defaults to
//     database/sample-photos (generated placeholder pictures for the sample data; no real people).
//
// Only READS are here. The field app's upload route (docs/field-api.md) will add put() next to get() when it is built.
// The caller decides WHETHER a photo may be shown (src/lib/map-data.js getPublicPhotoKey); this file only fetches bytes.
// =====================================================================================================
const fs = require('node:fs/promises');
const path = require('node:path');

const MAX_BYTES = 1024 * 1024;           // same cap as the upload contract: a field photo is about 150 KB, never over 1 MB
// Keys are made by the server ("photos/<random>.jpg"), but check anyway: no "..", no leading slash, no odd characters.
const SAFE_KEY = /^[A-Za-z0-9][A-Za-z0-9/_.-]{0,299}$/;

function createPhotoStore(env = process.env) {
  if (env.PHOTO_BUCKET) return s3Store(env.PHOTO_BUCKET, env.AWS_REGION);
  return localStore(env.PHOTO_LOCAL_DIR || path.join(__dirname, '..', '..', 'database', 'sample-photos'));
}

function localStore(root) {
  const base = path.resolve(root);
  return {
    /** @returns {Promise<Buffer|null>} the bytes, or null if there is no such photo */
    async get(key) {
      if (!SAFE_KEY.test(key) || key.includes('..')) return null;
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
  // Loaded only on AWS, so local development and tests never need AWS credentials. The instance role grants
  // s3:GetObject on photos/* only (docs/is404/aws-setup-guide.md, least privilege).
  const { S3Client, GetObjectCommand } = require('@aws-sdk/client-s3');
  const client = new S3Client(region ? { region } : {});
  return {
    async get(key) {
      if (!SAFE_KEY.test(key) || key.includes('..')) return null;
      try {
        const res = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
        if (res.ContentLength && res.ContentLength > MAX_BYTES) return null;
        return Buffer.from(await res.Body.transformToByteArray());
      } catch (err) {
        if (err.name === 'NoSuchKey' || err.$metadata?.httpStatusCode === 404) return null;
        throw err;                                           // anything else (permissions, network) is a real error: log it
      }
    },
  };
}

/** True when the bytes start like a JPEG (FF D8 FF). We never trust a file name or a stored content type. */
const isJpeg = (buf) => Buffer.isBuffer(buf) && buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;

module.exports = { createPhotoStore, isJpeg };
