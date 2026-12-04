// =====================================================================================================
// src/routes/public.js: the pages anyone can open without signing in.
//   /                 home: mission, headline results, the three pillars
//   /about            who SR&C is and how it works
//   /our-work         the Our Work page: the pillars, the map, businesses and photos; /our-work/<pillar> is one page for each pillar
//   /privacy          the privacy policy
//   /field/help       the field app how-to video (a page of the field app, but never in its saved files; see below)
//   /where-we-work    redirects to /our-work (the page's old name); the map is built from APPROVED field entries (src/lib/map-data.js)
//   /api/map          the same map data as JSON
//   /where-we-work/photos/:id   one consented field photo (checked on every request)
// The Contact and Get Involved pages share the inquiry flow. Our Businesses is part of Our Work; the old path redirects there.
// Each page is its own template in views/, with its words in src/lib/content.js.
// =====================================================================================================
const express = require('express');
const fs = require('node:fs');
const path = require('node:path');
const { PILLARS, JOBS_FIRST, PILOTS, LEGAL, PARTNERS, LEADERSHIP_TO_CONFIRM, FOUNDERS, FOUNDERS_INTRO, FOUNDERS_FAMILY_NOTE, FIELD_PHOTOS } = require('../lib/content');
const { getHeadlineResults } = require('../lib/results');
const { getBusinesses } = require('../lib/businesses');
const { renderBody } = require('../lib/format');
const { getMapData, getPublicPhotoKey } = require('../lib/map-data');
const { createPhotoStore, isJpeg } = require('../lib/photo-store');

/** The map data plus the same data as JSON for public/js/map.js. "<" is escaped so no text in the data can ever close
 *  the <script> block it is written into. Used by /our-work (views/partials/map-tool.ejs). */
async function mapLocals(pool) {
  const map = await getMapData(pool);
  return { map, mapJson: JSON.stringify(map).replace(/</g, '\\u003c') };
}

/** Make text safe to use inside an ILIKE pattern: % and _ are wildcards, so treat them as plain characters. */
const likePattern = (text) => `%${String(text).replace(/[\\%_]/g, '\\$&')}%`;

// The privacy text is read once at startup from content/privacy-policy.txt.
const PRIVACY_TEXT = fs.readFileSync(path.join(__dirname, '..', '..', 'content', 'privacy-policy.txt'), 'utf8');

// The field app how-to video lives on its own page, NOT in /field/: the field app must load in under 1 MB on slow 3G, so it only
// links here (with the size, so people wait for Wi-Fi). Sizes are read from the files at startup so the page never shows a stale
// number. The transcript is the narration word for word (content/field-howto-transcript.txt: a step name line, then what is
// said; blocks are separated by a blank line), for anyone who cannot play sound or prefers to read.
const VIDEO_DIR = path.join(__dirname, '..', '..', 'public', 'video');
const HOWTO = {
  video: '/video/field-howto.mp4', captions: '/video/field-howto.vtt', poster: '/video/field-howto-poster.jpg',
  bytes: fs.statSync(path.join(VIDEO_DIR, 'field-howto.mp4')).size,
  transcript: fs.readFileSync(path.join(__dirname, '..', '..', 'content', 'field-howto-transcript.txt'), 'utf8')
    .trim().split(/\r?\n\s*\r?\n/).map((block) => {
      const lines = block.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      return lines.length > 1 ? { step: lines[0], said: lines.slice(1).join(' ') } : { step: '', said: lines[0] };
    }),
};

/** @param {{ photoStore?: { get(key: string): Promise<Buffer|null> } }} [deps]  tests pass a fake photo store */
function publicRoutes(pool, deps = {}) {
  const router = express.Router();
  const photoStore = deps.photoStore || createPhotoStore();

  router.get('/', async (req, res) => {
    res.render('index', {
      title: 'Solomon Rise & Care Association',
      description: 'Solomon Rise & Care Association helps families in the Solomon Islands stay in school, have clean water and safe homes, and find a first job.',
      // Logging out ends the session, so there is nowhere to keep a flash; /logout adds ?signedout=1 and the header shows it as the pop-up.
      ...(req.query.signedout === '1' && !res.locals.flash ? { flash: { type: 'success', message: 'You have been signed out.' } } : {}),
      results: await getHeadlineResults(pool),
      pillars: PILLARS,      // the pillar words live in src/lib/content.js (the admin Page Text editor was removed in December 2026)
    });
  });

  router.get('/about', async (req, res) => {
    res.render('about', {
      title: 'About',
      description: 'Who Solomon Rise & Care Association is, the family who founded it, who it serves, how it finds families in need, and how it is run.',
      pillars: PILLARS,
      founders: FOUNDERS, legal: LEGAL, partners: PARTNERS, leadershipToConfirm: LEADERSHIP_TO_CONFIRM,
      foundersIntro: FOUNDERS_INTRO,
      foundersFamilyNote: FOUNDERS_FAMILY_NOTE,
      fieldPhotos: FIELD_PHOTOS,
      aboutPhotos: [
        { src: '/img/about/tank-crew.jpg', alt: 'Local workers beside a newly installed water tank.', caption: 'Local teams bringing clean water infrastructure to communities.' },
        { src: '/img/about/home-before.jpg', alt: 'A damaged home with a sagging roof and broken wall panels.', caption: 'A home in need of repair.' },
        { src: '/img/about/home-after.jpg', alt: 'A repaired blue home raised above the ground with a new roof.', caption: 'A repaired home with new walls and roofing.' },
        { src: '/img/about/tank-women.jpg', alt: 'Two community members standing beside a new water tank.', caption: 'Community members beside a new water tank.' },
        { src: '/img/about/community-elder.jpg', alt: 'An older woman smiling on the porch of her home.', caption: 'Meeting with community members in their homes.' },
        { src: '/img/about/community-member.jpg', alt: 'A woman standing beside flowering shrubs in a garden.', caption: 'Community connections are at the heart of the work.' },
      ],
    });
  });


  router.get('/our-work/:slug', async (req, res, next) => {
    const pillar = PILLARS.find((p) => p.slug === req.params.slug);
    if (!pillar) return next();                              // unknown name: falls through to the 404 page
    const results = await getHeadlineResults(pool);
    res.render('our-work/pillar', {
      title: pillar.title,
      description: pillar.summary,
      pillar,
      bodyHtml: renderBody(pillar.body),
      results,
      stats: results.items.filter((i) => pillar.statKeys.includes(i.key)),
      others: PILLARS.filter((p) => p.slug !== pillar.slug),
      educationStory: pillar.slug === 'education' ? {
        label: 'Fictional sample — replace with a verified story before publication',
        title: 'A student’s path through school',
        text: 'Imagine a student who is eager to keep learning, while school fees and the cost of uniforms, books and supplies are difficult for the family to manage. Education support can help address those costs, while mentoring encourages the student along the way. This example is fictional and does not describe an actual SR&C student or outcome.',
      } : null,
      pillarStory: pillar.slug === 'clean-water-and-shelter' ? {
        label: 'Fictional sample — replace with a verified story before publication',
        title: 'A family’s path to safer water and shelter',
        text: 'Imagine a household that has had to travel for water and is living in a home that needs repairs. A household WASH station can bring a water tank, toilet, shower and sink closer to daily life, while home repairs can help make the house safer. This fictional example is based on the types of support described on this page; it does not describe a real family or a verified outcome.',
      } : null,
      jobsStory: pillar.slug === 'jobs' ? {
        label: 'Fictional sample — replace with a verified story before publication',
        title: 'A path from local work to steady income',
        text: 'Imagine a local worker joining a crew that builds water and sanitation stations and repairs homes. Through that work, they could build practical skills and earn income while contributing to projects in their community. This fictional example reflects the kinds of work SR&C describes; it is not an account of a real employee or a verified outcome.',
      } : null,
    });
  });

  // Keep the old address working, but the businesses now live on the Our Work page.
  router.get('/our-businesses', (req, res) => res.redirect(301, '/our-work#businesses-h'));

  router.get('/accountability', (req, res) => res.redirect(302, '/#results-h'));

  // ---- Our Work: the map ------------------------------------------------------------------------
  // The page is rendered on the server with the full list of sites and their numbers, so it works with no JavaScript,
  // with a screen reader, and when the map tiles (an outside service, OpenStreetMap) fail to load. public/js/map.js then
  // draws the map from the same data, which it reads from a JSON block in the page (no second request).
  // The page used to be called Where We Work (/where-we-work). The old address redirects, so links and bookmarks keep working.
  // (The photo route below keeps its old path on purpose: it is a file address, not a page, and stored links point at it.)
  router.get('/where-we-work', (req, res) => res.redirect(301, '/our-work'));
  router.get('/our-work', async (req, res) => {
    res.render('where-we-work', {
      title: 'Our Work',
      description: 'Explore SR&C’s three pillars, field sites, community projects, local businesses and photos from the Solomon Islands.',
      pillars: PILLARS,                               // the pillars section links to each pillar page (same words as Home)
      ...(await mapLocals(pool)),
      businesses: await getBusinesses(pool),
      jobsFirst: JOBS_FIRST, pilots: PILOTS,
      fieldPhotos: FIELD_PHOTOS,
    });
  });

  router.get('/api/map', async (req, res) => {
    res.set('Cache-Control', 'public, max-age=300');      // five minutes: fresh enough, and spares the database
    res.json(await getMapData(pool));
  });

  // A photo is served only while its entry is approved and has consent. Any other id, including a guessed one, is a
  // plain 404 (we do not say whether the photo exists). The bytes must really be a JPEG before we send them.
  router.get('/where-we-work/photos/:id', async (req, res, next) => {
    if (!/^\d{1,9}$/.test(req.params.id)) return next();
    const key = await getPublicPhotoKey(pool, Number(req.params.id));
    const bytes = key ? await photoStore.get(key) : null;
    if (!bytes || !isJpeg(bytes)) return next();
    res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' });
    return res.send(bytes);
  });

  // The how-to video is a page OF the field app (its own header and Back button, inside the app's /field/ scope), so an installed app
  // opens it in its own window instead of sending the worker to the public site. The service worker leaves it alone (public/field/sw.js),
  // so the video never counts toward the app's 1 MB. /field-help was its first address; old links and bookmarks still arrive here.
  router.get('/field/help', (req, res) => {
    res.render('field-help', { howto: HOWTO, megabytes: (HOWTO.bytes / (1024 * 1024)).toFixed(1) });
  });
  router.get('/field-help', (req, res) => res.redirect(301, '/field/help'));

  router.get('/privacy', (req, res) => {
    res.render('privacy', {
      title: 'Privacy Policy',
      description: 'What information Solomon Rise & Care Association collects, why, who can see it, and your choices.',
      bodyHtml: renderBody(PRIVACY_TEXT),
    });
  });

  return router;
}

module.exports = { publicRoutes, likePattern };
