# Thursday Submission Checklist (due Thu 12/3, 11:59 PM; aim for 10 PM)

**Written for: whoever is clicking Submit.** The kickoff deck lists what is handed in: the website URL, the IS 402 Excel file, the IS 403 zipped code, the IS 404 handoff documents, the AI disclosure statement, and the IS 401 Thursday items. Peer evaluations are due Friday 11:59 PM, separately. I have not seen the upload boxes on the Intex site (they need your login): match each row to its box there and tell me if a format is required that is not listed here.

| # | Hand in | The file or address | How to make it | Who | Done? |
|---|---|---|---|---|---|
| 1 | **Website URL** | `https://www.solomonrise-care.org` | Already live and healthy. Check it loads from a phone on cellular (not on a Domo laptop). | Conner | live |
| 2 | **IS 402 Excel file** | An `.xlsx` with one tab per normalization step and a separate surrogate-keys tab | Heber's design sheet ("SR&C DB Design"): **File, Download, Microsoft Excel (.xlsx)**. The file is `SR&C DB Design - updated.xlsx` (a copy is in the repo at `docs/is402/SRC-DB-Design.xlsx`); Heber has read it and approved. The ERD is `docs/is402/erd.png`. | Conner uploads | ready |
| 3 | **IS 403 zipped code** | `dist/srca-intex-source-<date>-<commit>.zip` | Last thing before submitting, from an up-to-date `main`: `git checkout main && git pull && node scripts/make-submission-zip.js --verify`. It refuses on uncommitted changes or anything that looks like a secret. | Conner | last step |
| 4 | **IS 404 handoff documents** | `docs/is404/handoff.pdf` (14 pages) | Already built. If any text changes, rebuild: `node docs/is404/build-handoff-pdf.mjs --final` (it refuses while a blank remains). Keep the screenshots in `docs/is404/evidence/` for the PDF; do not commit them. | Conner | done |
| 5 | **AI disclosure statement** | `docs/ai-disclosure-statement.md` | Finish the red blanks (each person writes their own paragraph), then export to the format the site asks for. | everyone | ready |
| 6 | **IS 401 Thursday items** | FigJam Thursday section as a PNG, **including the problem/solution matrix**; total time worked | Sharon exports the FigJam section (select it, right-click, Export Selection, PNG). Total time comes from the Trello time tracking. | Sharon, Heber (Scrum Master) | done |

## Also, before you submit
- [ ] A merged pull request from a feature branch into `main` exists (IS 404 asks for the link; the handoff lists several).
- [ ] `main` has everything: `git log origin/main` shows the latest merges and no open pull requests that should have gone in.
- [ ] The zip was built **after** the final merge.
- [ ] Nothing red (`[FILL`) is left in the documents you hand in: `grep -rn "FILL" docs/ai-disclosure-statement.md README.md` and the handoff builder both tell you.
- [ ] The AWS spending alarm email was confirmed; at the end of the project, delete the temporary AWS access key and the teammates' IAM users.

## Friday
- Presentation at your assigned slot; use `docs/DEMO-RUN-SHEET.md`. Everyone must be able to explain any part.
- Peer evaluations are due Friday 11:59 PM.
