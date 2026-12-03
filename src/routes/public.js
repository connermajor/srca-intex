// =====================================================================================================
// src/routes/public.js: the pages anyone can open without signing in.
//   /                 home: mission, headline results, the three pillars
//   /about            who SR&C is and how it works
//   /our-work         the three pillars, and one page for each
//   /privacy          the privacy policy
//   /field-help       the field app how-to video (kept OUT of the field app itself, see below)
//   /where-we-work    the map of field sites, built from APPROVED field entries (src/lib/map-data.js)
//   /api/map          the same map data as JSON
//   /where-we-work/photos/:id   one consented field photo (checked on every request)
// Still to come (they need the database design): Get Involved and the inquiry form, Contact, Our Businesses and
// the University Project Board. Each page is its own template in views/, with its words in src/lib/content.js.
// =====================================================================================================
const express = require('express');
const fs = require('node:fs');
const path = require('node:path');
const { JOBS_FIRST, PILOTS, LEGAL, PARTNERS, LEADERSHIP_TO_CONFIRM, FOUNDERS, FOUNDERS_INTRO, FOUNDERS_FAMILY_NOTE, FIELD_PHOTOS } = require('../lib/content');
const { getHeadlineResults } = require('../lib/results');
const { livePillars } = require('../lib/site-pages');
const { getBusinesses } = require('../lib/businesses');
const { renderBody } = require('../lib/format');
const { getMapData, getPublicPhotoKey } = require('../lib/map-data');
const { createPhotoStore, isJpeg } = require('../lib/photo-store');

/** The map data plus the same data as JSON for public/js/map.js. "<" is escaped so no text in the data can ever close
 *  the <script> block it is written into. Used by the home page and /where-we-work (views/partials/map-tool.ejs). */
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
      pillars: await livePillars(pool),      // built-in text, with anything staff have published laid over it
      ...(await mapLocals(pool)),           // the "Where We Work" map section, after the three pillars
    });
  });

  router.get('/about', async (req, res) => {
    res.render('about', {
      title: 'About',
      description: 'Who Solomon Rise & Care Association is, the family who founded it, who it serves, how it finds families in need, and how it is run.',
      pillars: await livePillars(pool),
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

  router.get('/our-work', (req, res) => res.redirect(302, '/#home-pillars-h'));

  router.get('/our-work/:slug', async (req, res, next) => {
    const pillars = await livePillars(pool);
    const pillar = pillars.find((p) => p.slug === req.params.slug);
    if (!pillar) return next();                              // unknown name: falls through to the 404 page
    const results = await getHeadlineResults(pool);
    res.render('our-work/pillar', {
      title: pillar.title,
      description: pillar.summary,
      pillar,
      bodyHtml: renderBody(pillar.body),
      results,
      stats: results.items.filter((i) => pillar.statKeys.includes(i.key)),
      others: pillars.filter((p) => p.slug !== pillar.slug),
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

  // Our Businesses: one profile per SR&C business. Every figure comes from APPROVED field entries (src/lib/businesses.js), each with its own date. Until staff add a
  // business and field staff record results, the page honestly shows only SR&C's pilot plan, written from the client's own briefing.
  router.get('/our-businesses', async (req, res) => {
    res.render('our-businesses', {
      title: 'Our Businesses',
      description: 'The small businesses Solomon Rise & Care starts and owns, so local people can hold a job first and run a business of their own later.',
      businesses: await getBusinesses(pool),
      jobsFirst: JOBS_FIRST, pilots: PILOTS,
    });
  });

  router.get('/accountability', (req, res) => res.redirect(302, '/#results-h'));

  // ---- Where We Work: the map ------------------------------------------------------------------------
  // The page is rendered on the server with the full list of sites and their numbers, so it works with no JavaScript,
  // with a screen reader, and when the map tiles (an outside service, OpenStreetMap) fail to load. public/js/map.js then
  // draws the map from the same data, which it reads from a JSON block in the page (no second request).
  router.get('/where-we-work', async (req, res) => {
    res.render('where-we-work', {
      title: 'Where We Work',
      description: 'A map of the villages and towns in the Solomon Islands where SR&C works, with results counted from reviewed field entries.',
      ...(await mapLocals(pool)),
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

  router.get('/field-help', (req, res) => {
    res.render('field-help', {
      title: 'Field App How-to Video',
      description: 'A short video for SR&C field officers on using the Field App, with captions and a written transcript.',
      howto: HOWTO,
      megabytes: (HOWTO.bytes / (1024 * 1024)).toFixed(1),
    });
  });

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
