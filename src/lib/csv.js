// =====================================================================================================
// src/lib/csv.js: turns rows into a CSV file that opens correctly in Excel, and is SAFE to open.
//
// Why "safe": a spreadsheet treats a cell that starts with = + - or @ as a FORMULA. Someone could type
//   =HYPERLINK("http://evil.example", "click me")      or      =cmd|' /C calc'!A0
// into the public inquiry form. When an admin exports the CRM and opens it, the formula would run. This is called "CSV
// injection". The standard defense (OWASP) is to put an apostrophe in front of any text cell that starts with one of those
// characters, which makes the spreadsheet show it as plain text. Real numbers are left alone.
// Other details: CRLF line endings and quotes doubled (RFC 4180); a byte-order mark so Excel reads accents correctly.
// =====================================================================================================
const FORMULA_START = /^[=+\-@\t\r]/;

function cell(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);     // a real number is not a formula
  let text = value instanceof Date ? value.toISOString() : Array.isArray(value) ? value.join('; ') : String(value);
  if (FORMULA_START.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * @param {{key: string, label: string}[]} columns  which fields to write, in order, with the heading to show
 * @param {Record<string, unknown>[]} rows
 * @returns {string} the whole file
 */
function toCsv(columns, rows, { bom = true } = {}) {
  const lines = [columns.map((c) => cell(c.label)).join(','), ...rows.map((row) => columns.map((c) => cell(row[c.key])).join(','))];
  return (bom ? '﻿' : '') + lines.join('\r\n') + '\r\n';
}

module.exports = { toCsv, cell };
