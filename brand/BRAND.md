# SRCA Brand Guide

> **Status: placeholder logo.** The current logo is temporary. A new direction is being explored; do not treat any draft as final until SRCA reviews it.

The identity for Solomon Rise & Care Association (SRCA): logo, colors, type, and photo guidance. It covers the website, the field app, and printed materials.

**Ownership:** SRCA owns all rights to the logo and this brand. The mark is original artwork drawn for this project (basic shapes only), and the typeface is open source (SIL Open Font License). Nothing here is licensed from a third party.

## The Idea

**The logo direction is open.** Keep the Solomon Islands flag-inspired blue, yellow, and green palette. Explore symbols that feel meaningful to Solomon Islands communities, then review the concepts with SRCA before selecting a direction.

**Cultural fit.** Any new mark should use original geometry and avoid borrowing traditional patterns, carvings, canoe prows, shell money designs, or other community-owned motifs. The blue, green, and yellow palette is inspired by the Solomon Islands flag without reproducing it. **Ask SRCA's local team to review new concepts for local meaning, accuracy, and fit.**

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

**Clear space:** keep an uncluttered margin around the logo, at least one quarter of the compact icon's height. Do not crowd it with text or edges.

**Do not:** stretch or rotate the logo, recolor it outside the palette, put the color logo on a busy photo (use the white version over a dark area instead), or add shadows and outlines.

## Colors

The site's full color, type, spacing and component rules are in **[`DESIGN.md`](DESIGN.md)** (the design system). The identity palette takes cues from ocean, tropical greenery, sunlight, and the national flag, without recreating the flag.

| Color | Hex | Use |
|---|---|---|
| Deep Ocean Blue | `#0051BA` | Primary actions, links, and headings |
| Island Forest Green | `#215B33` | Growth and livelihood accents |
| Dark Island Green | `#184426` | Small green text on light backgrounds |
| Sun Gold | `#FCD116` | Warm highlights, tags, and decorative accents |
| Charcoal Slate | `#1A2228` | Body copy and text on gold |
| Crisp White | `#FFFFFF` | Main page and cards |
| Coastal Mist | `#F4F6F8` | Secondary sections and surfaces |

Interface status colors remain semantic: success green is for approved/success states. Sun Gold is never used as text on a light background; use Charcoal Slate on gold.

Do not rely on color alone to carry meaning (for example, "approved" also has the word "approved").

## Type

- **Headings: Source Serif 4** (the site uses the regular 400 weight; 600 is available). Open source (SIL OFL), self-hosted from `public/fonts/` (21 KB per weight). A warm, readable serif that holds up at small sizes.
- **Body text: the device's own font** (`system-ui`, which is Roboto on most Android phones). It costs no download, which matters on expensive data, and it is the font the reader finds easiest on their own phone.
- Body size 16 px or larger. Headings fall back to Georgia if the font file cannot load.

## Photo Guidance

Photos matter most for trust, and they carry the most risk to the people in them.

1. **Consent first, always.** No photo of a person is used without their consent, recorded in the field app. For a child, a parent or guardian must consent. The consent record travels with the photo, and a withdrawn photo comes off the site (see `docs/privacy-policy.md`).
2. **Dignity over drama.** Show people as capable participants: building a water station, running a business, sitting in a classroom. Avoid pity imagery, "before and after" framing, and close-ups of distress.
3. **Show local people leading.** SRCA's crews build the stations and its local team runs the work. Photos should show who actually does it.
4. **Name and place, with permission.** Where the person agrees, caption with their first name and the place. Otherwise caption the activity.
5. **Natural light and honest scenes.** Prefer locally made photographs of real work and places: staff maintaining a water station, students learning, families choosing improvements, or local businesses at work. Let coast, reef, rainforest, and village settings appear when they are genuinely part of the story. Avoid staged poses, disaster tourism, pity framing, and generic stock imagery labeled as Solomon Islands.
6. **Weight.** Photos are shrunk on the phone to about 150 KB and served at the size shown. Any page used in the Solomon Islands stays under 1 MB.
7. **Alt text on every photo:** describe what is happening, not "image of". Photos that are decoration get empty alt text.
8. **No photos in this repository** unless SRCA has given permission and we have the consent records. The kickoff slides' photos are SRCA's and are not ours to republish.

For new photography, work with local staff on names, places, language, and captions. Do not infer a person's story or community from appearance, clothing, or location alone. Keep the landscape as context and the people doing the work as the focus.
