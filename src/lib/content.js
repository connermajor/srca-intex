// =====================================================================================================
// src/lib/content.js: the words on the public pages that describe SRCA's three pillars.
//
// Everything here comes from what SRCA told the student teams (the kickoff briefing and the project brief). Numbers are NOT here:
// they come from src/lib/results.js so they always carry an "as of" date. When the admin site can edit pages, these move into the
// database; the page templates will not change.
//
// Text format (see renderBody in format.js): "## " makes a heading, "- " a bullet, a blank line starts a new paragraph.
// =====================================================================================================
const PILLARS = [
  {
    slug: 'education',
    title: 'Education',
    icon: 'book',
    summary: 'Helping families afford school fees so children can stay in school.',
    lead: 'In the Solomon Islands families pay school fees. Without help, many children cannot attend.',
    statKeys: ['children_in_school'],
    body: `## What We Do
- Pay school fees from nursery through Form 7, the local equivalent of kindergarten through twelfth grade.
- Serve as an authorized provider of Church P-13 education funds.
- Provide uniforms, books and supplies for families with no income.
- Mentor students, encouraging both academic and spiritual growth.

## With Partners
We partner with BYU Pathway to equip and mentor students.`,
  },
  {
    slug: 'clean-water-and-shelter',
    title: 'Clean Water and Shelter',
    icon: 'droplet',
    summary: 'Safe water, sanitation, repaired homes, and food support for families in need.',
    lead: 'Clean water, a safe home and enough to eat are the base everything else is built on.',
    statKeys: ['wash_stations', 'food_support'],
    body: `## Clean Water
We build water and sanitation stations (called WASH stations) at members' homes. Each has a water tank, toilet, shower and sink.

## Safe Homes
- Fixing and rebuilding homes for widows, the elderly and single parents.
- Reinforcing homes against cyclones and other disasters.

## Food Support
We give food to widows and single mothers who have no way to earn a living and no family to help.

## Jobs Along the Way
Local SRCA crews do the building, so this work also creates jobs.`,
  },
  {
    slug: 'jobs',
    title: 'Job Creation',
    icon: 'users',
    summary: 'Steady jobs for local people, and SRCA-owned businesses that help fund the work.',
    lead: 'About 9,000 young Solomon Islanders enter the job market each year, but only about 2,100 formal jobs are created (World Bank, June 2026). SRCA creates jobs directly.',
    statKeys: ['local_team', 'microloans'],
    body: `## Jobs We Create
SRCA hires community members. Local crews build our water and sanitation stations and repair homes, so every project also creates work.

## Why a Job Comes First
A steady job builds skills, work habits and a reliable income. It helps a family plan ahead, and it prepares people to run a business of their own later.

## Support for Small Businesses
SRCA has made more than 600 microloans to members who completed the Church's Starting and Growing a Business class. Most borrowers had never held a job, which is why SRCA now starts with a job.

## Businesses That Fund the Work
We are starting two six-month pilots of businesses that SRCA owns. They hire local people, and their income helps SRCA sustain its programs over time:
- A café and shave ice shop, led by the SRCA women's team.
- Farming and gardens, raising chickens, pigs and crops to sell in local markets.`,
  },
];

const bySlug = (slug) => PILLARS.find((p) => p.slug === slug) || null;

// ---- the Contact page ---------------------------------------------------------------------------------------------------
// WHO to contact. The brief wants named contact people on the Contact page. We do not have SR&C's names yet (docs/content-needed.md),
// and we will not invent people, so each entry has a role and a clearly marked "name coming soon" until `name` is filled in. When SR&C
// gives us the names, set `name` (and optionally `title`) here and the page updates by itself; nothing else needs to change.
const CONTACT_PEOPLE = [
  { area: 'Donors, Funders and Partners', blurb: 'Giving, grants, and working with SR&C.', name: null, title: null },
  { area: 'University Projects', blurb: 'Student teams and faculty who want to work on a real SR&C problem.', name: null, title: null },
  { area: 'Field Programs', blurb: 'Questions about the work in the Solomon Islands.', name: null, title: null },
];
// SR&C's Messenger page is the main way people in the Solomon Islands reach them (the faculty briefing). Set the link (for example
// https://m.me/<page-name>) once SR&C confirms it; until then the page says Messenger is coming and does not show a broken link.
const MESSENGER_URL = null;

module.exports = { PILLARS, bySlug, CONTACT_PEOPLE, MESSENGER_URL };
