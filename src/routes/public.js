// =====================================================================================================
// src/routes/public.js: the pages anyone can open without signing in.
// Starter version: just the landing page. The team adds the real SRCA pages (About, Our Work, Impact Map,
// Our Businesses, Accountability, Get Involved, University Project Board, Contact) here, each in its own PR.
// =====================================================================================================
const express = require('express');

/** Make text safe to use inside an ILIKE pattern: % and _ are wildcards, so treat them as plain characters. */
const likePattern = (text) => `%${String(text).replace(/[\\%_]/g, '\\$&')}%`;

function publicRoutes(pool) { // eslint-disable-line no-unused-vars
  const router = express.Router();

  router.get('/', (req, res) => {
    res.render('index', {
      title: 'Solomon Rise & Care Association',
      description: 'Solomon Rise & Care Association (SRCA) supports education, clean water and shelter, and job creation in the Solomon Islands.',
      signedOut: req.query.signedout === '1',
    });
  });

  return router;
}

module.exports = { publicRoutes, likePattern };
