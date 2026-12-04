// tests/footer-contact.test.js: the public footer shows SR&C's contact details from src/lib/contact.js.
// No database: it renders views/partials/footer.ejs on its own. Strict about the tel: links (a typo there dials the wrong
// number) and that the addresses sit in <address>; loose about labels, wording and layout, which designers change.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const ejs = require('ejs');
const { CONTACT } = require('../src/lib/contact');
const { icon } = require('../src/lib/icons');
const { plainText } = require('./helpers');

const FOOTER = path.join(__dirname, '..', 'views', 'partials', 'footer.ejs');
// path '/login' with nobody signed in leaves out the sign-in pop-up, so no CSRF token or session is needed here.
const render = () => ejs.renderFile(FOOTER, { contact: CONTACT, icon, asset: (p) => p, user: null, path: '/login' });

test('footer: both phone numbers are tel: links in international format', async () => {
  const html = await render();
  const tels = [...html.matchAll(/href="(tel:[^"]*)"/g)].map((m) => m[1]);
  assert.deepEqual(tels.sort(), ['tel:+6777150132', 'tel:+6777566868']);
});

test('footer: the office and mailing address are shown inside <address>', async () => {
  const html = await render();
  const addresses = [...html.matchAll(/<address[^>]*>([\s\S]*?)<\/address>/g)].map((m) => plainText(m[1]));
  assert.ok(addresses.some((a) => a.includes('Kukum Highway')), 'office address');
  assert.ok(addresses.some((a) => a.includes('PO Box 739')), 'mailing address');
});

test('footer: credits the map data with a link to OpenStreetMap\'s copyright page (its licence requires it)', async () => {
  const html = await render();
  assert.match(html, /href="https:\/\/www\.openstreetmap\.org\/copyright"/);
  assert.doesNotMatch(html, /unsplash/i, 'the placeholder-photo credit is gone from the footer');
});
