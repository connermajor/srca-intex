// docs/is402/build-erd.mjs: draws the entity relationship diagram (ERD) for IS 402 from the REAL database, so it can never
// disagree with database/schema.sql and db/migrations/.
//
// How: it builds the tables in a database you name (the same safe-to-repeat setup the app runs at startup), reads the tables,
// columns, primary keys, unique columns and foreign keys from PostgreSQL's own catalog, writes them as a Mermaid ER diagram
// (docs/is402/erd.mmd), and renders that to docs/is402/erd.svg and erd.png in a headless browser.
//
// Run (use a LOCAL database; it creates the tables if they are missing and changes nothing else):
//   ERD_DATABASE_URL=postgres://user@localhost:5432/srca_dev node docs/is402/build-erd.mjs
//
// Decisions:
//   * `session` (sign-in sessions, owned by connect-pg-simple), `audit_log` (no foreign keys on purpose) and `rate_limits` (live request
//     counts for the sign-in and form limits) are left out: they are plumbing, not part of the 3NF data model.
//   * Relationship lines use crow's-foot notation. The parent side is "exactly one" when the foreign key column is NOT NULL,
//     and "zero or one" when it may be empty. The child side is always "zero or many".
//   * Rendering needs Mermaid and its ELK layout, loaded from the jsDelivr CDN at pinned versions.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { chromium } from 'playwright-core';

const require = createRequire(import.meta.url);
const { Pool } = require('pg');
const { initDb } = require('../../src/initDb.js');

const here = path.dirname(fileURLToPath(import.meta.url));
const MERMAID = 'https://cdn.jsdelivr.net/npm/mermaid@11.4.1/dist/mermaid.esm.min.mjs';
// ELK lays out a 19-table diagram with far fewer crossing lines than Mermaid's default layout.
const ELK = 'https://cdn.jsdelivr.net/npm/@mermaid-js/layout-elk@0.1.7/dist/mermaid-layout-elk.esm.min.mjs';
const SKIP = new Set(['session', 'audit_log', 'rate_limits']);
// Short type names: Mermaid attribute types cannot contain spaces or brackets.
const TYPE = { 'character varying': 'varchar', character: 'char', integer: 'int', bigint: 'bigint', numeric: 'numeric', boolean: 'bool',
  text: 'text', uuid: 'uuid', date: 'date', jsonb: 'jsonb', json: 'json', 'timestamp with time zone': 'timestamptz',
  'timestamp without time zone': 'timestamp' };

const url = process.env.ERD_DATABASE_URL;
if (!url) { console.error('Set ERD_DATABASE_URL to a LOCAL PostgreSQL database (see the top of this file).'); process.exit(1); }

const pool = new Pool({ connectionString: url });
await initDb(pool, {}, { log() {}, warn() {}, error() {} });     // creates any missing tables; never adds users without ADMIN_* set

const { rows: columns } = await pool.query(`
  SELECT c.table_name, c.column_name, c.data_type, c.is_nullable = 'YES' AS nullable
    FROM information_schema.columns c JOIN information_schema.tables t USING (table_schema, table_name)
   WHERE c.table_schema = 'public' AND t.table_type = 'BASE TABLE'
   ORDER BY c.table_name, c.ordinal_position`);
// Primary keys, single-column unique constraints, and foreign keys (one row per column; our foreign keys are all one column).
const { rows: keys } = await pool.query(`
  SELECT con.contype AS type, cl.relname AS table_name, a.attname AS column_name, ref.relname AS ref_table,
         array_length(con.conkey, 1) AS width
    FROM pg_constraint con
    JOIN pg_class cl ON cl.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = cl.relnamespace AND n.nspname = 'public'
    JOIN LATERAL unnest(con.conkey) AS k(attnum) ON TRUE
    JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = k.attnum
    LEFT JOIN pg_class ref ON ref.oid = con.confrelid
   WHERE con.contype IN ('p', 'u', 'f')`);
await pool.end();

const tags = new Map();         // "table.column" -> Set of PK / FK / UK
const tag = (t, c, k) => { const id = `${t}.${c}`; if (!tags.has(id)) tags.set(id, new Set()); tags.get(id).add(k); };
const links = [];
for (const k of keys) {
  if (SKIP.has(k.table_name)) continue;
  if (k.type === 'p') tag(k.table_name, k.column_name, 'PK');
  if (k.type === 'u' && k.width === 1) tag(k.table_name, k.column_name, 'UK');
  if (k.type === 'f') { tag(k.table_name, k.column_name, 'FK'); links.push(k); }
}

const tables = new Map();
for (const col of columns) {
  if (SKIP.has(col.table_name)) continue;
  if (!tables.has(col.table_name)) tables.set(col.table_name, []);
  tables.get(col.table_name).push(col);
}
const nullable = (t, c) => tables.get(t).find((x) => x.column_name === c).nullable;

// Tables first (tables with no relationships last, so the layout puts them off to the side), then the relationship lines.
const linked = new Set(links.flatMap((l) => [l.table_name, l.ref_table]));
const order = [...tables.keys()].sort((x, y) => (linked.has(y) - linked.has(x)) || x.localeCompare(y));
const out = ['erDiagram'];
for (const name of order) {
  out.push(`  ${name} {`);
  for (const col of tables.get(name)) {
    const k = ['PK', 'FK', 'UK'].filter((x) => tags.get(`${name}.${col.column_name}`)?.has(x)).join(', ');
    out.push(`    ${TYPE[col.data_type] ?? col.data_type.replace(/\W+/g, '_')} ${col.column_name}${k ? ` ${k}` : ''}`);
  }
  out.push('  }');
}
for (const link of links.sort((a, b) => (a.ref_table + a.table_name).localeCompare(b.ref_table + b.table_name))) {
  const parentSide = nullable(link.table_name, link.column_name) ? '|o' : '||';
  out.push(`  ${link.ref_table} ${parentSide}--o{ ${link.table_name} : "${link.column_name}"`);
}
const mermaidText = out.join('\n') + '\n';
fs.writeFileSync(path.join(here, 'erd.mmd'), mermaidText);

// Render with Mermaid in a headless browser, using the project's palette (brand/DESIGN.md).
// Playwright's own browser if it is downloaded; otherwise the Chrome or Edge already installed on the computer.
const launch = async () => {
  for (const channel of [undefined, 'chrome', 'msedge']) {
    try { return await chromium.launch(channel ? { channel } : {}); } catch { /* try the next one */ }
  }
  throw new Error('No browser found. Install Chrome or Edge, or run: npx playwright-core install chromium');
};
const browser = await launch();
const page = await browser.newPage({ deviceScaleFactor: 2, viewport: { width: 1600, height: 1200 } });
await page.setContent('<!doctype html><html><body style="margin:0;background:#fff"><div id="out"></div></body></html>');
const svg = await page.evaluate(async ({ text, MERMAID, ELK }) => {
  const { default: mermaid } = await import(MERMAID);
  const { default: elk } = await import(ELK);
  mermaid.registerLayoutLoaders(elk);
  mermaid.initialize({
    startOnLoad: false, theme: 'base', securityLevel: 'strict', layout: 'elk',
    elk: { mergeEdges: false, nodePlacementStrategy: 'BRANDES_KOEPF' },
    er: { useMaxWidth: false, entityPadding: 12 },
    themeVariables: { fontFamily: 'Calibri, Arial, sans-serif', fontSize: '15px', primaryColor: '#E7F0F5', primaryBorderColor: '#12456F',
      primaryTextColor: '#1C2530', lineColor: '#12456F', tertiaryColor: '#FAF7F0', attributeBackgroundColorOdd: '#FFFFFF',
      attributeBackgroundColorEven: '#F4F8FB' },
  });
  const { svg } = await mermaid.render('erd', text);
  document.getElementById('out').innerHTML = svg;
  return svg;
}, { text: mermaidText, MERMAID, ELK });
fs.writeFileSync(path.join(here, 'erd.svg'), svg);
await page.locator('#out svg').screenshot({ path: path.join(here, 'erd.png') });
await browser.close();
console.log(`Wrote docs/is402/erd.mmd, erd.svg and erd.png (${tables.size} tables, ${links.length} relationships).`);
