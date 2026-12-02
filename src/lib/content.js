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

// ---------------------------------------------------------------------------------------------------
// The family behind SRCA, shown on the About page ("Meet the Family").
//
// Source: "SRCA Founders Bio.docx" and "Company Profile.pdf", both sent by SRCA to the student teams
// (Dec 2026). Every sentence below restates something in those two files. Nothing is added: a donor
// reading this page must be able to trust it, so if a fact is not in SRCA's own words, it is not here.
//
// Photos: cropped from SRCA's photo "Corey & Janis - 1" (the two of them at a donated water tank).
// Each crop shows only that person; the children in the original are left out because we have no
// consent record for them (brand/BRAND.md, "Photo Guidance"). The crops are small (176 x 220) because
// they come from one group photo; ask SRCA for proper headshots and replace the files in public/img/people/.
//
// `placeholder: true` marks a person we have no approved bio or photo for yet. The page shows a plain
// "profile coming soon" card instead of guessing. Fill in bio/photo and remove the flag when SRCA sends it.
// ---------------------------------------------------------------------------------------------------
const FOUNDERS_INTRO = 'Corey and Janis Lindley founded SRCA, with the support of local Solomon Islander citizens, after living in the Solomon Islands '
  + 'on an 18-month mission for The Church of Jesus Christ of Latter-day Saints. They continue to fund its work.';

const FOUNDERS = [
  {
    name: 'Corey Lindley',
    role: 'Co-founder',
    photo: { src: '/img/people/corey-lindley.jpg', width: 176, height: 220,
      alt: 'Corey Lindley, smiling, in a white shirt and tie, outdoors among green trees in the Solomon Islands' },
    bio: [
      'Corey and his wife, Janis, have spent decades helping families around the world build lives of dignity and self-reliance. '
        + 'They started Solomon Rise & Care to solve the complex set of humanitarian problems they saw while living in the Solomon Islands.',
      'Corey built his career scaling billion-dollar businesses in the wellness industry. He was chief financial officer of Nu Skin Enterprises, '
        + 'and served as both chief financial officer and chief executive officer of doTERRA International.',
    ],
  },
  {
    name: 'Janis Lindley',
    role: 'Co-founder',
    photo: { src: '/img/people/janis-lindley.jpg', width: 176, height: 220,
      alt: 'Janis Lindley, smiling, with long blond hair and a dark patterned dress, standing outside in the Solomon Islands' },
    bio: [
      'Janis founded and supports several charities, including Bridle Up Hope Mapleton, an equine therapy non-profit that blends time with horses '
        + 'with the principles of The 7 Habits to create life-changing experiences for girls and women.',
      'She and Corey love the people of the Solomon Islands and know that God loves them too. They feel a deep sense of stewardship over the '
        + 'resources God has blessed them with, and are committed to using a portion of them to help lift communities there.',
    ],
  },
  {
    // PLACEHOLDER: SRCA's materials do not mention Devin Lindley (no role, bio or photo). Do not fill this in from memory or the web.
    name: 'Devin Lindley',
    role: null,
    placeholder: true,
    photo: null,
    bio: [],
  },
];

// Shared by the whole family, so it closes the section instead of repeating on each card.
const FOUNDERS_FAMILY_NOTE = 'Corey and Janis have 8 children and 31 grandchildren, and they enjoy running, horse riding, golf and time with their family.';

module.exports = { PILLARS, bySlug, CONTACT_PEOPLE, MESSENGER_URL, FOUNDERS, FOUNDERS_INTRO, FOUNDERS_FAMILY_NOTE };
