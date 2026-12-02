# SRCA Design System

How the SRCA website looks and why. The logo, photo rules and brand story live in [`BRAND.md`](BRAND.md); this file covers the pieces the site is built from.

**The code is the source of truth.** Every value below is a CSS custom property in the `:root` block at the top of [`public/css/site.css`](../public/css/site.css). To change the look, change the token there, then update the table here. Components use tokens only, never raw hex values, so one edit changes the whole site.

**What it should feel like:** clear, hopeful and locally grounded. Crisp white and coastal mist create an open page; deep ocean blue anchors navigation and headings; forest green marks growth and livelihoods; sun gold adds small warm accents.

## Colors

These are the official identity colors. Contrast ratios below use the WCAG relative-luminance formula. Normal text needs at least 4.5:1; large text and meaningful control boundaries need at least 3:1.

| CSS token | Hex | Use | Contrast |
|---|---|---|---|
| `--color-primary` | `#0051BA` | Links, main buttons, key headings | 7.28:1 on white; 6.45:1 on coastal mist |
| `--color-secondary` | `#215B33` | Growth and livelihood accents | 8.05:1 on white |
| `--color-secondary-dark` | `#184426` | Small green text and green badges | 11.09:1 on white; 9.64:1 on green tint |
| `--color-accent` | `#FCD116` | Sun gold details, borders, tags, and decorative lines | 9.40:1 on the deep blue footer; use charcoal text on gold |
| `--color-text` | `#1A2228` | Main copy and text on gold | 10.95:1 on gold |
| `--color-bg` | `#FFFFFF` | Main page and cards | — |
| `--color-surface` | `#F4F6F8` | Alternating sections and table surfaces | — |

Supporting tokens provide dark-blue hover states, pale blue and green tints, borders, and muted text. Gold is not used as text on white or coastal mist.

### States

| Tokens | Use | Contrast |
|---|---|---|
| `--ok-bg` / `--ok-ink` / `--ok-line` | Success and "approved" UI states | 7.2:1 |
| `--err-bg` / `--err-ink` / `--err-line` | Errors and destructive actions | err-ink 6.5:1 on white, 5.8:1 on paper |
| `--warn-bg` / `--warn-ink` / `--warn-line` | Draft banners and warnings | 10.1:1 |

Do not rely on color alone: "approved" also says "approved", errors also say what is wrong.

### Pillars (map only)

| Token | Value | Use | Contrast |
|---|---|---|---|
| `--pillar-education` | `#8A5D00` | Education dots on the Where We Work map, its legend and tags (a deep gold; Sun Gold is too light on white) | 5.8:1 on white |
| `--pillar-water` | `#0051BA` | Clean Water and Shelter (Deep Ocean Blue) | 7.3:1 on white |
| `--pillar-jobs` | `#215B33` | Job Creation (Island Forest Green) | 8.0:1 on white |

Always next to the pillar's name (marker labels, filter buttons, tags), never color alone.

## Type

| Token | Size | Font | Use |
|---|---|---|---|
| `--text-display` | 42 to 80 px | Serif 400 | The home page headline only |
| `--text-h1` | 37 to 60 px | Serif 400 | Page titles |
| `--text-h2` | 29 to 40 px | Serif 400 | Section titles |
| `--text-h3` | 19 px | Sans 600 | Small headings inside content |
| `--text-lead` | 18 to 22 px | Serif 400 | The sentence under a page title |
| `--text-body` | 17 px | Sans 400, line-height 1.6 | Everything else |
| `--text-small` | 14 px | Sans | Captions, small buttons |
| `--text-eyebrow` | 12 px | Sans 700, uppercase, 0.12em tracking | Labels above headings |

- **Serif:** Source Serif 4, self-hosted (`--font-head`). Headings use the regular weight; size makes the hierarchy, not boldness.
- **Sans:** the device's own font (`--font`). No download, and it is what the reader is used to.
- A short phrase in the home headline may use forest green for emphasis. Keep gold as a decorative accent on light backgrounds.

## Space, shape and depth

- **Space:** an 8 px scale, `--space-1` (4 px) to `--space-10` (128 px). Sections use `--space-10` top and bottom on desktop and `--space-8` on phones. Card padding is `--space-5` (24 px). Be generous; empty paper is part of the design.
- **Corners:** `--radius-sm` 12 px (inputs), `--radius` 20 px (cards), `--radius-lg` 32 px (page photos), `--radius-pill` (buttons, nav, chips).
- **Shadows:** almost none. `--shadow-1` only when a card is hovered, `--shadow-2` only for dialogs. Use hairlines and background changes to separate things instead.
- **Width:** content is at most `--container` (1200 px) wide; long reading text is at most 780 px (`.container.narrow`).

## Components

| Component | Class | Rules |
|---|---|---|
| Primary button | `.btn.btn-primary` | Ocean pill. One per view on light backgrounds |
| Secondary button | `.btn.btn-secondary` | Ocean outline pill |
| Sun button | `.btn.btn-sun` | The main action on photos and dark bands |
| Ghost button | `.btn.btn-ghost` | White outline pill for other actions on dark |
| Sizes | `.btn-sm`, `.btn-lg`, `.btn-block` | Every button is at least 44 px tall (36 px for `.btn-sm`) |
| Eyebrow | `.eyebrow` | Short label with a sun dash before it. Ocean on light, sun on dark |
| Hero | `.hero` + `.hero-grid` + `.hero-visual` | Mission copy beside a photo, blue primary action, and three live figures from `results.js` |
| Page photo | `partials/page-photo.ejs` | A wide rounded photo under a page title |
| Card | `.card` | White, hairline border, 20 px corners |
| Pillar card | `partials/pillar-card.ejs` | Photo on top (4:3), icon, serif title, short text, "Read more" |
| Stat | `.stat` | White card, sun tab on top, big ocean serif number. Numbers always come from `src/lib/results.js` with an "as of" date |
| Band | `.band` (+ `.band-img`, `.band-shade`) | Night background, optional photo on the right fading in |
| Nav | `.site-nav` | Pill links; the current page gets an ocean-soft pill |
| Footer | `.site-footer` | Night band, white logo, sun column headings |
| Forms | `.field` | White fields, 12 px corners, ocean focus ring; errors in err-ink with a message, never color alone |
| Tables | `.data-table` | White, small uppercase headers, hairline rows |

## Photos

- Every photo is listed in [`src/lib/photos.js`](../src/lib/photos.js). Templates ask for one by name (`photo('hero')`) and get the URL, sizes and alt text. Pillar photos are keyed by the pillar's slug.
- **The current photos are Unsplash placeholders**, loaded from Unsplash's servers (allowed in the Content-Security-Policy in `src/createApp.js`). Only the hero and the About photo are known to be from the Solomon Islands. Replace them with SRCA's own photos (with consent records, see `BRAND.md`), then remove `images.unsplash.com` from the policy and the footer note.
- Photos with text on top always get a shade (`.hero-shade`, `.band-shade`) so the text passes contrast whatever the photo.
- Photo sizes come from `srcset`, so phones download small versions. Every public page must stay under 1 MB (checked by `npm run test:a11y`).
- Decorative photos (on cards that already have a heading) get `alt=""`; content photos describe what is happening.

## Do and Don't

**Do**
- Use crisp white for the main page and coastal mist for alternating sections.
- Use blue for links and primary actions; green for livelihood and growth; gold for visual accents.
- Pair the serif headings with the sans body; let size carry the hierarchy.
- Leave big gaps between sections.
- Add new colors as tokens in `:root` and document them here.

**Don't**
- Put gold text on white or coastal mist.
- Keep interface status green for success; use Island Green only as a brand illustration color.
- Set body text in the serif.
- Add heavy shadows, gradients on buttons, or glass effects.
- Write a hex value inside a component rule.
