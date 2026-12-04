// src/lib/contact.js: SR&C's office, mailing address and phone numbers, kept in one place.
// createApp.js hands this to every template as `contact`; views/partials/footer.ejs shows it on every public page.
// The phone `href`s are E.164 (country code, no spaces) so a phone dials them from anywhere; `label` is how a person reads them.
const CONTACT = Object.freeze({
  office: 'Unit F, ACE Compound, Kukum Highway, Honiara, Solomon Islands',
  mailing: 'PO Box 739, Honiara, Solomon Islands',
  phones: Object.freeze([
    Object.freeze({ label: '+677 756 6868', href: 'tel:+6777566868' }),
    Object.freeze({ label: '+677 715 0132', href: 'tel:+6777150132' }),
  ]),
});

module.exports = { CONTACT };
