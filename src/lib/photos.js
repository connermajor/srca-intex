// =====================================================================================================
// src/lib/photos.js: every photo on the public site, in one place.
//
// PLACEHOLDERS. These are free Unsplash photos used until SRCA sends its own (with consent records; see
// brand/BRAND.md, "Photo Guidance"). Only two are known to be from the Solomon Islands. To swap in a real
// photo, change one entry here: point `src` at a file in /img/photos/ and remove `unsplash`.
//
// Why hot-link instead of copying files into the repo: the brand guide says no photos in the repository
// without SRCA's permission, and Unsplash asks sites to load images from its own servers. The
// Content-Security-Policy in src/createApp.js allows images.unsplash.com for this reason; remove it once
// every photo is local. Unsplash resizes on request, so we ask for the width the layout needs (srcset)
// and keep every public page under the 1 MB budget.
//
// Templates call photo('hero') and get { src, srcset, alt, credit, creditUrl }.
// =====================================================================================================
const PHOTOS = {
  hero: {
    unsplash: '1627887419093-bf2fcd9adce6',
    alt: 'Green hills meeting a calm turquoise bay on the coast of Guadalcanal, Solomon Islands',
    credit: 'Gilly Tanabose', creditUrl: 'https://unsplash.com/@glt23',
  },
  island: {
    unsplash: '1656736519027-8cb8f45ba19e',
    alt: 'A small forested island and its reef seen from above, Solomon Islands',
    credit: 'Vicki Garside', creditUrl: 'https://unsplash.com/@maketimetoseetheworld',
  },
  coast: {
    unsplash: '1767857393552-9e6a7a7e669a',
    alt: 'Houses among palm trees along a clear blue shoreline, seen from above',
    credit: 'Dillon Hunt', creditUrl: 'https://unsplash.com/@dillon_hunt',
  },
  // Pillar photos are keyed by the pillar's slug in src/lib/content.js.
  education: {
    unsplash: '1654626570355-52fd0e82d3c9',
    alt: 'Secondary school students in blue uniforms gathered outside their school building',
    credit: 'Spencer Wungin', creditUrl: 'https://unsplash.com/@raun_marn',
  },
  'clean-water-and-shelter': {
    unsplash: '1736444789357-2ecf587fcda9',
    alt: 'Homes with tin and thatched roofs beside still water and palm trees',
    credit: 'Esrael Nate', creditUrl: 'https://unsplash.com/@esraell',
  },
  jobs: {
    unsplash: '1760208181371-c0fa9e570c20',
    alt: 'A fisherman casting a net from a small boat near the shore',
    credit: 'Hugh Whyte', creditUrl: 'https://unsplash.com/@opixels',
  },
};

const WIDTHS = [480, 800, 1200, 1800];

function unsplashUrl(id, width) {
  // q=60 and auto=format (WebP/AVIF where the browser supports it) keep each image small.
  return `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${width}&q=60`;
}

/** Returns the photo for `key`, or null if there is none (templates then simply show no image). */
function photo(key) {
  const p = PHOTOS[key];
  if (!p) return null;
  if (p.src) return { ...p, srcset: '' };
  return {
    ...p,
    src: unsplashUrl(p.unsplash, 1200),
    srcset: WIDTHS.map((w) => `${unsplashUrl(p.unsplash, w)} ${w}w`).join(', '),
  };
}

module.exports = { photo, PHOTOS };
