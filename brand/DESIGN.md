# SRCA Design System

How the SRCA website looks and why. The logo, photo rules and brand story live in [`BRAND.md`](BRAND.md); this file covers the pieces the site is built from.

**The code is the source of truth.** Every value below is a CSS custom property in the `:root` block at the top of [`public/css/site.css`](../public/css/site.css). To change the look, change the token there, then update the table here. Components use tokens only, never raw hex values, so one edit changes the whole site.

**What it should feel like:** warm, calm and trustworthy, like a well-printed annual report. Tan paper, the ocean blue and sun yellow of the logo (which echo the Solomon Islands flag), near-black for weight, real photos of real places, and lots of space.

## Colors

All ratios are computed (WCAG 2.2 formula), not estimated. AA needs 4.5:1 for normal text and 3:1 for large text and for borders that identify a control.

### Ocean (blue): the brand color

| Token | Hex | Use | Contrast |
|---|---|---|---|
| `--ocean` | `#12456F` | Links, primary buttons, eyebrows, icons, numbers, active nav | 8.9:1 on paper, 8.1:1 on sand; white on it 10.0:1 |
| `--ocean-deep` | `#0C2F4E` | Hover, the photo shade in the hero | white on it 13.7:1 |
| `--ocean-bright` | `#1F6FB2` | Small highlights on dark backgrounds only | |
| `--ocean-soft` | `#E2EBF3` | Icon tiles, active nav pill, notices | ocean on it 8.3:1 |
| `--ocean-line` | `#BCD0E1` | Blue dividers | |

### Sun (yellow): warmth and the main action on dark

| Token | Hex | Use | Contrast |
|---|---|---|---|
| `--sun` | `#F2B632` | The main button on photos and dark bands; eyebrows and highlights on dark | ink on it 9.4:1; it on night 10.1:1, on ocean-deep 7.5:1 |
| `--sun-hover` | `#F6C75C` | Hover for sun buttons | |
| `--sun-deep` | `#C98F12` | The dash before eyebrows on light backgrounds (decoration only) | |
| `--sun-soft` | `#FBECC4` | Soft highlight backgrounds | |

**Never set yellow text on a light background.** It fails contrast.

### Tan paper: the page

| Token | Hex | Use |
|---|---|---|
| `--paper` | `#F7F1E8` | The default page background (not white) |
| `--sand` | `#EFE6D6` | Alternate section background (results) |
| `--surface` | `#FFFFFF` | Cards, inputs, tables, dialogs |
| `--line` | `#E1D8C8` | Hairline borders and dividers |
| `--line-strong` | `#8C877E` | Form field borders (3.6:1 on white) |

### Ink and night

| Token | Hex | Use | Contrast |
|---|---|---|---|
| `--ink` | `#1C1B1A` | Body text and headings | 15.3:1 on paper |
| `--ink-2` | `#4A4741` | Secondary text | 8.2:1 on paper |
| `--ink-3` | `#66625C` | Captions, meta, "as of" lines | 5.4:1 on paper, 4.9:1 on sand, 6.1:1 on white |
| `--night` | `#121417` | Footer, admin bar, dark bands | |
| `--on-dark` | `#FFFFFF` | Text on night, ocean-deep and photos | |
| `--on-dark-2` | `#D6D2CA` | Secondary text on dark | 12.2:1 on night |

### States

| Tokens | Use | Contrast |
|---|---|---|
| `--ok-bg` / `--ok-ink` / `--ok-line` | Success and "approved". The only place green is used | 7.2:1 |
| `--err-bg` / `--err-ink` / `--err-line` | Errors and destructive actions | err-ink 6.5:1 on white, 5.8:1 on paper |
| `--warn-bg` / `--warn-ink` / `--warn-line` | Draft banners and warnings | 10.1:1 |

Do not rely on color alone: "approved" also says "approved", errors also say what is wrong.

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
- One word or phrase in the home headline may be set in italic sun yellow (`<em>`) for emphasis. Use it once, never in body text.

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
| Hero | `.hero` + `.hero-img` + `.hero-shade` | Full-bleed photo, ocean shade, headline bottom-left, sun and ghost buttons, three numbers from `results.js` |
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
- Default to the paper background, not white.
- Use ocean for links and the one main button; sun for the main button on dark.
- Pair the serif headings with the sans body; let size carry the hierarchy.
- Leave big gaps between sections.
- Add new colors as tokens in `:root` and document them here.

**Don't**
- Put yellow text on a light background.
- Use green for anything but success.
- Set body text in the serif.
- Add heavy shadows, gradients on buttons, or glass effects.
- Write a hex value inside a component rule.
