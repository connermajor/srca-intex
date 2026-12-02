# SR&C Brand Guide

> **Website logo selected.** The full-color logo supplied by the user is now used on the public website. Use the upper full logo only; the lower app tile in the reference image was not selected. Ask SR&C's local team to review the mark before institutional publication. The app icon remains separate and unchanged.

The identity for Solomon Rise & Care Association (SR&C): logo, colors, type, and photo guidance. It covers the website, the field app, and printed materials.

**Artwork source:** the selected website logo was supplied as a Gemini-generated raster image. Confirm usage rights with SR&C before institutional publication. The image is not an editable vector; do not claim it is original in-house artwork.

## The Idea

**A sun over waves, held by open hands.** The selected website logo uses the SR&C blue, green, and gold palette. Its visible wordmark reads **Solomon Rise & Care**; “Association” has been removed from the logo. Use the provided image crops as-is; the white spaces are part of the artwork. Do not substitute the lower app tile from the reference image.

**Cultural fit.** Any new mark should use original geometry and avoid borrowing traditional patterns, carvings, canoe prows, shell money designs, or other community-owned motifs. The blue, green, and yellow palette is inspired by the Solomon Islands flag without reproducing it. **Ask SR&C's local team to review new concepts for local meaning, accuracy, and fit.**

> **Open question for SR&C:** the kickoff presentation's title slide shows a different logo (a flower with flag-colored stripes). Confirm whether it is already in official use and whether the selected website logo is the intended public identity.

## Logo Files

The website image asset is in `public/img/`. The older SVG set in `brand/logo/` remains available as a previous placeholder, not as the website logo master.

| Use | Color | One-color black | One-color white |
|---|---|---|---|
| **Website full logo** (vertical lockup, used in footer; “Association” omitted) | `../public/img/srca-logo.jpg` | — | — |
| **Website header lockup** (mark and “Solomon Rise & Care” wordmark cropped from the upper logo) | `../public/img/srca-mark.jpg` + `../public/img/srca-wordmark.jpg` | — | — |
| **Website favicon** (mark cropped from the upper logo) | `../public/img/favicon-32.png` | — | — |
| **Field app icon** (separate, unchanged) | `logo/srca-app-icon.svg` and `logo/srca-app-icon-maskable.svg` | | |

The selected website artwork is a cropped raster supplied by the user. The older editable SVG logo set in `brand/logo/` is retained as a prior placeholder and is not used by the website. The export script still generates that legacy set and the separate field-app icons; it does not overwrite the website logo or favicon.

**Which one to use:** the full website logo on a white background. The footer places it on a white tile so its white spaces remain visible against the dark footer. The field app continues to use its existing separate app icon.

**Minimum size:** keep the full website logo at least 88 px tall and the header wordmark at least 34 px tall so the name remains legible. Use the website favicon only in browser tabs.

For print or other large formats, create and review a vector master before use; the selected website artwork is raster.

**Clear space:** keep an uncluttered margin around the full logo, at least one tenth of its displayed width. Do not crowd it with text or edges.

**Do not:** stretch or rotate the logo, recolor it, place it directly on a busy photo, or add shadows and outlines.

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
3. **Show local people leading.** SR&C's crews build the stations and its local team runs the work. Photos should show who actually does it.
4. **Name and place, with permission.** Where the person agrees, caption with their first name and the place. Otherwise caption the activity.
5. **Natural light and honest scenes.** Prefer locally made photographs of real work and places: staff maintaining a water station, students learning, families choosing improvements, or local businesses at work. Let coast, reef, rainforest, and village settings appear when they are genuinely part of the story. Avoid staged poses, disaster tourism, pity framing, and generic stock imagery labeled as Solomon Islands.
6. **Weight.** Photos are shrunk on the phone to about 150 KB and served at the size shown. Any page used in the Solomon Islands stays under 1 MB.
7. **Alt text on every photo:** describe what is happening, not "image of". Photos that are decoration get empty alt text.
8. **No photos in this repository** unless SR&C has given permission and we have the consent records. The kickoff slides' photos are SR&C's and are not ours to republish.

For new photography, work with local staff on names, places, language, and captions. Do not infer a person's story or community from appearance, clothing, or location alone. Keep the landscape as context and the people doing the work as the focus.
