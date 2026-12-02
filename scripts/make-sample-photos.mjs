// scripts/make-sample-photos.mjs: draws the placeholder "field photos" for database/sample-data.sql.
//
// The sample data points each field entry at a photo key like sample/<entry uuid>.jpg. On a developer's computer the app
// reads those keys from database/sample-photos/ (src/lib/photo-store.js), so the map page has pictures to show.
// These are DRAWN illustrations with a "Sample photo" label, never real people: the brand guide allows no real photos in
// the repository without SR&C's permission and a consent record. Rerun after adding sample entries:
//   node scripts/make-sample-photos.mjs        (needs Chrome or Edge, like the other browser checks)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(here, '..', 'database', 'sample-photos', 'sample');

// uuid -> [scene, caption]. Scenes: school, water, home, farm, site.
const ENTRIES = {
  '7f3c2a1e-4b9d-4e21-9a6f-1c2d3e4f5a01': ['school', 'School registration, Honiara'],
  'b81e3c47-2f6a-4d10-8c3b-9e0f1a2b3c02': ['school', 'School registration, Honiara'],
  'c92f4d58-3a7b-4e2f-9d1c-0a1b2c3d4e03': ['water', 'Wash station repair, Auki'],
  'd03a5e69-4b8c-4f30-8e2d-1b2c3d4e5f04': ['site', 'Vendor site, Gizo'],
  'e1a2b3c4-5d6e-4f70-8a9b-0c1d2e3f4a05': ['school', 'Registrations, Tetere'],
  'f2b3c4d5-6e7f-4081-9b0c-1d2e3f4a5b06': ['school', 'Exercise books, Tetere'],
  'a3c4d5e6-7f80-4192-8c1d-2e3f4a5b6c07': ['water', 'New wash station, Malu\'u'],
  'a3c4d5e6-7f80-4192-8c1d-2e3f4a5b6c07-2': ['water', 'Water tank, Malu\'u'],
  'b4d5e6f7-8091-42a3-9d2e-3f4a5b6c7d08': ['water', 'Tap check, Malu\'u'],
  'c5e6f708-91a2-43b4-8e3f-4a5b6c7d8e09': ['farm', 'Market day, Munda'],
  'c5e6f708-91a2-43b4-8e3f-4a5b6c7d8e09-2': ['farm', 'Garden rows, Munda'],
  'd6f70819-a2b3-44c5-9f4a-5b6c7d8e9f10': ['home', 'New roof, Kirakira'],
  'd6f70819-a2b3-44c5-9f4a-5b6c7d8e9f10-2': ['home', 'Roof repair, Kirakira'],
  'e708192a-b3c4-45d6-8a5b-6c7d8e9f0a11': ['home', 'Third roof, Kirakira'],
  'f8192a3b-c4d5-46e7-9b6c-7d8e9f0a1b12': ['school', 'New term, Auki'],
};

const SCENES = {
  school: '<rect x="150" y="170" width="340" height="130" fill="#f7f1e8"/><polygon points="130,175 320,95 510,175" fill="#a8442a"/><rect x="295" y="225" width="50" height="75" fill="#12456f"/><rect x="185" y="200" width="60" height="40" fill="#bcd0e1"/><rect x="395" y="200" width="60" height="40" fill="#bcd0e1"/>',
  water: '<rect x="230" y="120" width="120" height="150" rx="14" fill="#1f6fb2"/><rect x="230" y="150" width="120" height="8" fill="#12456f"/><rect x="380" y="190" width="90" height="110" fill="#f7f1e8"/><rect x="415" y="225" width="22" height="75" fill="#12456f"/><rect x="270" y="270" width="10" height="30" fill="#4a4741"/>',
  home: '<rect x="190" y="180" width="260" height="120" fill="#efe6d6"/><polygon points="170,185 320,105 470,185" fill="#8c877e"/><polygon points="200,180 320,118 440,180" fill="#c9c4bb"/><rect x="300" y="230" width="44" height="70" fill="#4a4741"/>',
  farm: '<rect x="0" y="230" width="640" height="130" fill="#6b8f3a"/><g fill="#3f6b25">' + [0, 1, 2, 3, 4].map((i) => `<rect x="60" y="${245 + i * 22}" width="520" height="9" rx="4"/>`).join('') + '</g><rect x="470" y="160" width="110" height="70" fill="#f7f1e8"/><polygon points="460,165 525,125 590,165" fill="#a8442a"/>',
  site: '<rect x="200" y="200" width="240" height="18" fill="#8c877e"/><rect x="215" y="218" width="12" height="80" fill="#4a4741"/><rect x="413" y="218" width="12" height="80" fill="#4a4741"/><polygon points="190,200 320,150 450,200" fill="#f2b632"/>',
};

const page = (scene, caption) => `<!doctype html><html><body style="margin:0">
<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480" viewBox="0 0 640 480">
  <defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9cc7e4"/><stop offset="1" stop-color="#e2ebf3"/></linearGradient></defs>
  <rect width="640" height="480" fill="url(#sky)"/>
  <circle cx="540" cy="80" r="38" fill="#f2b632"/>
  <path d="M0 250 Q160 190 320 240 T640 230 V480 H0Z" fill="#5f8f4e"/>
  <rect x="0" y="300" width="640" height="180" fill="#8fb36a"/>
  ${SCENES[scene]}
  <rect x="0" y="400" width="640" height="80" fill="rgba(18,20,23,0.72)"/>
  <text x="24" y="434" font-family="Segoe UI, Arial" font-size="22" font-weight="700" fill="#f2b632">SAMPLE PHOTO</text>
  <text x="24" y="462" font-family="Segoe UI, Arial" font-size="20" fill="#ffffff">${caption.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</text>
</svg></body></html>`;

fs.mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
const tab = await browser.newPage({ viewport: { width: 640, height: 480 } });
for (const [key, [scene, caption]] of Object.entries(ENTRIES)) {
  await tab.setContent(page(scene, caption));
  const file = path.join(outDir, `${key}.jpg`);
  await tab.screenshot({ path: file, type: 'jpeg', quality: 70 });
  console.log(`${path.relative(process.cwd(), file)}  ${(fs.statSync(file).size / 1024).toFixed(0)} KB`);
}
await browser.close();
