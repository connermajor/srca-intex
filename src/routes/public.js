// =====================================================================================================
// src/routes/public.js: the pages anyone can open without signing in.
//   /                 home: mission, headline results, the three pillars
//   /about            who SRCA is and how it works
//   /our-work         the three pillars, and one page for each
//   /accountability   how the money and the numbers are handled
//   /privacy          the privacy policy
// Still to come (they need the database design): Get Involved and the inquiry form, Contact, Our Businesses, the Impact Map and
// the University Project Board. Each page is its own template in views/, with its words in src/lib/content.js.
// =====================================================================================================
const express = require('express');
const fs = require('node:fs');
const path = require('node:path');
const { PILLARS, bySlug } = require('../lib/content');
const { getHeadlineResults } = require('../lib/results');
const { renderBody } = require('../lib/format');

/** Make text safe to use inside an ILIKE pattern: % and _ are wildcards, so treat them as plain characters. */
const likePattern = (text) => `%${String(text).replace(/[\\%_]/g, '\\$&')}%`;

// The privacy text is read once at startup from content/privacy-policy.txt.
const PRIVACY_TEXT = fs.readFileSync(path.join(__dirname, '..', '..', 'content', 'privacy-policy.txt'), 'utf8');

function publicRoutes(pool) {
  const router = express.Router();

  router.get('/', async (req, res) => {
    res.render('index', {
      title: 'Solomon Rise & Care Association',
      description: 'Solomon Rise & Care Association helps families in the Solomon Islands stay in school, have clean water and safe homes, and find a first job.',
      signedOut: req.query.signedout === '1',
      results: await getHeadlineResults(pool),
      pillars: PILLARS,
    });
  });

  router.get('/about', (req, res) => {
    res.render('about', {
      title: 'About',
      description: 'Who Solomon Rise & Care Association is, who it serves, how it finds families in need, and how it is run.',
      pillars: PILLARS,
    });
  });

  router.get('/our-work', (req, res) => {
    res.render('our-work/index', {
      title: 'Our Work',
      description: 'Education, clean water and shelter, and job creation: the three pillars of Solomon Rise & Care Association.',
      pillars: PILLARS,
    });
  });

  router.get('/our-work/:slug', async (req, res, next) => {
    const pillar = bySlug(req.params.slug);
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
    });
  });

  router.get('/accountability', async (req, res) => {
    res.render('accountability', {
      title: 'Accountability',
      description: 'How Solomon Rise & Care Association is funded, how it counts its results, and where to find its reports.',
      results: await getHeadlineResults(pool),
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
