// docs/is404/build-handoff-pdf.mjs: turns docs/is404/handoff.md into the PDF for IS 404.
//
//   node docs/is404/build-handoff-pdf.mjs            a DRAFT: red FILL markers are highlighted; writes handoff-DRAFT.pdf (not committed)
//   node docs/is404/build-handoff-pdf.mjs --final    the one you SUBMIT: writes handoff.pdf, and REFUSES to build if
//                                                    any FILL marker is left, an image is missing, or the text looks like it contains a secret
//
// Images (architecture.png, evidence/*.png) are embedded in the PDF. Needs Google Chrome (or Edge) installed.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { marked } from 'marked';
import { chromium } from 'playwright-core';

const here = path.dirname(fileURLToPath(import.meta.url));
const final = process.argv.includes('--final');
let md = fs.readFileSync(path.join(here, 'handoff.md'), 'utf8');

// The "how to use this file" instructions are for the team, not for the grader.
md = md.replace(/<!-- draft-only:start -->[\s\S]*?<!-- draft-only:end -->\n*/g, final ? '' : (m) => m.replace(/<!--[^>]*-->\n?/g, ''));

const problems = [];
// A short list of things that must never appear in a document we hand to a grader (and, through the repo, to the world).
const SECRET_PATTERNS = [[/AKIA[0-9A-Z]{16}/, 'an AWS access key id'], [/aws_secret_access_key/i, 'an AWS secret key'], [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'a private key'],
  // The (?<!...) part skips the "secret:" that is simply a piece of a Secrets Manager ARN (arn:aws:secretsmanager:REGION:ACCOUNT:secret:NAME), which is a reference, not a value.
  [/(?<!secretsmanager:[a-z0-9-]+:\d{12}:)(password|secret|token|api[_-]?key)\s*[:=]\s*(?!arn:aws:secretsmanager)['"]?[A-Za-z0-9\/+_\-]{8,}/i, 'something shaped like a password or key (a reference to a Secrets Manager ARN is fine)']];
for (const [re, what] of SECRET_PATTERNS) { const m = md.match(re); if (m) problems.push(`The text contains ${what}: "${m[0].slice(0, 40)}...". Remove it and use a Secrets Manager reference instead.`); }
const fills = (md.match(/\[FILL[^\]]*\]/g) || []);
if (final && fills.length) problems.push(`${fills.length} FILL marker(s) are still left, for example: ${fills[0].slice(0, 80)}`);

let html = marked.parse(md, { gfm: true });
// embed images
html = html.replace(/<img src="([^"]+)" alt="([^"]*)"[^>]*>/g, (tag, src, alt) => {
  const file = path.join(here, src);
  if (!fs.existsSync(file)) { if (final) problems.push(`Image not found: ${src}`); return `<div class="missing">Image not added yet: <code>${src}</code> (${alt})</div>`; }
  return `<img alt="${alt}" src="data:image/png;base64,${fs.readFileSync(file).toString('base64')}">`;
});
html = html.replace(/\[FILL[^\]]*\]/g, (m) => `<mark class="fill">${m}</mark>`);
if (problems.length) { console.error('Cannot build the final PDF:\n - ' + problems.join('\n - ')); process.exit(1); }

const css = `
@page { size: Letter; }
body { font: 10.5pt/1.45 Calibri, Arial, sans-serif; color: #1c2530; margin: 0; }
h1 { font: 700 22pt/1.2 Georgia, serif; color: #12456f; margin: 0 0 6pt; }
h2 { font: 700 15pt/1.25 Georgia, serif; color: #12456f; border-bottom: 2px solid #f2b632; padding-bottom: 3pt; margin: 22pt 0 8pt; break-after: avoid; }
h3 { font: 700 12pt/1.3 Georgia, serif; color: #0c2f4e; margin: 14pt 0 5pt; break-after: avoid; }
p, li { margin: 4pt 0; } ul, ol { padding-left: 18pt; }
table { border-collapse: collapse; width: 100%; margin: 8pt 0; font-size: 9.5pt; break-inside: avoid; }
th { background: #12456f; color: #fff; text-align: left; } th, td { border: 1px solid #c4c0b2; padding: 4pt 6pt; vertical-align: top; }
tr:nth-child(even) td { background: #faf7f0; }
code { font: 9pt Menlo, Consolas, monospace; background: #f2efe6; padding: 0 2pt; border-radius: 2pt; }
pre { background: #f2efe6; border: 1px solid #c4c0b2; border-radius: 4pt; padding: 7pt; white-space: pre-wrap; word-break: break-all; font-size: 8pt; break-inside: auto; }
pre code { background: none; padding: 0; font-size: 8pt; }
img { max-width: 100%; border: 1px solid #c4c0b2; margin: 6pt 0; }
mark.fill { background: #fbeeec; color: #a33b2a; font-weight: 700; padding: 0 2pt; border-radius: 2pt; }
.missing { border: 2px dashed #a33b2a; color: #a33b2a; padding: 14pt; margin: 6pt 0; text-align: center; }
blockquote { border-left: 4px solid #1b6f72; margin: 8pt 0; padding: 2pt 10pt; background: #f2efe6; }
a { color: #12456f; }
`;
const doc = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>IS 404 Handoff: SR&amp;C</title><style>${css}</style></head><body>${html}</body></html>`;
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
const page = await browser.newPage();
await page.setContent(doc, { waitUntil: 'load' });
const out = path.join(here, final ? 'handoff.pdf' : 'handoff-DRAFT.pdf');
await page.pdf({ path: out, format: 'Letter', printBackground: true, margin: { top: '0.7in', bottom: '0.75in', left: '0.75in', right: '0.75in' },
  displayHeaderFooter: true, headerTemplate: '<span></span>',
  footerTemplate: `<div style="font:8pt Calibri,Arial;color:#4b5563;width:100%;text-align:center;">SR&amp;C INTEX: IS 404 handoff${final ? '' : ' (DRAFT)'}  |  page <span class="pageNumber"></span> of <span class="totalPages"></span></div>` });
await browser.close();
console.log(`${final ? 'FINAL' : 'DRAFT'} PDF written: ${path.relative(process.cwd(), out)}  (${fills.length} FILL marker${fills.length === 1 ? '' : 's'} ${final ? 'left: none allowed' : 'still to fill'})`);
