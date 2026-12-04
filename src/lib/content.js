// =====================================================================================================
// src/lib/content.js: the words on the public pages that describe SR&C's three pillars.
//
// Everything here comes from what SR&C told the student teams (the kickoff briefing and the project brief). Numbers are NOT here:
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
    title: 'Clean Water & Shelter',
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
Local SR&C crews do the building, so this work also creates jobs.`,
  },
  {
    slug: 'jobs',
    title: 'Small-Business Job Creation',
    icon: 'users',
    summary: 'Steady jobs for local people, and SR&C-owned businesses that help fund the work.',
    lead: 'About 9,000 young Solomon Islanders enter the job market each year, but only about 2,100 formal jobs are created (World Bank, June 2026). SR&C creates jobs directly.',
    statKeys: ['local_team', 'microloans'],
    body: `## Jobs We Create
SR&C hires community members. Local crews build our water and sanitation stations and repair homes, so every project also creates work.

## Why a Job Comes First
A steady job builds skills, work habits and a reliable income. It helps a family plan ahead, and it prepares people to run a business of their own later.

## Support for Small Businesses
SR&C has made more than 600 microloans to members who completed the Church's Starting and Growing a Business class. Most borrowers had never held a job, which is why SR&C now starts with a job.

## Businesses That Fund the Work
We are starting two six-month pilots of businesses that SR&C owns. They hire local people, and their income helps SR&C sustain its programs over time:
- A café and shave ice shop, led by the SR&C women's team.
- Farming and gardens, raising chickens, pigs and crops to sell in local markets.`,
  },
];

const bySlug = (slug) => PILLARS.find((p) => p.slug === slug) || null;

// ---- the Get Involved page (was Contact): who to contact ------------------------------------------------------------
// NOT SHOWN since 2026-12-02: the team removed the "Who to Contact" panel so the form runs full width. Kept here so it can come back.
// WHO to contact. The brief wants named contact people on the Contact page. We do not have SR&C's names yet (docs/content-needed.md),
// and we will not invent people, so each entry has a role and a clearly marked "name coming soon" until `name` is filled in. When SR&C
// gives us the names, set `name` (and optionally `title`) here and the page updates by itself; nothing else needs to change.
// Until SR&C names its own staff, Conner Major (a member of the student team that built this site) answers for all three areas, and the page
// says so plainly. When SR&C gives us names, change `name`, `title` and `email` below; nothing else needs to change.
const CONTACT_PEOPLE = [
  { area: 'Donors, Funders and Partners', blurb: 'Giving, grants, and working with SR&C.', name: 'Conner Major', title: 'Student project team', email: 'conmajor@gmail.com' },
  { area: 'University Projects', blurb: 'Student teams and faculty who want to work on a real SR&C problem.', name: 'Conner Major', title: 'Student project team', email: 'conmajor@gmail.com' },
  { area: 'Field Programs', blurb: 'Questions about the work in the Solomon Islands.', name: 'Conner Major', title: 'Student project team', email: 'conmajor@gmail.com' },
];
// SR&C's Messenger page is the main way people in the Solomon Islands reach them (the faculty briefing). Set the link (for example
// https://m.me/<page-name>) once SR&C confirms it; until then the page says Messenger is coming and does not show a broken link.
const MESSENGER_URL = null;

// ---------------------------------------------------------------------------------------------------
// The family behind SR&C, shown at the top of the About page ("Meet the Family").
//
// Words: SR&C's own "SR&C Founders Bio.docx" (sent to the student teams, Dec 2026), kept close to its wording on purpose so the
// family reads as they describe themselves. Only small edits: "SR&C" for the full name the page already gives, "The Church" capitalized.
// We add nothing that is not in that document. Only Corey and Janis are founders (Devin Lindley manages SR&C but did not found it).
//
// Photos (public/img/people/, 4:5 portraits, about 2x the size shown): links the team chose (Dec 2, 2026), cropped and re-saved
// without metadata. Corey: a press headshot (via Google Images); Janis: hope4orem.org.
// TODO before launch: confirm with SR&C / the Lindleys that these photos may be used on the site, or swap in ones they send.
// ---------------------------------------------------------------------------------------------------
const FOUNDERS_INTRO = 'Corey and Janis Lindley have spent decades helping families around the world build lives of dignity and self-reliance. '
  + 'Together, and with support of local Solomon Islander citizens, they founded and continue to fund SR&C to solve the complex set of '
  + 'humanitarian issues they observed while living in the Solomon Islands on an 18-month mission for The Church of Jesus Christ of Latter-day Saints.';

const FOUNDERS = [
  {
    name: 'Corey Lindley',
    role: 'Co-founder',
    photo: { src: '/img/people/corey-lindley.jpg', width: 320, height: 400,
      alt: 'Corey Lindley, smiling, in a navy suit and pink tie, standing outside a building' },
    bio: [
      'Corey built his career scaling multiple billion-dollar businesses in the wellness industry, including Nu Skin Enterprises (NYSE: NUS), '
        + 'where he was CFO, and doTERRA International, where he served as both CFO and CEO.',
    ],
  },
  {
    name: 'Janis Lindley',
    role: 'Co-founder',
    photo: { src: '/img/people/janis-lindley.jpg', width: 400, height: 500,
      alt: 'Janis Lindley, smiling, speaking at a podium in a dark green jacket' },
    bio: [
      'Janis previously founded and supports several charities, including Bridle Up Hope Mapleton, an equine therapy non-profit that blends '
        + 'the healing power of connecting with horses with the proven principles of The 7 Habits to create life-changing experiences for girls and women.',
    ],
  },
];

// The last two paragraphs of the founders bio. They are about the whole family, so they close the section instead of sitting on one card.
const FOUNDERS_FAMILY_NOTE = [
  'They love the people in the Solomon Islands and know that God loves them too. They feel a deep sense of stewardship over the resources '
    + 'that God has blessed them with and are committed to using a portion of those resources to help uplift communities in the Solomon Islands.',
  'Corey and Janis have 8 children and 31 grandchildren, and they enjoy running, horse riding, golf, and spending time with their family.',
];

// ---------------------------------------------------------------------------------------------------
// Our Work page, "Photos from the Field": SR&C's own photos from the materials it sent the student teams (Dec 2026).
// Each `from` is the original file name. Captions say only what the file name and the picture show, nothing more.
//
// Chosen to show the work and the people doing it. Photos centred on children are left out: the brand guide needs a
// recorded consent from a parent or guardian for any child shown (brand/BRAND.md, "Photo Guidance"), and we have none yet.
// The .HEIC photos (including "Office Team" and "New Bathroom") could not be converted here; convert them to JPEG to add them.
//
// Files: public/img/work/<slug>-480.jpg and -800.jpg, 4:3 crops re-saved without camera or location data.
// ---------------------------------------------------------------------------------------------------
const FIELD_PHOTOS = [
  { slug: 'field-officers', from: 'Field Officers.JPG', caption: 'SR&C field officers',
    alt: 'Two SR&C field officers in blue SR&C polo shirts, smiling on a veranda' },
  { slug: 'water-tank-crew', from: 'Water Tank - 1.JPG', caption: 'A work crew at a new water tank',
    alt: 'Eight men in orange and yellow work shirts stand with Corey Lindley in front of a large water tank' },
  { slug: 'wash-station', from: 'WASH Station.JPG', caption: 'A WASH station: water tank and sink',
    alt: 'A man in an orange shirt, Corey Lindley and Janis Lindley stand beside a large blue water tank and a concrete sink' },
  { slug: 'water-tank-sink', from: 'Water Tank - 3.JPG', caption: 'A finished water tank and sink',
    alt: 'Two women stand in front of a large water tank, with a new concrete sink beside it' },
  { slug: 'home-construction', from: 'Home Construction.JPG', caption: 'Building a home',
    alt: 'The timber frame of a home on raised posts, with a worker in a yellow shirt beside it' },
  { slug: 'home-repair-before', from: 'Home Repair - Before.JPG', caption: 'Home repair: before',
    alt: 'A small home with rusted, bent iron walls and a sagging roof' },
  { slug: 'home-repair-after', from: 'Home Repair - After.JPG', caption: 'Home repair: after',
    alt: 'A home raised on posts with blue walls and a red veranda, with a water tank beside it' },
  { slug: 'small-business-class', from: 'Small business classes.JPG', caption: 'A small business class',
    alt: 'About a dozen women sit around a table with papers and phones during a class' },
];

// ---- the Get Involved page: the ways to help ----------------------------------------------------------------------------
// One card each. `path` is one of step 1's buttons on the inquiry form (GET_INVOLVED_PATHS in inquiry.js): the card's button opens that
// path's form. A card with a `cta` but no `path` opens step 1 (a partner first says which kind of organization they are). Only facts SR&C gave us are used (the pillars above, the kickoff briefing). No prices, dates, trips or numbers are promised here;
// what is still missing is listed in docs/content-needed.md. `links` are extra plain links shown under the text.
// `photo` is the slug of one of SR&C's own photos in public/img/work/ (GET_INVOLVED_PHOTOS below, or FIELD_PHOTOS above).
const WAYS_TO_HELP = [
  { path: 'donor', icon: 'heart', title: 'Give',
    text: 'Gifts pay school fees, build water and sanitation stations, repair homes for widows and the elderly, and create local jobs. There is no online donation page. Tell us how you would like to give, and a person on our team will talk it through with you.',
    photo: 'tank-and-washroom', cta: 'Tell Us You Would Like to Give', links: [['/#results-h', 'See our latest results']] },
  { path: null, icon: 'building', title: 'Partner as an Organization',
    text: 'Foundations, businesses, universities and faith groups can fund a project, share expertise, give in-kind support, or set up student projects. We already partner with BYU Pathway to equip and mentor students.',
    photo: 'water-tank-crew', cta: 'Start a Partnership Conversation' },
  { path: 'volunteer', icon: 'users', title: 'Volunteer or Bring a Group',
    text: 'Mentor students, offer your professional skills, or bring a student or university team to work on a real SR&C problem. Tell us about yourself or your group and when you could help, and we will talk about what fits.',
    photo: 'small-business-class', cta: 'Offer Your Time' },
  { path: null, icon: 'sparkles', title: 'Spread the Word',
    text: 'Share our work with your friends, congregation, class or company. Every figure on our site shows the date it is current as of, so what you share stays honest. Tick "Send me updates" on the form for occasional news.',
    photo: 'coastal-village', links: [['/our-work#pillars-h', 'See our pillars'], ['/#results-h', 'See our results']] },
  { path: 'question', icon: 'chat', title: 'Ask a Question',
    text: 'Not sure where you fit, or want to know more about the work in the Solomon Islands? Ask us anything. A person reads every message and writes back.',
    photo: 'field-officers', cta: 'Ask a Question' },
];

// ---------------------------------------------------------------------------------------------------
// Get Involved page photos: more of SR&C's own photos from the materials it sent the student teams (Dec 2026), chosen so a
// first-time supporter can SEE the work and the people behind it. Same rules as FIELD_PHOTOS: work, places and adults only;
// nothing centred on children (no guardian consent recorded, brand/BRAND.md "Photo Guidance"); captions say only what the
// picture shows. The .HEIC originals were decoded with Windows' own image decoder, then cropped to 4:3 (the office team 16:9)
// and re-saved as JPEG without camera, date or GPS data. Files: public/img/work/<slug>-480.jpg and -800.jpg.
// TODO before launch: SR&C confirms these photos may be used (the same open question as FIELD_PHOTOS).
// ---------------------------------------------------------------------------------------------------
const GET_INVOLVED_PHOTOS = [
  { slug: 'crew-finished-station', from: 'IMG_8953.HEIC', caption: 'A local crew at a water tank and washroom they built',
    alt: 'About a dozen men in work shirts gather in front of a new blue washroom and a water tank on a block stand' },
  { slug: 'tank-and-washroom', from: 'IMG_8950.HEIC', caption: 'A water tank and washroom',
    alt: 'A tan water tank on a concrete block stand beside a teal washroom, with banana plants behind' },
  { slug: 'coastal-village', from: 'att.UiJVnUxLEF... (JPG)', caption: 'A coastal village in the Solomon Islands',
    alt: 'Houses and a long wooden jetty along the shore, seen from the water, with forest behind' },
  { slug: 'crew-pouring-concrete', from: 'IMG_8962.HEIC', caption: 'Pouring a concrete floor',
    alt: 'Men mix and smooth fresh concrete on a rocky slope' },
  { slug: 'crew-laying-blocks', from: 'IMG_8968.HEIC', caption: 'Laying blocks for a tank stand',
    alt: 'Men lay concrete blocks on a rocky slope' },
  { slug: 'crew-carrying-tank', from: 'C4C7A92C-... (JPG)', caption: 'Carrying a water tank up a steep slope',
    alt: 'A crew in work shirts pushes a large water tank up a steep, green slope' },
  { slug: 'office-team', from: 'Office Team.HEIC', caption: 'The SR&C team in its office',
    alt: 'Fourteen members of the SR&C team, seated and standing together in their office' },
];
// One lookup over both lists, so a card can name any of SR&C's photos by slug.
const photoBySlug = (slug) => [...GET_INVOLVED_PHOTOS, ...FIELD_PHOTOS].find((ph) => ph.slug === slug) || null;

// ---- Our Businesses and About: what SR&C itself told us (the client briefing, "Solomon Rise & Care", Nov 2026, and the kickoff deck) ----------------------
// Nothing here is a number we made up. Anything SR&C has NOT told us is written as "to be confirmed", on purpose (docs/content-needed.md lists them).

/** The lesson behind "a job first, then a business" (client briefing, page 6). */
const JOBS_FIRST = {
  lesson: 'SR&C has made more than 600 microloans to members who had taken the Church\'s Starting and Growing a Business class. Most of those businesses did not succeed. Most borrowers had never held a job, and business money often went to family needs.',
  model: 'Our new model: a job first, then a business. A steady job teaches skills, work habits and a reliable income, and prepares people to run a business of their own later.',
};

/** The pilots SR&C is planning (client briefing, page 7). They are plans, not running businesses: no staff count or revenue is shown until field staff record real ones. */
const PILOTS = [
  { key: 'cafe', title: 'Café and Shave Ice Shop', status: 'Planned six-month pilot', detail: 'Led by the SR&C women\'s team. They are looking for a location outside the hotels, such as Pematina Plaza or the port. Rent quotes and a forecast are in progress.' },
  { key: 'farming', title: 'Farming and Gardens', status: 'Planned six-month pilot', detail: 'Raising chickens, pigs and crops to sell in local markets. Poultry demand is high: one supplier imports all the day-old chicks.' },
  { key: 'her', title: 'HER Project', status: 'Possible pilot, not yet agreed', detail: 'With World Vision: women make and sell reusable sanitary pads, paired with menstrual health education for girls in Makira Province.' },
];

/** About: who SR&C is in law and who it works with (client briefing and kickoff deck). */
const LEGAL = {
  summary: 'Solomon Rise & Care is a non-profit charitable association in the Solomon Islands. It was founded in 2025 by a couple who were serving a mission there, and a local team based in Honiara runs the work.',
  toConfirm: 'Registration details (registered name and number) are to be confirmed by SR&C.',
};
// icon: a name from src/lib/icons.js, shown as decoration (aria-hidden). possible: not yet agreed, so its card is drawn in a neutral tone.
const PARTNERS = [
  { name: 'Orchard Charities', icon: 'heart', role: 'Funder', detail: 'Has funded SR&C\'s work mainly to date. SR&C plans to widen its base of donors over time and to earn income from businesses it owns.' },
  { name: 'The Church of Jesus Christ of Latter-day Saints', icon: 'users', role: 'Local leaders and education funds', detail: 'Local Church leaders, Relief Society sisters and ministering visits help identify the families most in need. SR&C is an authorized provider of Church P-13 education funds.' },
  { name: 'BYU Pathway', icon: 'book', role: 'Education partner', detail: 'Helps equip and mentor students.' },
  { name: 'World Vision', icon: 'chat', possible: true, role: 'Possible partner', detail: 'A possible partner for the HER Project pilot. Not yet agreed.' },
];

module.exports = { JOBS_FIRST, PILOTS, LEGAL, PARTNERS, PILLARS, bySlug, CONTACT_PEOPLE, MESSENGER_URL, WAYS_TO_HELP, GET_INVOLVED_PHOTOS, photoBySlug, FOUNDERS, FOUNDERS_INTRO, FOUNDERS_FAMILY_NOTE, FIELD_PHOTOS };
