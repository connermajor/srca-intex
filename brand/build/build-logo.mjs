// brand/build/build-logo.mjs: generates every logo SVG from code, so the logo is reproducible and editable.
//
// The mark: a sun rising over the water. "Rise" is the sun, "Care" is the water (clean water is one of SR&C's pillars).
// It is deliberately simple: a half circle and two wave lines. That keeps it legible at favicon size and in one color
// on a low-cost printer. It uses no traditional patterns, carvings, or sacred symbols; it is our own geometry.
//
// The words are converted to OUTLINES (shapes), so the logo looks identical everywhere, with no font installed.
//
// Run (from the repo root; the two packages are only needed to regenerate, so they are not saved in package.json):
//   npm install --no-save opentype.js @fontsource/source-serif-4
//   node brand/build/build-logo.mjs
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(path.join(process.env.BRAND_TOOLS_DIR || process.cwd(), 'package.json'));
const opentype = require('opentype.js');
const fontFile = require.resolve('@fontsource/source-serif-4/files/source-serif-4-latin-600-normal.woff');
const fontLight = require.resolve('@fontsource/source-serif-4/files/source-serif-4-latin-400-normal.woff');
const toBuffer = (file) => { const b = fs.readFileSync(file); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const bold = opentype.parse(toBuffer(fontFile));
const regular = opentype.parse(toBuffer(fontLight));

const OUT = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'logo');
fs.mkdirSync(OUT, { recursive: true });

// ---- brand colors (see brand/BRAND.md for the contrast checks) -------------------------------------------------
const COLORS = {
  color: { sun: '#F2B632', wave: '#12456F', text: '#12456F', sub: '#1B6F72' },
  black: { sun: '#000000', wave: '#000000', text: '#000000', sub: '#000000' },
  white: { sun: '#FFFFFF', wave: '#FFFFFF', text: '#FFFFFF', sub: '#FFFFFF' },
};

// ---- the mark, drawn in a 100 x 100 box --------------------------------------------------------------------------
function mark(c, { dy = -12 } = {}) {
  const y = (v) => (v + dy).toFixed(2);
  const wave = (base) => `M14 ${y(base)} q9 -9 18 0 t18 0 t18 0 t18 0`;
  return `<path d="M28 ${y(54)} A22 22 0 0 1 72 ${y(54)} Z" fill="${c.sun}"/>` +
    `<path d="${wave(66)}" fill="none" stroke="${c.wave}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<path d="${wave(84)}" fill="none" stroke="${c.wave}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`;
}

const svg = (w, h, inner, title) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${title}">` +
  `<title>${title}</title>${inner}</svg>\n`;

// ---- text as outlines ----
// We write the path data ourselves: the library's own toPathData() produced "NaN" coordinates for numbers of 100 or more.
const num = (n) => String(Number(n.toFixed(2)));
function pathData(path) {
  return path.commands.map((c) => {
    if (c.type === 'M' || c.type === 'L') return `${c.type}${num(c.x)} ${num(c.y)}`;
    if (c.type === 'Q') return `Q${num(c.x1)} ${num(c.y1)} ${num(c.x)} ${num(c.y)}`;
    if (c.type === 'C') return `C${num(c.x1)} ${num(c.y1)} ${num(c.x2)} ${num(c.y2)} ${num(c.x)} ${num(c.y)}`;
    return 'Z';
  }).join('');
}
function textPath(font, text, x, y, size, fill, letterSpacing = 0) {
  if (!letterSpacing) return `<path d="${pathData(font.getPath(text, x, y, size, { kerning: true }))}" fill="${fill}"/>`;
  let cursor = x; let d = '';
  for (const ch of text) {
    d += pathData(font.getPath(ch, cursor, y, size, { kerning: false }));
    cursor += font.getAdvanceWidth(ch, size) + letterSpacing;
  }
  return `<path d="${d}" fill="${fill}"/>`;
}

// ---- the files --------------------------------------------------------------------------------------------------------
const names = { color: 'color', black: 'black', white: 'white' };
for (const [key, c] of Object.entries(COLORS)) {
  // Icon only (compact). A square, with a little breathing room.
  fs.writeFileSync(path.join(OUT, `srca-icon-${names[key]}.svg`), svg(100, 100, mark(c), 'Solomon Rise and Care icon'));

  // Full horizontal logo: icon, then the name on two lines and the word Association.
  const iconScale = 1.0;
  const left = 100 * iconScale + 10;
  const line1 = textPath(bold, 'Solomon', left, 52, 50, c.text);
  const line2 = textPath(bold, 'Rise & Care', left, 82, 30, c.text);
  const assoc = textPath(regular, 'ASSOCIATION', left + 2, 99, 13, c.sub, 3);
  const width = Math.ceil(left + bold.getAdvanceWidth('Solomon', 50) + 6);
  fs.writeFileSync(path.join(OUT, `srca-logo-${names[key]}.svg`),
    svg(width, 100, `<g>${mark(c)}</g>${line1}${line2}${assoc}`, 'Solomon Rise and Care Association'));
}

// App icon / social avatar: the mark on a deep blue rounded square (cream waves, yellow sun).
const tile = { sun: '#F2B632', wave: '#FAF7F0' };
fs.writeFileSync(path.join(OUT, 'srca-app-icon.svg'),
  svg(100, 100, `<rect width="100" height="100" rx="22" fill="#12456F"/><g transform="translate(15 15) scale(.7)">${mark(tile, { dy: -2 })}</g>`, 'Solomon Rise and Care app icon'));
// Maskable version (Android crops icons into shapes, so keep the art inside the middle 80 percent and fill the whole square).
fs.writeFileSync(path.join(OUT, 'srca-app-icon-maskable.svg'),
  svg(100, 100, `<rect width="100" height="100" fill="#12456F"/><g transform="translate(20 20) scale(.6)">${mark(tile, { dy: -2 })}</g>`, 'Solomon Rise and Care app icon'));
// Safety net: a broken coordinate would silently clip the lettering (this happened once), so fail loudly.
for (const f of fs.readdirSync(OUT).filter((n) => n.endsWith('.svg'))) {
  if (/NaN|undefined/.test(fs.readFileSync(path.join(OUT, f), 'utf8'))) throw new Error(`${f} contains an invalid coordinate`);
}
console.log('Wrote', fs.readdirSync(OUT).filter((f) => f.endsWith('.svg')).join(', '));
