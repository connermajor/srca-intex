// brand/build/export-logo.mjs: turns the SVG logos into the PNG and PDF files the brief asks for, plus the app icons.
// Needs Google Chrome (or Edge) installed. Run after build-logo.mjs:   node brand/build/export-logo.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const logoDir = path.join(root, 'logo');
const pngDir = path.join(root, 'png'); const pdfDir = path.join(root, 'pdf');
fs.mkdirSync(pngDir, { recursive: true }); fs.mkdirSync(pdfDir, { recursive: true });

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
const page = await browser.newPage();
const svgText = (name) => fs.readFileSync(path.join(logoDir, name), 'utf8');
const dims = (svg) => svg.match(/viewBox="0 0 (\d+) (\d+)"/).slice(1).map(Number);

/** Draw one SVG at a pixel width on a transparent background and save a PNG. */
async function png(name, width, outName) {
  const svg = svgText(name); const [w, h] = dims(svg); const height = Math.round((width * h) / w);
  await page.setViewportSize({ width, height });
  await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block;width:${width}px;height:${height}px}</style>${svg}`);
  await page.screenshot({ path: path.join(pngDir, outName), omitBackground: true });
}
/** One-page vector PDF sized to the logo (what a print shop wants). */
async function pdf(name, outName) {
  const svg = svgText(name); const [w, h] = dims(svg);
  await page.setContent(`<style>@page{size:${w}px ${h}px;margin:0}html,body{margin:0}svg{display:block;width:${w}px;height:${h}px}</style>${svg}`);
  await page.pdf({ path: path.join(pdfDir, outName), width: `${w}px`, height: `${h}px`, printBackground: true });
}

for (const v of ['color', 'black', 'white']) {
  await png(`srca-logo-${v}.svg`, 1200, `srca-logo-${v}-1200w.png`);
  await png(`srca-icon-${v}.svg`, 512, `srca-icon-${v}-512.png`);
  await pdf(`srca-logo-${v}.svg`, `srca-logo-${v}.pdf`);
  await pdf(`srca-icon-${v}.svg`, `srca-icon-${v}.pdf`);
}
// App icons (home-screen icons for the installable field app).
await png('srca-app-icon.svg', 512, 'srca-app-icon-512.png');
await png('srca-app-icon.svg', 192, 'srca-app-icon-192.png');
await png('srca-app-icon-maskable.svg', 512, 'srca-app-icon-maskable-512.png');
await png('srca-app-icon.svg', 180, 'apple-touch-icon.png');
// The browser favicon is cropped from the selected website logo, not from the field-app icon.
await browser.close();
console.log('Exported:', fs.readdirSync(pngDir).length, 'PNG and', fs.readdirSync(pdfDir).length, 'PDF files');
