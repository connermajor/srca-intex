# Build vs. Buy: CRM, Site Management, and Email

The brief asks us to compare building, configuring an existing tool, and buying one for the CRM, site management, and email, then recommend one and justify it on **cost, maintainability, and fit**. This is that comparison.

**How to read the prices:** they are approximate and from general knowledge of these products, not a quote. Plans and free tiers change. Before anyone quotes a number to SR&C, check the vendor's current pricing page. Items marked *(verify)* are the ones most likely to be out of date.

## What SR&C Needs (From the Brief)

| Area | The need |
|---|---|
| CRM | Store partners, donors, and anyone who submits the inquiry form. Notes, extra contacts, an owner, and statuses (New, Contacted, In conversation, Partner/Donor, Closed). Filter by type, status, pillar, owner. CSV export for admins only. Auto-reply to the submitter, email the assigned staff member, spam protection, match repeat submitters by email, flag inquiries with no response after 5 business days, audit who changed or exported what |
| Site management | Staff edit public pages, results, business profiles, and stories **without a developer**. Drafts, publish by an editor or admin, version history. Consent per story and photo, withdrawal takes it off the public site. Public results **calculated from approved field entries**, never typed |
| Email | Auto-replies and staff notifications sent from SR&C's own domain, with SPF, DKIM, and DMARC so they do not land in spam |

Two facts shape every option:
- **SR&C has a very small staff.** Whatever we hand over must be maintainable by people who are not developers, with a runbook.
- **The data is tightly connected.** Inquiry records, field entries, consent, photos, public results, the audit log, and AI triage all reference each other. Splitting them across separate vendors means gluing them together with integrations.

## CRM

| | **Build** (in our app) | **Configure** (free or low tier of an existing CRM) | **Buy** (nonprofit donor-management CRM) |
|---|---|---|---|
| Examples | Our admin site, one PostgreSQL database | HubSpot free CRM, Zoho CRM, Airtable | Salesforce nonprofit offerings, Bloomerang, Neon One, Little Green Light |
| **Cost** | $0 extra beyond hosting we already pay for | $0 to about $20 per user per month *(verify)*; role-level permissions, audit logs, and export controls are usually on paid tiers | Roughly $50 to several hundred dollars per month *(verify)*; some vendors give nonprofit discounts or free licenses *(verify SR&C's eligibility)* |
| **Maintainability** | SR&C depends on our code and handoff docs. No vendor to learn, but nobody to call for support | Vendor maintains the software. Staff learn a second tool and a second login. Changes by the vendor can break our integrations | Vendor maintains it. Heaviest to learn and configure. Most capable |
| **Fit** | Exactly the statuses, fields, and rules in the brief. Same login, roles, two-step sign in, and audit log as the rest of the site. Field entries, consent, and AI triage live next to it | Good for contacts and pipelines. The inquiry form, auto-reply rules, and the 5-business-day flag need workflows we would still configure. Joining it to field data and consent means building an integration. Data lives with a US vendor | Strongest for donations, receipts, and campaigns, which the brief does **not** ask for. Overkill for an inquiry inbox |
| **Risk** | We must build and test it correctly in four days | Vendor lock-in; free tiers can shrink; per-user costs grow | Cost and complexity SR&C may not need this year |

**Recommendation: build the lite CRM inside the admin site.**

Why: the requirements are modest and well defined, and almost all of the value comes from being connected to our other data (the same user accounts and roles, the same audit log, field entries and consent, AI triage with a human approving every reply). That fit is worth more than any vendor feature SR&C does not currently use. It costs nothing extra to run, and the full schema and a CSV export mean SR&C is never locked in.

**What would change our mind:** SR&C starts taking online donations, issuing tax receipts, or sending large email campaigns, or the team grows past a handful of staff. At that point a donor-management product earns its price. We make that move easy: the admin-only CSV export, a documented schema, and a runbook step "how to export the CRM".

## Site Management (Editing Pages Without a Developer)

| | **Build** (editing screens in our admin site) | **Configure** (a CMS or website builder) | **Buy** (hosted website service with a team plan) |
|---|---|---|---|
| Examples | Draft and publish tables, version history, a simple editor | WordPress, Directus or Strapi (self-hosted), Sanity or Contentful (hosted) | Squarespace, Wix |
| **Cost** | $0 extra | Hosted CMS free tiers exist but limit users and content *(verify)*. Self-hosted CMS needs another server, about $10 to $40 per month. WordPress hosting is cheap but needs ongoing updates | About $15 to $40 per month *(verify)* |
| **Maintainability** | One codebase and one login. SR&C depends on our docs | WordPress has a large attack surface and constant plugin updates. A separate CMS means a second system, login, and deployment to keep running | Easiest for non-developers to edit. Vendor handles hosting |
| **Fit** | **Best for the hard requirement:** public results come from approved field entries, and a withdrawn photo comes off the public site automatically, because the pages read from the same database | Pages are easy to edit, but results and consent-gated photos must be fed in by custom code or an API. Two sources of truth | Same problem: live data and consent rules do not belong in a page builder. Limited control over accessibility details and the offline or low-bandwidth rules |
| **Risk** | The largest piece of build work | Extra moving parts for a tiny team | Weak fit for the data-driven requirements |

**Recommendation: build the editing screens we need inside our admin site, and keep the scope small.**

Pages that are mostly text (About, pillar descriptions, business profiles, stories) get a simple form with **draft, publish, and version history**. Anything numeric (headline results, the impact map) is **calculated from approved field entries** and cannot be typed into a page. That rule is the strongest argument for building: it is enforced by the database, not by staff discipline.

**Update, 2026-12-03:** the draft-and-publish text editor (Page Text) was built and tested, then removed by team decision, so public text is changed by whoever manages the site. **What we are honest about:** this was the riskiest build item. If time runs short, the fallback is "text pages editable with draft and publish, version history planned", and we say so in the handoff.

**What would change our mind:** SR&C wants a full marketing site with many designers editing layouts. Then a hosted builder for the public brochure pages, with our app supplying only the results data, would be the better split.

## Email

| | **Build** (run our own mail server) | **Configure** (a sending service) | **Buy** (a mailbox suite for staff) |
|---|---|---|---|
| Examples | Postfix on a server | Amazon SES, Resend, Postmark, SendGrid | Google Workspace, Microsoft 365 |
| **Cost** | Server cost plus constant attention | SES is about $0.10 per 1,000 messages *(verify)*, effectively $0 at our volume. Other services have free tiers with limits (for example, a free tier that delivers only to the account owner until a domain is verified) | About $6 to $12 per user per month *(verify)*; nonprofit programs may reduce it |
| **Maintainability** | Poor. Mail servers need constant care and get blocked easily | Good. We send through an API. The vendor handles delivery reputation | Good, but it solves a different problem: staff mailboxes, not automated messages |
| **Fit** | Poor | **Good.** Auto-replies and staff notifications are exactly what these services do. Supports the domain authentication the brief requires (SPF, DKIM, DMARC) | Not required by the brief. Useful later so replies come from real SR&C addresses |
| **Risk** | High deliverability risk | SES starts in a sandbox (sends only to verified addresses) until production access is approved, which can take about a day | Cost with no brief requirement behind it |

**Recommendation: configure Amazon SES for automated email.**

Why: it is already inside our AWS account (a server role instead of another vendor key to guard), it costs almost nothing, and it satisfies SPF, DKIM, and DMARC. We build only the templates and the "send, record, retry" logic. Replies a staff member sends by hand stay in whatever mailbox SR&C already uses.

**Fallback:** if SES production access has not arrived, send to verified addresses for the demo, or switch the sending function to Resend, which needs a verified domain to deliver to anyone (the same limit we saw on an earlier project).

**Handoff note:** during the project email can send from a subdomain of a student-owned domain. SR&C must own its accounts and domains, so the handoff includes the steps to verify SR&C's own domain in SES and change `EMAIL_FROM`.

## Summary

| Area | Decision | Monthly cost to SR&C | Main reason |
|---|---|---|---|
| CRM | **Build** | $0 beyond hosting | Fit: connected to roles, audit log, consent, field data, and AI triage; requirements are small |
| Site management | **Build (small scope)** | $0 beyond hosting | Results must come from approved data, and consent must control what shows publicly |
| Email | **Configure Amazon SES** | About $0 to $1 | Cheap, inside AWS, supports SPF, DKIM, and DMARC |

**Honest costs of building:** SR&C depends on code we wrote, so the handoff has to be good (admin guide, README, runbook, and a staff member who has done the three required tasks without a developer). A vendor tool would shift some of that burden. We chose to carry it because the integration cost of the alternatives is higher for a team this small.
