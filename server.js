// =====================================================================================================
// server.js: the entry point. "npm start" runs this file on a normal server (your computer, AWS Elastic
// Beanstalk, Render...). On Vercel the very same file is loaded as a serverless function.
//
// The two worlds differ in one way:
//   normal server  we listen on a port ourselves, and prepare the database in the background
//   Vercel         there is no port to listen on: Vercel calls the exported "app" for every request
// Either way, the first request waits until the database is ready (see ensureReady below).
// =====================================================================================================
// Vercel looks for the word "express" in the entry file to recognise an Express app, so we load it here.
// (src/createApp.js does the real work with it; this line only makes the entry point easy to identify.)
const express = require('express'); // eslint-disable-line no-unused-vars
const { createPool } = require('./src/db');
const { initDb } = require('./src/initDb');
const { createApp } = require('./src/createApp');

const onVercel = Boolean(process.env.VERCEL);
const pool = createPool();

let ready = false;
let preparing = null;     // the in-progress "prepare the database" promise, if any

/** Create the tables and starter content, trying again if the database is slow to wake up. */
async function prepareDatabase({ attempts, delayMs }) {
  for (let i = 1; i <= attempts; i += 1) {
    try {
      await initDb(pool);
      console.log('Database ready.');
      return;
    } catch (err) {
      console.error(`Database setup attempt ${i}/${attempts} failed: ${err.message}`);
      if (i === attempts) throw err;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

/**
 * Resolves when the database is ready. Safe to call on every request: it does the work once, and every
 * caller shares the same attempt. If an attempt fails, the next request tries again (so the site heals
 * itself as soon as the database is reachable) instead of the whole app dying.
 */
function ensureReady() {
  if (ready) return Promise.resolve();
  if (!preparing) {
    // A serverless request should not wait long; a server can retry for a couple of minutes in the background.
    const options = onVercel ? { attempts: 2, delayMs: 1500 } : { attempts: 8, delayMs: 10000 };
    preparing = prepareDatabase(options)
      .then(() => { ready = true; })
      .catch((err) => { preparing = null; throw err; });
  }
  return preparing;
}

const app = createApp({ pool, ensureReady });

if (!onVercel) {
  const PORT = Number(process.env.PORT) || 3000;    // AWS Elastic Beanstalk sets PORT for us
  app.listen(PORT, () => console.log(`SR&C site listening on port ${PORT}`));
  ensureReady().catch((err) => console.error('Could not prepare the database yet. Check the DATABASE_* settings.', err.message));
}

module.exports = app;   // Vercel (and the tests) use this
