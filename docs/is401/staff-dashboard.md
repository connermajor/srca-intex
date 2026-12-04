# Staff Dashboard and Insights: The Metric We Chose and Why

Staff land on two pages, both behind the two-step sign-in (password, then authenticator code):

- **Dashboard** (`/admin`), the first page after signing in. It opens with **Needs You Today**: one row per thing someone is waiting on, each with its count, a word on why it matters, and a link to where the work happens. **The first row is the headline metric** (field entries waiting for review, marked "Past goal" when any has waited more than 3 days), so the most important figure is the first thing anyone sees after signing in. The other rows: inquiries past 5 business days, new inquiries, follow-ups due now, and (admins only) staff without two-step sign-in and failed sign-ins. It reads as a checklist: an item at zero gets a check and folds into a **Done** dropdown, so what is left stays on top and an all-clear day is visible. An open item has no empty checkbox in front of it (staff read an empty box as something to click); its button is the action. Below it: the follow-ups due this week beside your last sign-in and the exchange rate. The totals live only on Insights and the sidebar links to every section, so the dashboard repeats neither (December 2026: the Snapshot row and the shortcut cards were removed).
- **Insights** (`/admin/insights`, in the menu; it was called Metrics, and `/admin/metrics` redirects here): the headline metric, **Field Entries Waiting for Review**, in full, then what the work adds up to (**Impact**), who is behind it (**Supporters**), the **Trends**, and the operational panels (**Field Work**).

Code: `src/lib/metrics.js` (queries), `src/routes/admin.js` (`GET /admin` and `GET /admin/insights`), `views/admin/dashboard.ejs` and `views/admin/insights.ejs` (pages). Tests: `tests/dashboard.test.js`.

## The Metric

**Field entries waiting for review**: how many entries from the field app are still pending.

| What a meaningful metric needs | How this one does it |
|---|---|
| Tied to the client's goal | SR&C's brief says public results are calculated **only from approved field entries**. Every entry starts as pending, so the review queue is the only step between work done in a village and the number a donor sees. While an entry waits, the public results are behind. |
| Actionable | On the Insights page, the button **Review the Oldest First** opens the pending queue, oldest first. After each decision, the queue opens the next entry. |
| A target | **Goal: every entry is decided within 3 days of reaching the server.** The card shows "On goal", or how many entries are past the goal. |
| A comparison | **The number waiting at this time last week**, for example "Up 1 from 1 at this time last week". |
| Dated | The card says "As of <date and time> UTC. Calculated live from field entries." Every figure on the page uses the same moment. |
| Not a vanity total | It does not count everything ever recorded. It counts work still to do, so the goal is to make it smaller. |

The card also shows how long the oldest entry has waited and how many entries were decided in the last 7 days (the team's pace).

**Why 3 days:** the office is small, and phones sync in bursts after a trip. Three days lets a reviewer clear a burst without the public results falling a week behind. The goal is one constant (`REVIEW_GOAL_DAYS`), so SR&C can change it in one place.

**How "last week" is calculated without a schema change:** an entry was waiting at a moment T if it had arrived by T and had not been decided by T. We use the time it arrived and the time it was reviewed. **One limit:** if an entry was approved and later sent back to pending, it loses its first decision time, so it counts as waiting the whole time. That can only make last week's figure look higher. It never hides a backlog today.

**Why not "inquiries with no reply after 5 business days"?** We considered it. It is on the page, in the panel below. It is not the headline because the review queue is the bottleneck the brief names directly ("only approved entries feed public results"). Overdue inquiries already have their own flag and filter in the CRM.

## The Rest of the Insights Page

Each panel links to the screen where that work happens.

| Section | What it shows | Links to | Who sees it |
|---|---|---|---|
| Impact | **Approved entries only** (the public results' rule): people served, approved entries, provinces reached and active projects; by pillar (people served, entries, places, students registered) and by province (the busiest six); projects by pillar and status | Projects, the public map | Everyone signed in |
| Supporters | For the chosen period: inquiries received and answered, the median days to a reply, the total given (gifts and organizations); every contact by relationship stage and type; what inquiries asked about (pillars, help offered); gifts by the pillar of the designated project | CRM (each stage opens the CRM filtered to it), Organizations | Everyone signed in |
| Trends | The headline metric, received and decided, days to a decision, people served and inquiries, week by week, over 8 weeks, 12 weeks or 6 months | Field Review | Everyone signed in |
| Where the Waiting Entries Are | Waiting entries by pillar (all three, even at zero) and by place (the busiest five) | Field Review | Everyone signed in |
| Field App Sync | Entries received each day for the last 7 days (UTC), compared with the 7 days before; photos received; typical (median) and longest time an entry sat on a phone before it reached the server; when the last entry arrived. Counts and times only: no names, notes or photos. | Every entry received | Everyone signed in |
| People Waiting on Us | Inquiries past the 5-business-day goal, inquiries waiting for a reply, and follow-ups due now | CRM, filtered to overdue or due | Everyone signed in |

Everything on the Insights page is a count, a sum or a time: no names, emails, notes or photos. **Account Security** (staff with two-step sign-in on, sign-ins and failed sign-ins in the last 7 days) is admin-only, so it sits at the top of the **Audit Log** page, which only admins can open.

The follow-up list (with **Mark Done**), your last sign-in and the exchange rate (IS 403's external API call) stay on the Dashboard, because they are a to-do list and personal information rather than measures.

## Roles

- **Viewer:** sees the Dashboard and the Insights page read-only, with no Add or Mark Done buttons and no admin-only rows or cards. The button reads **See the Waiting Entries**, and a note says an editor or admin approves entries. No audit activity.
- **Editor:** can act on everything shown (review, mark follow-ups done). No audit activity.
- **Admin:** everything, plus the Audit Log page with the account-security numbers.
- Both pages need a full sign-in. When two-step sign-in is required, a correct password alone does not reach the dashboard (tested).

## Accessibility

The bars are inline SVG marked `aria-hidden`, and each bar's number is printed as text beside it. Status is always written in words ("2 past goal", "Up 1 from ..."), never shown by color or an arrow alone. Both pages are part of `npm run test:a11y` (axe-core, WCAG 2.2 AA, at 1280px and 360px). There is no chart library, and no inline styles, so the strict Content-Security-Policy stays unchanged.

## Left Out, and Why

- **Entries per device or per field worker:** the table has a `field_entry_device_id` column, but the field app does not fill it in today. Counting by worker would put staff names on a page every viewer sees. We show totals only. When the field app starts sending a random device id, a per-device panel is one more `GROUP BY`.
- **A stored daily history** (for a longer trend line): this would need a new table. The week-ago figure is rebuilt from the timestamps we already keep, so no schema change was needed.
- **Time zone:** all dates are UTC, like the rest of the admin site. SR&C staff in Honiara are UTC+11, so "today" there starts 11 hours earlier.
