// tests/contact-people.test.js: the brief asks for named contact people next to the inquiry form. The names and addresses live in one list
// (CONTACT_PEOPLE in src/lib/content.js), so the page and the test follow whoever is listed. Needs TEST_DATABASE_URL. Skipped otherwise.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startApp, browser } = require('./helpers');
const { CONTACT_PEOPLE } = require('../src/lib/content');

const skip = process.env.TEST_DATABASE_URL ? false : 'TEST_DATABASE_URL is not set';
let app;
before(async () => { if (!skip) app = await startApp(); });
after(async () => { if (app) await app.close(); });

test('every contact area names a person with an email address, shown on the Get Involved page', { skip }, async () => {
  const page = (await browser(app.base).get('/get-involved')).text;
  assert.equal((page.match(/data-contact-area/g) || []).length, CONTACT_PEOPLE.length, 'one card per contact area');
  for (const c of CONTACT_PEOPLE) {
    assert.ok(c.name && c.email, `${c.area} needs a name and an email in CONTACT_PEOPLE`);
    assert.ok(page.includes(`mailto:${c.email}`), `${c.area}: the email link is on the page`);
  }
});

test('SAFETY: a contact area with no name shows no person (the page never prints "null")', { skip }, async () => {
  const page = (await browser(app.base).get('/get-involved')).text;
  assert.doesNotMatch(page, />\s*null\s*<|mailto:null|mailto:undefined/);
});
