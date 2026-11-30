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
    summary: 'A first job, then a business: building skills and income step by step.',
    lead: 'About 9,000 young Solomon Islanders enter the job market each year, but only about 2,100 formal jobs are created (World Bank, June 2026). We start with a job.',
    statKeys: ['local_team', 'microloans'],
    body: `## What We Learned
We have made more than 600 microloans to members who had taken the Church's Starting and Growing a Business class. Most of the businesses did not succeed. Most borrowers had never held a job, and business money often went to family needs.

## Our Model: A Job First, Then a Business
SRCA starts small businesses and hires community members. People learn to hold a job, with the skills and steady income that come with it, before they run a business of their own.

## What Is Next
We plan two six-month pilots of businesses that SRCA owns:
- A café and shave ice shop, led by the SRCA women's team.
- Farming and gardens, raising chickens, pigs and crops to sell in local markets.`,
  },
];

const bySlug = (slug) => PILLARS.find((p) => p.slug === slug) || null;

module.exports = { PILLARS, bySlug };
