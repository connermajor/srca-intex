// =====================================================================================================
// src/lib/photos.js: every photo on the public site, in one place.
//
// Most entries are free Unsplash placeholders used until SR&C sends its own photos (with consent records; see
// brand/BRAND.md, "Photo Guidance"). The homepage banner is a client-supplied photo cleared for website use.
// To swap in a real photo, change one entry here: point `src` at a file in /img/ and remove `unsplash`.
//
// Unsplash placeholders are hot-linked, as required by their service. Client-cleared local images may be stored here.
// The Content-Security-Policy in src/createApp.js allows images.unsplash.com for the placeholders; remove that
// allowance once all placeholders are replaced. Unsplash resizes on request, so srcset keeps them light.
//
// Templates call photo('hero') and get { src, srcset, alt, credit, creditUrl }.
// =====================================================================================================
const PHOTOS = {
  hero: {
    src: '/img/home-education-banner.jpg',
    alt: 'Schoolchildren and adults gathered outside a school.',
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
  // Get Involved, step 1: one photo per button, keyed 'gi-' + the path code (GET_INVOLVED_PATHS in src/lib/inquiry.js). Placeholders of
  // each KIND of supporter (Heber's call, 2026-12-02): SR&C has no photos of its supporters. They are shown decoratively (alt=""), since
  // the button's words name it; the alt text here is for anyone who reuses them.
  'gi-donor': {
    unsplash: '1640978216997-8a74a4864928',
    alt: 'Two open hands holding a white paper heart',
    credit: 'Saif71.com', creditUrl: 'https://unsplash.com/@saif71',
  },
  'gi-organization': {
    unsplash: '1521737604893-d14cc237f11d',
    alt: 'A team working together around a table in a bright office',
    credit: 'Annie Spratt', creditUrl: 'https://unsplash.com/@anniespratt',
  },
  'gi-charity': {
    unsplash: '1542323228-002ac256e7b8',
    alt: 'Many hands joined together in the middle of a circle of people',
    credit: 'Camylla Battani', creditUrl: 'https://unsplash.com/@camylla93',
  },
  'gi-university': {
    unsplash: '1758270705317-3ef6142d306f',
    alt: 'A group of university students gathered around a laptop',
    credit: 'Vitaly Gariev', creditUrl: 'https://unsplash.com/@silverkblack',
  },
  'gi-volunteer': {
    unsplash: '1560220604-1985ebfe28b1',
    alt: 'Three people from behind in matching yellow Volunteers shirts',
    credit: 'Rashpal Singh', creditUrl: 'https://unsplash.com/@rashpalsingh',
  },
  'gi-question': {
    unsplash: '1544717302-de2939b7ef71',
    alt: 'A woman typing a message on a laptop at a white desk',
    credit: 'Icons8 Team', creditUrl: 'https://unsplash.com/@icons8',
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
