# SRCA Brand Guide

> **Status: the logo is a placeholder (version 1).** The team has agreed it stands in for now and a new logo will be made later. When it is replaced, regenerate or swap the files listed under "Logo Files" (the site reads `public/img/srca-logo.svg`, `public/img/favicon.svg`, and the app icons in `public/field/`), and revisit the palette and "The Idea" below.

The identity for Solomon Rise & Care Association (SRCA): logo, colors, type, and photo guidance. It covers the website, the field app, and printed materials.

**Ownership:** SRCA owns all rights to the logo and this brand. The mark is original artwork drawn for this project (basic shapes only), and the typeface is open source (SIL Open Font License). Nothing here is licensed from a third party.

## The Idea

**A sun rising over the water.** "Rise" is the sun and "Care" is the water (clean water is one of SRCA's three pillars). It is intentionally simple: a half circle and two wave lines. That keeps it readable at the size of a browser tab and prints cleanly in one color on a low-cost printer.

**Cultural fit.** The mark uses only plain geometry. It deliberately does **not** borrow traditional patterns, carvings, canoe prows, or other designs that belong to particular communities and may carry meaning we do not understand. The palette echoes the blue, yellow, and green of the Solomon Islands flag without copying it. **Before launch, ask SRCA's local team to look at the logo and the site and tell us if anything reads wrong.**

> **Open question for the client:** the kickoff presentation's title slide shows an existing logo (a flower with flag-colored stripes), while the project brief says SRCA has no visual identity. We designed an original mark as the brief asks and did not copy that one. Please ask the TA whether the slide's logo is official; if SRCA already uses it, the team should discuss before presenting ours as "the" brand.

## Logo Files

All in `brand/`. SVG is the editable master; open it in Figma, Inkscape, or Illustrator. The lettering is converted to outlines, so no font is needed to display or print it.

| Use | Color | One-color black | One-color white |
|---|---|---|---|
| **Full logo** (icon, name, and "Association") | `logo/srca-logo-color.svg` | `logo/srca-logo-black.svg` | `logo/srca-logo-white.svg` |
| **Compact icon** (favicon, small spaces) | `logo/srca-icon-color.svg` | `logo/srca-icon-black.svg` | `logo/srca-icon-white.svg` |
| **App icon** (home screen, social avatar) | `logo/srca-app-icon.svg` and `logo/srca-app-icon-maskable.svg` | | |

Exports: `png/` (1200 px wide logos, 512 px icons, and the 192, 512, 180, and 32 px app icons) and `pdf/` (vector, for print shops). Regenerate everything with `node brand/build/build-logo.mjs` and then `node brand/build/export-logo.mjs` (see the comments at the top of each script).

**Which one to use:** the color logo on cream or white. The white logo on the dark blue. The black logo for one-color printing, photocopies, and forms. The compact icon when the full logo would be smaller than 100 px wide.

**Minimum size:** full logo, 120 px (30 mm) wide. Below that the word "Association" is too small to read, so use the compact icon. Compact icon, 16 px.

**Clear space:** keep a margin around the logo equal to the height of the sun (about a quarter of the icon). Do not crowd it with text or edges.

**Do not:** stretch or rotate the logo, recolor it outside the palette, put the color logo on a busy photo (use the white version over a dark area instead), or add shadows and outlines.

## Colors

All text colors pass WCAG 2.2 AA (4.5:1 for normal text) on the backgrounds they are used on. Ratios below are computed, not estimated.

| Name | Hex | Use | Contrast |
|---|---|---|---|
| Ocean | `#12456F` | Buttons, links, headings, the logo's waves | 9.3:1 on cream; white on it 10.0:1 |
| Deep Ocean | `#0C2F4E` | Dark bands, hover state | white on it 13.7:1 |
| Lagoon | `#1B6F72` | Accents, icons, focus ring | 5.5:1 on cream |
| Sun | `#F2B632` | The sun in the logo; the button on dark bands. **Never text on a light background** | dark text on it 8.5:1; it on Deep Ocean 7.5:1 |
| Leaf | `#2B6A43` | Success and "approved" | 6.1:1 on cream |
| Hibiscus | `#A33B2A` | Errors and warnings | 6.1:1 on cream |
| Ink | `#1C2530` | Body text | 14.5:1 on cream |
| Muted | `#4B5563` | Captions, secondary text | 7.1:1 on cream |
| Cream | `#FAF7F0` | Page background bands | |
| Sand | `#EFE8D8` | Alternate backgrounds | ink on it 12.7:1 |

Do not rely on color alone to carry meaning (for example, "approved" also has the word "approved").

## Type

- **Headings: Source Serif 4** (weights 400 and 600). Open source (SIL OFL), self-hosted from `public/fonts/` (21 KB per weight). A warm, readable serif that holds up at small sizes.
- **Body text: the device's own font** (`system-ui`, which is Roboto on most Android phones). It costs no download, which matters on expensive data, and it is the font the reader finds easiest on their own phone.
- Body size 16 px or larger. Headings fall back to Georgia if the font file cannot load.

## Photo Guidance

Photos matter most for trust, and they carry the most risk to the people in them.

1. **Consent first, always.** No photo of a person is used without their consent, recorded in the field app. For a child, a parent or guardian must consent. The consent record travels with the photo, and a withdrawn photo comes off the site (see `docs/privacy-policy.md`).
2. **Dignity over drama.** Show people as capable participants: building a water station, running a business, sitting in a classroom. Avoid pity imagery, "before and after" framing, and close-ups of distress.
3. **Show local people leading.** SRCA's crews build the stations and its local team runs the work. Photos should show who actually does it.
4. **Name and place, with permission.** Where the person agrees, caption with their first name and the place. Otherwise caption the activity.
5. **Natural light and honest scenes.** No staged poses and no stock photos of the Solomon Islands.
6. **Weight.** Photos are shrunk on the phone to about 150 KB and served at the size shown. Any page used in the Solomon Islands stays under 1 MB.
7. **Alt text on every photo:** describe what is happening, not "image of". Photos that are decoration get empty alt text.
8. **No photos in this repository** unless SRCA has given permission and we have the consent records. The kickoff slides' photos are SRCA's and are not ours to republish.
