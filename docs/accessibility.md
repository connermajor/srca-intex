# Accessibility: WCAG 2.2 AA

The brief asks for WCAG 2.2 level AA (alt text, contrast, keyboard navigation, form labels). This page says how we checked, what each check covers, and what we have not done.

## 1. Automated checks (every pull request)

`npm run test:a11y` opens every public page and the signed-in admin pages in a real browser, at a desktop width (1280 px) and a phone width (360 px), and runs axe-core with the rules for WCAG 2.0, 2.1 and 2.2 levels A and AA plus best practices. A failure fails the pull request in CI.

- It covers alt text, form labels, color contrast, heading order, landmarks, link and button names, language, ARIA misuse, and the WCAG 2.2 target-size rule.
- It proves it can fail: a self-check feeds it a page with a missing alt text and a low-contrast link and requires both to be flagged.
- It has already caught real bugs (for example an audit-log table that could not be scrolled with a keyboard on a phone-sized screen).
- Last run: 2026-12-03, every page passed.

Automated tools find only part of the problems, so we also did a manual pass.

## 2. Manual pass

Run by Conner on 2026-12-03, on the public pages, the Get Involved form, sign-in with two-step verification, the admin review and CRM screens, and the field app. What it covers:

| Check | WCAG |
|---|---|
| Every page and form can be used with the keyboard alone, and there is no keyboard trap | 2.1.1, 2.1.2 |
| The Tab order follows the visual order, and the "Skip to content" link works | 2.4.3, 2.4.1 |
| Focus is always visible, and is not hidden behind the sticky header | 2.4.7, 2.4.11 (new in 2.2) |
| Pages have clear titles, headings and link text | 2.4.2, 2.4.6, 2.4.4 |
| Text can be enlarged to 200%, and pages reflow at 320 px wide without sideways scrolling | 1.4.4, 1.4.10 |
| Buttons and links are big enough to tap (at least 24 px) | 2.5.8 (new in 2.2) |
| Form fields have labels and instructions, and errors say what is wrong and how to fix it | 3.3.1, 3.3.2, 3.3.3 |
| Help and navigation are in the same place on every page | 3.2.3, 3.2.6 (new in 2.2) |
| Nothing has to be re-typed that was already entered | 3.3.7 (new in 2.2) |
| Sign-in does not rely on remembering or transcribing: the code field allows autofill (`autocomplete="one-time-code"`) | 3.3.8 (new in 2.2) |
| A screen reader announces controls with a name and role | 4.1.2 |
| Moving parts respect "reduce motion" (the Send Now spinner stops) | 2.3.3 |

## 3. Known limits (said plainly)

- The manual pass was done by one person on one set of devices. We have not had people who use assistive technology every day test the site; a team of three students cannot stand in for that.
- The site is in English only. A Pijin version is a documented next step that needs a fluent reviewer.
- The photos and maps are decorative or described in text, but an image the client sends later needs alt text written by someone who knows what it shows. The admin guide asks staff for this.
- Level AAA is not claimed.

## 4. How to keep it true

Run `npm run test:a11y` before every release, and repeat the keyboard and 200% zoom checks on any page whose layout changes.
