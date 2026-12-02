// docs/is404/build-architecture.mjs: draws the labeled architecture diagram the IS 404 handoff requires, as SVG, and exports a PNG.
//
// The brief asks for a diagram "showing Availability Zones, subnets, Beanstalk components (EC2, ALB), and DB instance(s)". Solid boxes are
// what runs from day one; dashed boxes are what is added when load grows or as an optional upgrade. CIDR blocks match infra/srca-network.yaml.
// If you change the real environment, change this file and run it again:   node docs/is404/build-architecture.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const here = path.dirname(fileURLToPath(import.meta.url));
const C = { ocean: '#12456F', deep: '#0C2F4E', lagoon: '#1B6F72', sun: '#F2B632', cream: '#FAF7F0', ink: '#1C2530', muted: '#4B5563', line: '#c4c0b2' };
const out = [];
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const rect = (x, y, w, h, o = {}) => out.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${o.rx ?? 10}" fill="${o.fill ?? 'none'}" stroke="${o.stroke ?? C.line}" stroke-width="${o.sw ?? 2}"${o.dash ? ` stroke-dasharray="${o.dash}"` : ''}/>`);
const text = (x, y, s, o = {}) => out.push(`<text x="${x}" y="${y}" font-family="Calibri, Arial, sans-serif" font-size="${o.size ?? 15}" font-weight="${o.bold ? 700 : 400}" fill="${o.fill ?? C.ink}" text-anchor="${o.anchor ?? 'start'}">${esc(s)}</text>`);
const lines = (x, y, arr, o = {}) => arr.forEach((s, i) => text(x, y + i * (o.lh ?? 19), s, { ...o, bold: o.bold && i === 0 }));
const arrow = (d, o = {}) => out.push(`<path d="${d}" fill="none" stroke="${o.color ?? C.ocean}" stroke-width="3"${o.dash ? ' stroke-dasharray="7 5"' : ''} marker-end="url(#a)"/>`);
const step = (x, y, n) => { out.push(`<circle cx="${x}" cy="${y}" r="14" fill="${C.sun}" stroke="${C.deep}" stroke-width="2"/>`); text(x, y + 5, n, { anchor: 'middle', bold: true, size: 15, fill: C.deep }); };
const node = (x, y, w, h, title, sub, o = {}) => {
  rect(x, y, w, h, { fill: o.fill ?? C.ocean, stroke: o.stroke ?? C.deep, dash: o.dash, sw: 2 });
  text(x + w / 2, y + 28, title, { anchor: 'middle', bold: true, fill: o.color ?? '#fff', size: 16 });
  lines(x + w / 2, y + 50, sub, { anchor: 'middle', size: 13, fill: o.color ?? '#fff', lh: 17 });
};

const W = 1320, H = 920;
// outside the region
node(20, 400, 130, 80, 'Visitor', ['browser or phone'], { fill: C.lagoon, stroke: C.deep });
node(180, 400, 130, 80, 'DNS', ['custom hostname', '(CNAME)'], { fill: C.muted, stroke: C.deep });
// region and VPC
rect(340, 24, 830, 810, { stroke: C.deep, sw: 3, rx: 16 }); text(358, 52, 'AWS Region: us-west-2 (Oregon)', { bold: true, size: 17, fill: C.deep });
rect(356, 66, 800, 756, { stroke: C.ocean, sw: 3, rx: 14, fill: '#f4f8fb' }); text(374, 94, 'VPC  srca-vpc   10.20.0.0/16', { bold: true, size: 16, fill: C.ocean });
node(372, 400, 108, 80, 'Internet', ['gateway'], { fill: C.deep });
// availability zones
for (const [x, zone, dash] of [[500, 'A', null], [832, 'B', '8 6']]) {
  rect(x, 106, 306, 700, { stroke: C.muted, sw: 2, dash: '10 7', rx: 12 }); text(x + 14, 130, `Availability Zone ${zone}`, { bold: true, size: 16, fill: C.muted });
}
// public subnets
rect(514, 142, 278, 262, { fill: '#e7f0f5', stroke: C.ocean }); text(526, 164, 'Public subnet', { bold: true, size: 13, fill: C.ocean }); text(526, 182, 'srca-subnet-public1  10.20.0.0/24', { size: 13, fill: C.ocean });
rect(846, 142, 278, 262, { fill: '#e7f0f5', stroke: C.ocean }); text(858, 164, 'Public subnet', { bold: true, size: 13, fill: C.ocean }); text(858, 182, 'srca-subnet-public2  10.20.1.0/24', { size: 13, fill: C.ocean });
// load balancer across both public subnets
rect(524, 196, 590, 62, { fill: C.deep, stroke: C.deep, rx: 10 });
text(819, 222, 'Application Load Balancer (Elastic Beanstalk)', { anchor: 'middle', bold: true, fill: '#fff', size: 16 });
text(819, 244, 'listens on 443 (HTTPS, certificate from ACM) and 80 (redirects to HTTPS); spans both zones', { anchor: 'middle', fill: '#fff', size: 13 });
// web servers
node(544, 290, 238, 96, 'EC2 web server', ['t3.micro, Node.js 22 behind nginx', 'security group srca-app-sg'], {});
node(876, 290, 238, 96, 'EC2 web server (later)', ['added when load grows', 'Auto Scaling: 1 to 2 servers'], { dash: '8 5', fill: '#5d86a8', stroke: C.ocean });
// private subnets
rect(514, 450, 278, 340, { fill: '#eef2ee', stroke: C.lagoon }); text(526, 760, 'Private subnet', { bold: true, size: 13, fill: C.lagoon }); text(526, 778, 'srca-subnet-private1  10.20.10.0/24', { size: 13, fill: C.lagoon });
rect(846, 450, 278, 340, { fill: '#eef2ee', stroke: C.lagoon }); text(858, 760, 'Private subnet', { bold: true, size: 13, fill: C.lagoon }); text(858, 778, 'srca-subnet-private2  10.20.11.0/24', { size: 13, fill: C.lagoon });
node(544, 540, 238, 130, 'RDS PostgreSQL  srca-db', ['db.t4g.micro, single instance', 'encrypted, not publicly accessible', 'automated backups kept 7 days'], { fill: C.lagoon, stroke: C.deep });
text(663, 694, 'security group srca-db-rds-sg:', { anchor: 'middle', size: 13, fill: C.deep, bold: true });
lines(663, 712, ['port 5432 only from srca-app-sg', 'and srca-db-admin-sg'], { anchor: 'middle', size: 13, fill: C.deep, lh: 17 });
node(876, 540, 238, 130, 'Standby database', ['optional upgrade', 'Multi-AZ puts a standby here', 'not running today'], { dash: '8 5', fill: '#7fb0b2', stroke: C.lagoon, color: C.deep });
text(995, 694, 'The database subnet group', { anchor: 'middle', size: 13, fill: C.muted }); text(995, 712, 'srca-db-subnet-group covers', { anchor: 'middle', size: 13, fill: C.muted }); text(995, 730, 'both private subnets.', { anchor: 'middle', size: 13, fill: C.muted });
// services outside the VPC
rect(1186, 106, 124, 548, { stroke: C.muted, sw: 2, rx: 12 }); lines(1196, 130, ['Other AWS', 'services'], { bold: true, size: 15, fill: C.muted });
node(1196, 170, 104, 128, 'S3', ['private photo', 'store; public', 'access blocked'], { fill: C.muted, stroke: C.deep });
node(1196, 314, 104, 96, 'Secrets', ['Manager', 'passwords, keys'], { fill: C.muted, stroke: C.deep });
node(1196, 426, 104, 96, 'SES', ['sends email', 'from our domain'], { fill: C.muted, stroke: C.deep });
node(1196, 538, 104, 96, 'CloudWatch', ['logs and', 'health'], { fill: C.muted, stroke: C.deep });
// arrows (numbers match the traffic flow in the handoff document)
arrow('M150 440 L180 440'); arrow('M310 440 L372 440'); arrow('M480 440 L498 440 L498 227 L524 227');
arrow('M663 258 L663 290'); arrow('M995 258 L995 290');
arrow('M663 386 L663 540', { color: C.lagoon }); arrow('M995 386 L995 430 L720 430 L720 540', { color: C.lagoon, dash: true });
arrow('M1114 330 L1186 236', { dash: true, color: C.muted });
step(165, 424, '1'); step(342, 424, '2'); step(512, 330, '3'); step(645, 276, '4'); step(645, 480, '5'); step(1166, 300, '6');
// legend
rect(20, 560, 300, 232, { stroke: C.line, sw: 1.5, rx: 10, fill: '#fff' }); text(34, 586, 'How to read this', { bold: true, size: 15 });
lines(34, 610, ['Solid box: runs from day one.', 'Dashed box: added when load grows,', 'or an optional upgrade.', '', '1  Visitor asks DNS for our address', '2  Traffic reaches the internet gateway', '3  Load balancer ends HTTPS, redirects HTTP', '4  Forwarded to a healthy web server', '5  The server queries the private database', '6  Photos, email, secrets, logs use AWS services'], { size: 13, lh: 17 });
const body = out.join('\n');
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="SR&amp;C architecture: two Availability Zones, load balancer, web servers, private database">
<title>SR&amp;C architecture on AWS</title>
<defs><marker id="a" markerUnits="userSpaceOnUse" markerWidth="14" markerHeight="14" refX="11" refY="7" orient="auto"><path d="M0,1 L13,7 L0,13 z" fill="${C.ocean}"/></marker></defs>
<rect width="${W}" height="${H}" fill="${C.cream}"/>
<text x="${W / 2}" y="30" text-anchor="middle" font-family="Georgia, serif" font-size="22" font-weight="700" fill="${C.deep}">SR&amp;C on AWS: how a visitor's request reaches the database</text>
<g transform="translate(0,40)">
${body}
</g>
</svg>
`;
fs.writeFileSync(path.join(here, 'architecture.svg'), svg);
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 2 });
await page.setContent(`<style>html,body{margin:0}</style>${svg}`);
await page.screenshot({ path: path.join(here, 'architecture.png') });
await browser.close();
console.log('Wrote docs/is404/architecture.svg and architecture.png');
