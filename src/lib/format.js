// =====================================================================================================
// src/lib/format.js: small helpers that turn stored text into safe HTML for the public pages.
// =====================================================================================================

/** Escape the five characters that matter in HTML, so stored text can never become a script or a tag. */
function escapeHtml(text) {
  return String(text ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/**
 * Turn an article body into HTML. The body is plain text with a tiny set of conventions:
 *   a line starting "## "   becomes a heading
 *   lines starting "- "     become a bullet list
 *   anything else           becomes a paragraph (blank lines separate paragraphs)
 * The text is escaped FIRST, so nothing a writer types can inject HTML or scripts.
 */
function renderBody(text) {
  const blocks = String(text ?? '').replace(/\r\n/g, '\n').split(/\n{2,}/);
  const html = [];
  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trimEnd()).filter((l) => l.trim() !== '');
    if (!lines.length) continue;
    let i = 0;
    // A block can start with a heading line followed by its paragraph, because "## Title\nText" is how the seed data is written.
    while (i < lines.length) {
      if (lines[i].startsWith('## ')) { html.push(`<h2>${escapeHtml(lines[i].slice(3))}</h2>`); i += 1; continue; }
      if (lines[i].startsWith('- ')) {
        const items = [];
        while (i < lines.length && lines[i].startsWith('- ')) { items.push(`<li>${escapeHtml(lines[i].slice(2))}</li>`); i += 1; }
        html.push(`<ul>${items.join('')}</ul>`); continue;
      }
      const para = [];
      while (i < lines.length && !lines[i].startsWith('## ') && !lines[i].startsWith('- ')) { para.push(escapeHtml(lines[i])); i += 1; }
      html.push(`<p>${para.join('<br>')}</p>`);
    }
  }
  return html.join('\n');
}

/** Cut long text for table cells and cards, adding an ellipsis. */
function clip(text, n) {
  const s = String(text ?? '');
  return s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s;
}

/** "Nov 18, 2026" for a Date or date string; "" if it is missing or invalid. */
function fmtDate(value) {
  const d = value ? new Date(value) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '';
}

// Small words stay lowercase in titles (the team's rule: titles, labels and buttons are Title Case; sentences stay sentences).
const SMALL_WORDS = new Set(['a', 'an', 'and', 'as', 'at', 'by', 'for', 'in', 'of', 'on', 'or', 'the', 'to', 'with']);
/** "help article" -> "Help Article";  "pillars of interest" -> "Pillars of Interest". The first word is always capitalized. */
function titleCase(text) {
  return String(text ?? '').split(' ').map((word, i) => (i > 0 && SMALL_WORDS.has(word.toLowerCase()) ? word.toLowerCase() : word.charAt(0).toUpperCase() + word.slice(1))).join(' ');
}

module.exports = { escapeHtml, renderBody, clip, fmtDate, titleCase };
