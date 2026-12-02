// =====================================================================================================
// src/lib/charts.js: small server-drawn SVG charts for the Metrics page (views/admin/metrics.ejs).
//
// Why hand-drawn SVG and not a chart library: the admin site's Content-Security-Policy forbids inline styles and only allows scripts from
// our own origin, and a chart library would add hundreds of kilobytes for four charts. SVG attributes (x, y, width, d) are not styles, so
// the CSP allows them, and every color comes from a class in public/css/site.css.
//
// Hover: each week is a <g class="chart-col"> with an invisible hit area the full height of the plot and a <title>, so the browser's
// own tooltip shows the exact numbers, and CSS (.chart-col:hover) highlights that week. No JavaScript.
// Accessibility: every chart is role="img" with a label, and the page prints the same numbers in a table beside it.
// Safety: numbers are coerced with Number(); every piece of text is escaped here, because the view prints the result with <%- %>.
// =====================================================================================================

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const r1 = (n) => Math.round(n * 10) / 10;

/** A "nice" axis: a step of 1, 2 or 5 times a power of ten (never below 1), so the top fits the data in at most four steps. */
function niceScale(maxValue, steps = 4) {
  const v = Math.max(Number(maxValue) || 0, 0);
  if (v <= steps) return { max: steps, step: 1 };                     // small counts: ticks 0, 1, 2, 3, 4
  const raw = v / steps;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= raw);
  return { max: step * Math.ceil(v / step), step };
}

/** Which x labels to print: at most `most`, always the last (the current week), evenly spaced back from it. */
function labelEvery(count, most = 6) {
  const every = Math.max(1, Math.ceil(count / most));
  return (i) => (count - 1 - i) % every === 0;
}

/** A bar with 4px rounded top corners, anchored flat on the baseline. */
function barPath(x, y, w, h) {
  if (h <= 0) return '';
  const r = Math.min(4, w / 2, h);
  return `M${r1(x)},${r1(y + h)}V${r1(y + r)}Q${r1(x)},${r1(y)} ${r1(x + r)},${r1(y)}H${r1(x + w - r)}Q${r1(x + w)},${r1(y)} ${r1(x + w)},${r1(y + r)}V${r1(y + h)}Z`;
}

function frame({ width, height, max, step, fmt, label }) {
  const pad = { l: 44, r: 14, t: 14, b: 30 };
  const plotW = width - pad.l - pad.r;
  const plotH = height - pad.t - pad.b;
  const y = (v) => pad.t + plotH - (Number(v) / max) * plotH;
  let grid = '';
  for (let v = 0; v <= max + 1e-9; v += step) {
    const yy = r1(y(v));
    grid += `<line class="chart-rule${v === 0 ? ' is-base' : ''}" x1="${pad.l}" x2="${width - pad.r}" y1="${yy}" y2="${yy}"/>`
      + `<text class="chart-tick" x="${pad.l - 8}" y="${yy + 4}" text-anchor="end">${esc(fmt(r1(v)))}</text>`;
  }
  const open = `<svg class="chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(label)}" focusable="false">`;
  return { pad, plotW, plotH, y, grid, open };
}

/**
 * A line (optionally filled below) across the weeks. A null value is a gap: no line is drawn through a week with nothing to measure.
 * @param {{labels:string[], values:(number|null)[], tips:string[], label:string, tone?:string, area?:boolean,
 *          goal?:{value:number, text:string}, fmt?:(n:number)=>string, width?:number, height?:number}} o
 */
function lineChart(o) {
  const { labels, values, tips, tone = 'ocean', area = true, goal, fmt = String, width = 640, height = 240 } = o;
  const n = labels.length;
  const top = Math.max(0, ...values.filter((v) => v != null).map(Number), goal ? goal.value * 1.25 : 0);
  const { max, step } = niceScale(top);
  const f = frame({ width, height, max, step, fmt, label: o.label });
  const colW = f.plotW / n;
  const x = (i) => f.pad.l + colW * i + colW / 2;
  const show = labelEvery(n);

  // Split into runs of known values, so a missing week breaks the line instead of joining across it.
  const runs = [];
  values.forEach((v, i) => {
    if (v == null) return;
    if (!runs.length || values[i - 1] == null) runs.push([]);
    runs[runs.length - 1].push([x(i), f.y(v)]);
  });
  const base = f.y(0);
  let marks = '';
  for (const run of runs) {
    const d = run.map(([px, py], k) => `${k ? 'L' : 'M'}${r1(px)},${r1(py)}`).join('');
    if (area && run.length > 1) marks += `<path class="chart-area ${tone}" d="${d}L${r1(run[run.length - 1][0])},${r1(base)}L${r1(run[0][0])},${r1(base)}Z"/>`;
    marks += `<path class="chart-line ${tone}" d="${d}"/>`;
  }
  let goalLine = '';
  if (goal) {
    const gy = r1(f.y(goal.value));
    goalLine = `<line class="chart-goal" x1="${f.pad.l}" x2="${width - f.pad.r}" y1="${gy}" y2="${gy}"/>`
      + `<text class="chart-goal-label" x="${width - f.pad.r - 4}" y="${gy - 6}" text-anchor="end">${esc(goal.text)}</text>`;
  }
  let cols = '';
  labels.forEach((lab, i) => {
    const v = values[i];
    const cx = r1(x(i));
    cols += `<g class="chart-col"><title>${esc(tips[i])}</title>`
      + `<rect class="chart-hit" x="${r1(f.pad.l + colW * i)}" y="${f.pad.t}" width="${r1(colW)}" height="${r1(f.plotH)}"/>`
      + `<line class="chart-guide" x1="${cx}" x2="${cx}" y1="${f.pad.t}" y2="${r1(base)}"/>`
      + (v == null ? '' : `<circle class="chart-dot ${tone}${i === n - 1 ? ' is-last' : ''}" cx="${cx}" cy="${r1(f.y(v))}" r="${i === n - 1 ? 5 : 4}"/>`)
      + (show(i) ? `<text class="chart-tick" x="${cx}" y="${height - 8}" text-anchor="middle">${esc(lab)}</text>` : '')
      + '</g>';
  });
  return `${f.open}${f.grid}${goalLine}${marks}${cols}</svg>`;
}

/**
 * Grouped bars: one group per week, one bar per series, with a 2px gap between bars in a group.
 * @param {{labels:string[], series:{tone:string, values:number[]}[], tips:string[], label:string, fmt?:(n:number)=>string, width?:number, height?:number}} o
 */
function barChart(o) {
  const { labels, series, tips, fmt = String, width = 640, height = 240 } = o;
  const n = labels.length;
  const { max, step } = niceScale(Math.max(0, ...series.flatMap((s) => s.values.map(Number))));
  const f = frame({ width, height, max, step, fmt, label: o.label });
  const colW = f.plotW / n;
  const groupW = Math.min(colW * 0.72, 44);
  const gap = 2;
  const barW = (groupW - gap * (series.length - 1)) / series.length;
  const show = labelEvery(n);
  let cols = '';
  labels.forEach((lab, i) => {
    const gx = f.pad.l + colW * i + (colW - groupW) / 2;
    let bars = '';
    series.forEach((s, k) => {
      const v = Number(s.values[i]) || 0;
      const yy = f.y(v);
      bars += `<path class="chart-bar ${s.tone}" d="${barPath(gx + k * (barW + gap), yy, barW, f.y(0) - yy)}"/>`;
    });
    cols += `<g class="chart-col"><title>${esc(tips[i])}</title>`
      + `<rect class="chart-hit" x="${r1(f.pad.l + colW * i)}" y="${f.pad.t}" width="${r1(colW)}" height="${r1(f.plotH)}"/>`
      + bars
      + (show(i) ? `<text class="chart-tick" x="${r1(f.pad.l + colW * i + colW / 2)}" y="${height - 8}" text-anchor="middle">${esc(lab)}</text>` : '')
      + '</g>';
  });
  return `${f.open}${f.grid}${cols}</svg>`;
}

/** A tiny trend line for a stat tile. Decorative: the tile prints the number and the change in words. */
function sparkline(values, tone = 'ocean') {
  const w = 120;
  const h = 32;
  const nums = values.map((v) => (v == null ? null : Number(v)));
  const known = nums.filter((v) => v != null);
  if (known.length < 2) return '';
  const max = Math.max(...known);
  const min = Math.min(0, ...known);
  const span = max - min || 1;
  const x = (i) => 2 + (i / (nums.length - 1)) * (w - 4);
  const y = (v) => h - 3 - ((v - min) / span) * (h - 6);
  let d = '';
  let pen = false;
  nums.forEach((v, i) => {
    if (v == null) { pen = false; return; }
    d += `${pen ? 'L' : 'M'}${r1(x(i))},${r1(y(v))}`;
    pen = true;
  });
  const lastI = nums.length - 1 - [...nums].reverse().findIndex((v) => v != null);
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" aria-hidden="true" focusable="false">`
    + `<path class="chart-line ${tone}" d="${d}"/><circle class="chart-dot ${tone}" cx="${r1(x(lastI))}" cy="${r1(y(nums[lastI]))}" r="3"/></svg>`;
}

module.exports = { lineChart, barChart, sparkline, niceScale };
