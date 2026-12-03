// =====================================================================================================
// src/lib/assets.js: a version stamp on our own stylesheet and script addresses, so a deploy can never leave a browser with the NEW page and the OLD style.
//
// THE PROBLEM THIS SOLVES: the server tells browsers to keep files under /css and /js for an hour (so repeat visits are fast). The address of the stylesheet
// never changed, so after a deploy a browser that had kept the old stylesheet used it with the new page for up to an hour: images far too big, text in the
// wrong place. (Reproduced: with an older stylesheet, About became twice as tall and its images twice as wide.)
//
// THE FIX: a page asks for  asset('/css/site.css')  and gets  /css/site.css?v=3fa9c1d20b . The stamp is a short fingerprint of the file's contents, so it changes
// exactly when the file changes. A changed file has a new address, so the browser fetches it fresh; an unchanged file keeps its address and stays cached.
//
// Only plain paths inside the public folder are stamped; anything else (an address with "..", or a missing file) is returned unchanged, never an error.
// =====================================================================================================
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

/** @param {string} publicDir  the folder the site serves files from */
function createAssetHelper(publicDir) {
  const root = path.resolve(publicDir);
  const seen = new Map();                                   // address -> { mtimeMs, size, stamp }: read a file again only when it changed on disk

  return function asset(urlPath) {
    if (typeof urlPath !== 'string' || !/^\/[A-Za-z0-9_\-./]+$/.test(urlPath) || urlPath.includes('..')) return urlPath;
    const file = path.resolve(root, `.${urlPath}`);
    if (!file.startsWith(root + path.sep)) return urlPath;
    try {
      const stat = fs.statSync(file);
      const known = seen.get(urlPath);
      if (known && known.mtimeMs === stat.mtimeMs && known.size === stat.size) return `${urlPath}?v=${known.stamp}`;
      const stamp = crypto.createHash('sha1').update(fs.readFileSync(file)).digest('hex').slice(0, 10);
      seen.set(urlPath, { mtimeMs: stat.mtimeMs, size: stat.size, stamp });
      return `${urlPath}?v=${stamp}`;
    } catch {
      return urlPath;                                       // no such file: link it plainly and let the browser report it
    }
  };
}

module.exports = { createAssetHelper };
