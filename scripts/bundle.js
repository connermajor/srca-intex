// =====================================================================================================
// scripts/bundle.js: builds the zip file you upload to AWS Elastic Beanstalk.   Run:  npm run bundle
//
// Elastic Beanstalk wants package.json at the TOP of the zip (not inside a folder), and it runs
// "npm install" itself, so node_modules is left out. Tests, local settings (.env) and this script are
// left out too. The result is dist/srca-intex-<version>.zip
// =====================================================================================================
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const { version } = require(path.join(root, 'package.json'));
const out = path.join(root, 'dist', `srca-intex-${version}.zip`);

// Only these files and folders go into the zip. .ebextensions holds load balancer settings (HTTPS listener and the
// HTTP-to-HTTPS redirect); Beanstalk only reads it from the top of the zip.
const INCLUDE = ['server.js', 'package.json', 'package-lock.json', 'src', 'views', 'public', 'database', 'db', 'content', '.ebextensions'];
for (const item of INCLUDE) {
  if (!fs.existsSync(path.join(root, item))) throw new Error(`Cannot bundle: "${item}" is missing.`);
}

fs.mkdirSync(path.dirname(out), { recursive: true });
fs.rmSync(out, { force: true });
// "zip" ships with macOS and Linux. -r = include folders, -X = leave out extra file attributes, -q = quiet.
execFileSync('zip', ['-r', '-X', '-q', out, ...INCLUDE, '-x', '*.DS_Store'], { cwd: root, stdio: 'inherit' });

// Show what went in, so a mistake (like a stray .env) is obvious before uploading.
const listing = execFileSync('unzip', ['-Z1', out], { cwd: root, encoding: 'utf8' }).trim().split('\n');
const bad = listing.filter((f) => /(^|\/)(\.env|node_modules)(\/|$)/.test(f));
if (bad.length) throw new Error(`The zip contains files that must not be uploaded: ${bad.join(', ')}`);
console.log(`Created ${path.relative(root, out)} (${listing.length} files, ${(fs.statSync(out).size / 1024).toFixed(0)} KB)`);
console.log('package.json is at the top of the zip:', listing.includes('package.json'));
