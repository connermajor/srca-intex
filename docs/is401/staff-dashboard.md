# Staff Dashboard and Metrics: The Metric We Chose and Why

Staff land on two pages, both behind the two-step sign-in (password, then authenticator code):

- **Dashboard** (`/admin`), the first page after signing in: an **overview of the whole admin area**. It has one card per section, in the same order as the menu: Metrics, CRM, Projects, Field Review, Organizations, and (admins only) Users and Audit Log. Each card shows the count that says whether that section needs a visit today, with a button to go there. Below the cards: the follow-ups due this week, your last sign-in, and the exchange rate. The **Metrics card comes first** and repeats the headline number, so the most important figure is the first thing anyone sees after signing in.
- **Metrics** (`/admin/metrics`, in the menu): the headline metric, **Field Entries Waiting for Review**, in full, with small panels that support it.

Code: `src/lib/metrics.js` (queries), `src/routes/admin.js` (`GET /admin` and `GET /admin/metrics`), `views/admin/dashboard.ejs` and `views/admin/metrics.ejs` (pages). Tests: `tests/dashboard.test.js`.

## The Metric

**Field entries waiting for review**: how many entries from the field app are still pending.

| What a meaningful metric needs | How this one does it |
|---|---|
| Tied to the client's goal | SRCA's brief says public results are calculated **only from approved field entries**. Every entry starts as pending, so the review queue is the only step between work done in a village and the number a donor sees. While an entry waits, the public results are behind. |
| Actionable | On the Metrics page, the button **Review the Oldest First** opens the pending queue, oldest first. After each decision, the queue opens the next entry. |
| A target | **Goal: every entry is decided within 3 days of reaching the server.** The card shows "On goal", or how many entries are past the goal. |
| A comparison | **The number waiting at this time last week**, for example "Up 1 from 1 at this time last week". |
| Dated | The card says "As of <date and time> UTC. Calculated live from field entries." Every figure on the page uses the same moment. |
| Not a vanity total | It does not count everything ever recorded. It counts work still to do, so the goal is to make it smaller. |

The card also shows how long the oldest entry has waited and how many entries were decided in the last 7 days (the team's pace).

**Why 3 days:** the office is small, and phones sync in bursts after a trip. Three days lets a reviewer clear a burst without the public results falling a week behind. The goal is one constant (`REVIEW_GOAL_DAYS`), so SRCA can change it in one place.

**How "last week" is calculated without a schema change:** an entry was waiting at a moment T if it had arrived by T and had not been decided by T. We use the time it arrived and the time it was reviewed. **One limit:** if an entry was approved and later sent back to pending, it loses its first decision time, so it counts as waiting the whole time. That can only make last week's figure look higher. It never hides a backlog today.

**Why not "inquiries with no reply after 5 business days"?** We considered it. It is on the page, in the panel below. It is not the headline because the review queue is the bottleneck the brief names directly ("only approved entries feed public results"). Overdue inquiries already have their own flag and filter in the CRM.

## The Panels (Metrics Page)

Each panel links to the screen where that work happens.

| Panel | What it shows | Links to | Who sees it |
|---|---|---|---|
| Where the Waiting Entries Are | Waiting entries by pillar (all three, even at zero) and by place (the busiest five) | Field Review | Everyone signed in |
| Field App Sync | Entries received each day for the last 7 days (UTC), compared with the 7 days before; photos received; typical (median) and longest time an entry sat on a phone before it reached the server; when the last entry arrived. Counts and times only: no names, notes or photos. | Every entry received | Everyone signed in |
| People Waiting on Us | Inquiries past the 5-business-day goal, inquiries waiting for a reply, and follow-ups due now | CRM, filtered to overdue or due | Everyone signed in |
| Account Security | Staff with two-step sign-in on, sign-ins and failed sign-ins in the last 7 days | Users | **Admins only** |
| Recent Activity | The newest 8 audit-log lines: who signed in, failed sign-ins, approvals, exports | Audit Log | **Admins only.** For other roles the query does not even run. |

The follow-up list (with **Mark Done**), your last sign-in and the exchange rate (IS 403's external API call) stay on the Dashboard, because they are a to-do list and personal information rather than measures.

## Roles

- **Viewer:** sees the Dashboard cards and the Metrics page read-only, with no Add or Mark Done buttons and no Users or Audit Log cards. The button reads **See the Waiting Entries**, and a note says an editor or admin approves entries. No audit activity.
- **Editor:** can act on everything shown (review, mark follow-ups done). No audit activity.
- **Admin:** everything, plus Recent Activity and the account-security numbers.
- Both pages need a full sign-in. When two-step sign-in is required, a correct password alone does not reach the dashboard (tested).

## Accessibility

The bars are inline SVG marked `aria-hidden`, and each bar's number is printed as text beside it. Status is always written in words ("2 past goal", "Up 1 from ..."), never shown by color or an arrow alone. Both pages are part of `npm run test:a11y` (axe-core, WCAG 2.2 AA, at 1280px and 360px). There is no chart library, and no inline styles, so the strict Content-Security-Policy stays unchanged.

## Left Out, and Why

- **Entries per device or per field worker:** the table has a `field_entry_device_id` column, but the field app does not fill it in today. Counting by worker would put staff names on a page every viewer sees. We show totals only. When the field app starts sending a random device id, a per-device panel is one more `GROUP BY`.
- **A stored daily history** (for a longer trend line): this would need a new table. The week-ago figure is rebuilt from the timestamps we already keep, so no schema change was needed.
- **Time zone:** all dates are UTC, like the rest of the admin site. SRCA staff in Honiara are UTC+11, so "today" there starts 11 hours earlier.
