// =====================================================================================================
// src/lib/tables.js: the tables the admin area can maintain, described as plain data.
//
// Instead of writing the same Create / Read / Update / Delete code for every table, every admin screen is
// built from these descriptions. To add a new maintainable table you only add one entry here.
//
// Each table has:
//   key        the word used in the URL, e.g. /admin/users
//   table      the real PostgreSQL table name
//   pk         the primary-key column
//   title      the plural name shown in buttons and headings ("Maintain Resources")
//   singular   the singular name ("resource")
//   labelField the column that names a row in messages ("Added the resource 'Kahoot!'")
//   fields     the columns a person can type into, in form order (see "field" below)
//   listColumns the columns shown in the table on the list screen
//   orderBy    how the list is sorted (a fixed string written here, never taken from the visitor)
//   search     the text columns the search box looks in
//
// A "field" is { name, label, type, required, max, min, options, rows, help, defaultValue }, plus (src/lib/validate.js explains them)
// minValue / maxValue for numbers, pattern / patternMessage, lockOnEdit, and follows for a stamp.
//
// Optional, per table (added December 2026 so every table in the data model can be maintained here):
//   refs          { column: 'SELECT ... AS value, ... AS label ...' } the choices for a foreign-key dropdown ("ref" field) and the
//                 names shown for it in the list. Fixed SQL written here, never built from the request.
//   pkPattern     the shape of a primary key that is a code, not a number (pillars, roles); the URL's id must match it
//   rowLabel      a function that names a row when one column is not enough (a donation: its amount and date)
//   createdBy     a column set to the signed-in person's id when a row is added (a story's author)
//   protectedKeys rows the site's own code depends on, which can never be deleted (the three pillars)
//   inUseMessage  what the delete refusal says when other rows still point at this one
// Column names below are ONLY ever taken from this file when SQL is built, never from the visitor,
// which is what keeps the generated SQL safe from SQL injection. Values always go in as $1, $2, ...
// =====================================================================================================

// Who may do what, by role. A table can override this with its own `access` entry.
//   viewer  can look at content tables
//   editor  can also add, change and delete content
//   admin   can do everything, including manage users and see the audit log
// `delete` defaults to the same roles as `write`; a table that holds people's data narrows it to admins.
const ROLES = ['viewer', 'editor', 'admin'];
const DEFAULT_ACCESS = { read: ['viewer', 'editor', 'admin'], write: ['editor', 'admin'] };
const accessFor = (cfg) => {
  const access = { ...DEFAULT_ACCESS, ...(cfg.access || {}) };
  return { ...access, delete: access.delete || access.write };
};

// The lite CRM (src/routes/crm.js) has its own screens, so it is not in TABLES, but its role rules live here with the rest.
//   read    everyone signed in (a viewer can look up a contact before a call)
//   write   editors and admins add and change contacts, log interactions and record consent
//   delete  admins only: deleting a contact erases their whole history (a privacy request), so it is deliberately rare
//   export  admins only: a CSV leaves the system with everyone's contact details, and every export is in the audit log
const CRM_ACCESS = { read: ['viewer', 'editor', 'admin'], write: ['editor', 'admin'], delete: ['admin'], export: ['admin'] };

// Who may do what in the field review queue (/admin/review), where staff approve or reject what the field app sent.
//   read    everyone who can sign in can see the queue and each entry's numbers
//   write   editors and admins decide: approve, reject, or send an entry back to pending
//   photos  editors and admins see the photos (they show people, so a viewer does not)
const REVIEW_ACCESS = { read: ['viewer', 'editor', 'admin'], write: ['editor', 'admin'], photos: ['editor', 'admin'] };

// Who may do what with projects (/admin/projects): the projects and businesses the field app records against, and the places they are in.
//   read    everyone who can sign in
//   write   editors and admins add and change them
//   delete  admins only, and only a project with no field entries (otherwise: set its status to Completed)
const PROJECT_ACCESS = { read: ['viewer', 'editor', 'admin'], write: ['editor', 'admin'], delete: ['admin'] };

const { PILLARS } = require('./inquiry');

// The choices for foreign-key dropdowns, as fixed SQL. Each returns `value` (the id) and `label` (what a person reads).
const REF = {
  partner_orgs: 'SELECT partner_org_id AS value, partner_org_name AS label FROM partner_orgs ORDER BY partner_org_name',
  projects: 'SELECT project_id AS value, project_name AS label FROM projects ORDER BY project_name',
  locations: `SELECT location_id AS value, location_town || ', ' || location_province AS label FROM locations ORDER BY location_province, location_town`,
  schools: `SELECT s.school_id AS value, s.school_name || coalesce(' (' || l.location_town || ')', '') AS label
              FROM schools s LEFT JOIN locations l ON l.location_id = s.location_id ORDER BY s.school_name, l.location_town`,
  // A receipt belongs to a field entry; there is no title on an entry, so it is named by its date, project and number.
  fieldEntries: `SELECT e.field_entry_id AS value, to_char(e.field_entry_date, 'YYYY-MM-DD') || ' · ' || p.project_name || ' (entry ' || e.field_entry_id || ')' AS label
                   FROM field_entries e JOIN projects p ON p.project_id = e.project_id ORDER BY e.field_entry_date DESC, e.field_entry_id DESC`,
  users: `SELECT user_id AS value, user_first_name || ' ' || user_last_name AS label FROM users ORDER BY user_last_name, user_first_name`,
};
/** "2026-12-03" for a DATE read from PostgreSQL (a local-midnight Date) or a date typed in a form (already text). */
const dayText = (v) => (v instanceof Date
  ? `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}` : String(v ?? ''));
const money = (v) => Number(v).toFixed(2);

const STORY_STATUSES = { draft: 'Draft', published: 'Published', archived: 'Archived' };
const CURRENCIES = ['SBD', 'USD', 'AUD', 'NZD'];   // the same list as the CHECK on receipts.receipt_currency (002)

const ORG_TYPES = { ngo: 'NGO', foundation: 'Foundation', family_trust: 'Family Trust', university: 'University', business: 'Business',
  church: 'Church', government: 'Government', other: 'Other' };
const ORG_STATUSES = { prospect: 'Prospect', active: 'Active', inactive: 'Inactive' };

const TABLES = {
  // ---- users: who may sign in to this admin area ---------------------------------------------------
  users: {
    key: 'users', table: 'users', labelField: 'user_email', pk: 'user_id', title: 'Users', singular: 'user',
    blurb: 'The team members who can sign in and maintain this site.',
    fields: [
      { name: 'user_first_name', label: 'First Name', type: 'text', required: true, max: 60 },
      { name: 'user_last_name', label: 'Last Name', type: 'text', required: true, max: 60 },
      { name: 'user_email', label: 'Email (the Login Name)', type: 'email', required: true, max: 254 },
      { name: 'user_role', label: 'Role', type: 'select', required: true, options: ROLES, defaultValue: 'viewer',
        help: 'Viewer can look. Editor can change content. Admin can also manage users and see the audit log.' },
      // The password is special: it is hashed before saving, and left blank on edit to keep the old one.
      { name: 'user_password', label: 'Password', type: 'password', required: true, min: 8, max: 72,
        help: 'At least 8 characters. When editing, leave it blank to keep the current password.' },
    ],
    listColumns: [
      { name: 'user_id', label: 'ID' }, { name: 'user_first_name', label: 'First Name' }, { name: 'user_last_name', label: 'Last Name' },
      { name: 'user_email', label: 'Email' }, { name: 'user_role', label: 'Role' },
      { name: 'mfa_enabled', label: 'Two-Step On', type: 'bool' }, { name: 'created_at', label: 'Added', type: 'date' },
    ],
    orderBy: 'user_last_name, user_first_name, user_id',
    search: ['user_first_name', 'user_last_name', 'user_email'],
    // Never send the stored password hash to the browser, even by accident.
    selectColumns: ['user_id', 'user_first_name', 'user_last_name', 'user_email', 'user_role', 'mfa_enabled', 'created_at'],
    access: { read: ['admin'], write: ['admin'] },     // only admins manage users
  },

  // ---- partner_orgs: organizations in the CRM (funders, NGOs, universities, businesses, family trusts) ----------------
  // Contacts link to these from the CRM screens. Deleting one keeps its people (their link is cleared), but is refused while
  // donations still point at it, so giving history is never lost by accident.
  partner_orgs: {
    // Shown inside the CRM section: its pages live at /admin/crm/organizations (src/routes/admin.js rewrites that to this table).
    base: '/admin/crm/organizations',
    key: 'partner_orgs', table: 'partner_orgs', labelField: 'partner_org_name', pk: 'partner_org_id', title: 'Organizations', singular: 'organization',
    blurb: 'Funders, partners, universities and businesses SR&C works with. People at each one are in the CRM.',
    fields: [
      { name: 'partner_org_name', label: 'Name', type: 'text', required: true, max: 200 },
      { name: 'partner_org_type', label: 'Type', type: 'select', required: true, options: Object.keys(ORG_TYPES), labels: ORG_TYPES, defaultValue: 'other' },
      { name: 'partner_org_status', label: 'Status', type: 'select', required: true, options: Object.keys(ORG_STATUSES), labels: ORG_STATUSES, defaultValue: 'prospect' },
      { name: 'partner_org_country', label: 'Country', type: 'text', max: 80 },
      { name: 'partner_org_website', label: 'Website', type: 'url', max: 300, help: 'Starts with https://' },
      { name: 'partner_org_notes', label: 'Notes', type: 'textarea', max: 2000, rows: 4 },
    ],
    listColumns: [
      { name: 'partner_org_name', label: 'Name' }, { name: 'partner_org_type', label: 'Type', labels: ORG_TYPES },
      { name: 'partner_org_status', label: 'Status', labels: ORG_STATUSES }, { name: 'partner_org_country', label: 'Country' },
      { name: 'partner_org_notes', label: 'Notes', clip: 60 },
    ],
    orderBy: 'partner_org_name',
    search: ['partner_org_name', 'partner_org_country', 'partner_org_notes'],
    uniqueMessage: { partner_org_name: 'An organization with that name already exists.' },
    access: { delete: ['admin'] },
  },

  // ---- donations: gifts from an organization, optionally designated to a project ----------------------------------------------
  // ADMINS ONLY, for reading too. Each row is who gave how much and when: donor financial data that a viewer or editor has no need
  // to browse. Everyone still sees the TOTALS (Insights, and each organization's summary in the CRM); only the itemized ledger is closed.
  donations: {
    key: 'donations', table: 'donations', pk: 'donation_id', labelField: 'donation_amount_usd', title: 'Donations', singular: 'donation',
    blurb: 'Gifts from organizations, in US dollars. A gift for a particular project is designated to it; otherwise it supports the work in general.',
    rowLabel: (r) => `$${money(r.donation_amount_usd)} on ${dayText(r.donation_date)}`,
    fields: [
      { name: 'partner_org_id', label: 'Organization', type: 'ref', required: true, help: 'Not in the list? Add it under CRM, Organizations, first.' },
      { name: 'project_id', label: 'Designated Project', type: 'ref', emptyLabel: 'Not designated' },
      { name: 'donation_amount_usd', label: 'Amount (USD)', type: 'number', required: true, minValue: 0.01, maxValue: 9999999999.99, step: '0.01' },
      { name: 'donation_date', label: 'Date Received', type: 'date', required: true },
    ],
    refs: { partner_org_id: REF.partner_orgs, project_id: REF.projects },
    listColumns: [
      { name: 'donation_date', label: 'Date', type: 'date' }, { name: 'partner_org_id', label: 'Organization', ref: true },
      { name: 'project_id', label: 'Project', ref: true }, { name: 'donation_amount_usd', label: 'Amount (USD)' },
    ],
    orderBy: 'donation_date DESC, donation_id DESC',
    // The organization's name is found with a fixed subquery, so staff can search gifts by who gave them.
    search: ['donation_amount_usd', 'donation_date',
      '(SELECT o.partner_org_name FROM partner_orgs o WHERE o.partner_org_id = donations.partner_org_id)'],
    access: { read: ['admin'], write: ['admin'] },
  },

  // ---- subscribers: the newsletter list ---------------------------------------------------------------------------------------
  // "Unsubscribed" is a tick box that records WHEN (a stamp): the row is kept as proof of when consent was withdrawn (002). Deleting
  // the row (a full erasure request) is admins only, like every table that holds people's details.
  subscribers: {
    key: 'subscribers', table: 'subscribers', pk: 'subscriber_id', labelField: 'subscriber_email', title: 'Subscribers', singular: 'subscriber',
    blurb: 'People on the newsletter list. Mark someone unsubscribed instead of deleting them, so there is a record of when they asked.',
    fields: [
      { name: 'subscriber_email', label: 'Email', type: 'email', required: true, max: 254 },
      { name: 'subscriber_unsubscribed_at', label: 'Unsubscribed', type: 'stamp',
        help: 'Tick when they ask to stop getting the newsletter. The date is recorded and kept.' },
    ],
    listColumns: [
      { name: 'subscriber_email', label: 'Email' }, { name: 'subscriber_subscribed_at', label: 'Subscribed', type: 'date' },
      { name: 'subscriber_unsubscribed_at', label: 'Unsubscribed', type: 'date' },
    ],
    orderBy: 'subscriber_email',
    search: ['subscriber_email'],
    uniqueMessage: { subscriber_email: 'That email is already on the list.' },
    access: { delete: ['admin'] },
  },

  // ---- stories: written by staff about the work ---------------------------------------------------------------------------------
  // The stories table (002) has NO consent columns of its own: consent is recorded on the field entry a story comes from (names, and a
  // guardian's consent for a child). So the form reminds the writer, and deleting is admins only because a story can describe people.
  // The author is the signed-in person (createdBy), and the published date is set when the status becomes Published (the schema
  // requires one for a published story). The featured-photo key is left out: nothing uploads story photos yet.
  stories: {
    key: 'stories', table: 'stories', pk: 'story_id', labelField: 'story_title', title: 'Stories', singular: 'story',
    blurb: 'Stories about the work, written by staff. Drafts stay private.',
    fields: [
      { name: 'story_title', label: 'Title', type: 'text', required: true, max: 200 },
      { name: 'project_id', label: 'Project', type: 'ref', emptyLabel: 'No project' },
      { name: 'story_status', label: 'Status', type: 'select', required: true, options: Object.keys(STORY_STATUSES), labels: STORY_STATUSES,
        defaultValue: 'draft', help: 'Choosing Published records today as the published date.' },
      { name: 'story_body', label: 'Story', type: 'textarea', required: true, max: 20000, rows: 10,
        help: 'Name a person, or describe a child, only when consent was recorded for them (and a guardian\'s consent for a child).' },
      { name: 'story_published_at', label: 'Published', type: 'stamp', follows: { field: 'story_status', value: 'published' } },
    ],
    refs: { project_id: REF.projects, story_author: REF.users },
    createdBy: 'story_author',
    listColumns: [
      { name: 'story_title', label: 'Title' }, { name: 'project_id', label: 'Project', ref: true },
      { name: 'story_status', label: 'Status', labels: STORY_STATUSES }, { name: 'story_author', label: 'Author', ref: true },
      { name: 'story_published_at', label: 'Published', type: 'date' },
    ],
    orderBy: 'created_at DESC, story_id DESC',
    search: ['story_title', 'story_body'],
    access: { delete: ['admin'] },
  },

  // ---- pillars: SR&C's three areas of work ----------------------------------------------------------------------------------------
  // The CODE is what everything else uses: projects and inquiries point at it, and the public pages, the field app and the inquiry form
  // are built around the three codes in src/lib/inquiry.js (PILLARS). So the code and web-address part are locked once added, the three
  // built-in pillars can never be deleted (protectedKeys), and any pillar a project or inquiry uses cannot be deleted either (the foreign
  // keys refuse). The NAME is free to change: the admin Insights charts read it (006). The longer descriptions are not in this table;
  // the public pillar pages' words live in src/lib/content.js. Admins only: this is site structure, not everyday content.
  pillars: {
    key: 'pillars', table: 'pillars', pk: 'pillar_code', pkPattern: /^[a-z][a-z0-9_]{0,29}$/, labelField: 'pillar_name', title: 'Pillars', singular: 'pillar',
    blurb: 'SR&C\'s areas of work. Projects and inquiries are filed under these. The public pages are built around the three built-in pillars.',
    fields: [
      { name: 'pillar_code', label: 'Code', type: 'text', required: true, max: 30, lockOnEdit: true, pattern: /^[a-z][a-z0-9_]{0,29}$/,
        patternMessage: 'Code must start with a letter and use only lowercase letters, numbers and _.',
        help: 'Lowercase letters, numbers and _, for example clean_energy. It cannot be changed later.',
        lockedHelp: 'Projects, inquiries and the site\'s code use this code, so it cannot be changed.' },
      { name: 'pillar_name', label: 'Name', type: 'text', required: true, max: 60, help: 'The name staff see on charts and lists.' },
      { name: 'pillar_slug', label: 'Web Address Part', type: 'text', required: true, max: 60, lockOnEdit: true, pattern: /^[a-z0-9]+(-[a-z0-9]+)*$/,
        patternMessage: 'Use lowercase letters and numbers with single hyphens, for example clean-energy.',
        help: 'Lowercase words joined by hyphens, for example clean-energy. It cannot be changed later.',
        lockedHelp: 'Links to the pillar pages use this, so it cannot be changed.' },
    ],
    listColumns: [{ name: 'pillar_name', label: 'Name' }, { name: 'pillar_code', label: 'Code' }, { name: 'pillar_slug', label: 'Web Address Part' }],
    orderBy: 'pillar_name',
    search: ['pillar_code', 'pillar_name', 'pillar_slug'],
    // Code, name and web address are each unique, and PostgreSQL does not say which one clashed in a way worth parsing: one message covers it.
    uniqueMessage: { _form: 'Another pillar already uses that code, name or web address part.' },
    protectedKeys: PILLARS.map(([code]) => code),
    inUseMessage: 'is used by projects or inquiries',
    access: { write: ['admin'] },
  },

  // ---- locations: towns and their provinces (for projects, schools and the impact map) ---------------------------------------
  // Deleting is refused while a project, school or field entry is in the town (the foreign keys refuse; the message says why).
  locations: {
    key: 'locations', table: 'locations', pk: 'location_id', labelField: 'location_town', title: 'Locations', singular: 'location',
    blurb: 'Towns in the Solomon Islands where SR&C works. The coordinates place each town on the impact map.',
    rowLabel: (r) => `${r.location_town}, ${r.location_province}`,
    fields: [
      { name: 'location_town', label: 'Town', type: 'text', required: true, max: 80 },
      { name: 'location_province', label: 'Province', type: 'text', required: true, max: 80 },
      { name: 'location_latitude', label: 'Latitude', type: 'number', minValue: -90, maxValue: 90,
        help: 'Decimal degrees. Towns in the Solomon Islands are about -5 to -12.' },
      { name: 'location_longitude', label: 'Longitude', type: 'number', minValue: -180, maxValue: 180,
        help: 'Decimal degrees. Towns in the Solomon Islands are about 155 to 170.' },
    ],
    listColumns: [
      { name: 'location_town', label: 'Town' }, { name: 'location_province', label: 'Province' },
      { name: 'location_latitude', label: 'Latitude' }, { name: 'location_longitude', label: 'Longitude' },
    ],
    orderBy: 'location_province, location_town',
    search: ['location_town', 'location_province'],
    uniqueMessage: { location_town: 'That town is already listed in that province.' },
    inUseMessage: 'is used by a project, school or field entry',
  },

  // ---- schools: the schools SR&C's education work reaches ---------------------------------------------------------------------
  schools: {
    key: 'schools', table: 'schools', pk: 'school_id', labelField: 'school_name', title: 'Schools', singular: 'school',
    blurb: 'Schools in the education work. Students are linked to their school.',
    fields: [
      { name: 'school_name', label: 'Name', type: 'text', required: true, max: 160 },
      { name: 'location_id', label: 'Town', type: 'ref', emptyLabel: 'Not set', help: 'Not in the list? Add it under Records, Locations.' },
    ],
    refs: { location_id: REF.locations },
    listColumns: [{ name: 'school_name', label: 'Name' }, { name: 'location_id', label: 'Town', ref: true }],
    orderBy: 'school_name',
    search: ['school_name'],
    uniqueMessage: { school_name: 'That school is already listed in that town.' },
    inUseMessage: 'still has students linked to it',
  },

  // ---- students: CHILDREN. Admins only, for everything ------------------------------------------------------------------------
  // The brief and 002 say only staff ever see this table and nothing in it goes to an AI service. Here it is narrowed further to admins,
  // and messages and the audit log name a student by first name and last initial only, so a child's full name is not repeated around.
  students: {
    key: 'students', table: 'students', pk: 'student_id', labelField: 'student_first_name', title: 'Students', singular: 'student',
    blurb: 'Students in the education work. These are children: only admins can see or change this list.',
    rowLabel: (r) => `${r.student_first_name}${r.student_last_name ? ` ${String(r.student_last_name).charAt(0)}.` : ''}`,
    fields: [
      { name: 'student_first_name', label: 'First Name', type: 'text', required: true, max: 60 },
      { name: 'student_last_name', label: 'Last Name', type: 'text', max: 60 },
      { name: 'student_grade', label: 'Grade', type: 'text', max: 20, help: 'As the school writes it, for example Nursery, 3 or Form 7.' },
      { name: 'student_guardian_name', label: 'Guardian\'s Name', type: 'text', max: 120 },
      { name: 'school_id', label: 'School', type: 'ref', emptyLabel: 'Not set' },
    ],
    refs: { school_id: REF.schools },
    listColumns: [
      { name: 'student_first_name', label: 'First Name' }, { name: 'student_last_name', label: 'Last Name' },
      { name: 'student_grade', label: 'Grade' }, { name: 'school_id', label: 'School', ref: true },
    ],
    orderBy: 'student_last_name, student_first_name, student_id',
    search: ['student_first_name', 'student_last_name', 'student_guardian_name'],
    access: { read: ['admin'], write: ['admin'] },
  },

  // ---- receipts: money spent during a field entry --------------------------------------------------------------------------------
  // Nothing creates receipts yet (the field app does not send them), so staff add them here against an existing field entry. They are
  // money records, so only admins delete one. The receipt photo key is left out: nothing uploads receipt photos yet.
  receipts: {
    key: 'receipts', table: 'receipts', pk: 'receipt_id', labelField: 'receipt_vendor', title: 'Receipts', singular: 'receipt',
    blurb: 'Money spent during field work, linked to the field entry it was spent on.',
    rowLabel: (r) => `${money(r.receipt_amount)} ${r.receipt_currency}${r.receipt_vendor ? ` at ${r.receipt_vendor}` : ''}`,
    fields: [
      { name: 'field_entry_id', label: 'Field Entry', type: 'ref', required: true, help: 'The visit the money was spent on (date, project and entry number).' },
      { name: 'receipt_amount', label: 'Amount', type: 'number', required: true, minValue: 0.01, maxValue: 9999999999.99, step: '0.01' },
      { name: 'receipt_currency', label: 'Currency', type: 'select', required: true, options: CURRENCIES, defaultValue: 'SBD' },
      { name: 'receipt_vendor', label: 'Paid To', type: 'text', max: 160 },
    ],
    refs: { field_entry_id: REF.fieldEntries },
    listColumns: [
      { name: 'field_entry_id', label: 'Field Entry', ref: true }, { name: 'receipt_amount', label: 'Amount' },
      { name: 'receipt_currency', label: 'Currency' }, { name: 'receipt_vendor', label: 'Paid To' },
    ],
    orderBy: 'receipt_id DESC',
    search: ['receipt_vendor', 'receipt_amount', 'receipt_currency'],
    access: { delete: ['admin'] },
  },

  // ---- roles: READ ONLY, admins only ------------------------------------------------------------------------------------------
  // users.user_role is a foreign key to this table (002), but the app never reads role names or descriptions from it: what each role
  // may do is the code in this file (ROLES, DEFAULT_ACCESS and each table's `access`). A new row would grant nothing, deleting one
  // in use is refused by the foreign key, and a changed code would break sign in. So admins can look it up here, and nobody edits it.
  roles: {
    key: 'roles', table: 'roles', pk: 'role_code', pkPattern: /^[a-z]{1,10}$/, labelField: 'role_name', title: 'Roles', singular: 'role',
    blurb: 'The staff roles. What each role may do is set in the site\'s code, so this list is for reference and cannot be changed here.',
    fields: [],
    listColumns: [{ name: 'role_name', label: 'Role' }, { name: 'role_code', label: 'Code' }, { name: 'role_description', label: 'What It Allows' }],
    orderBy: 'role_code',
    search: ['role_code', 'role_name', 'role_description'],
    access: { read: ['admin'], write: [] },
  },
  // page_versions is deliberately NOT here: a version is a draft-publish-replace history with "one draft, one published" rules per
  // page (004_page_versions.sql), not a row to edit freely, and the page-text editor that used it was removed (src/routes/public.js).
};
// Where each table's screens live. Most are /admin/<key>; a table shown inside another section says so with its own `base` above.
for (const cfg of Object.values(TABLES)) if (!cfg.base) cfg.base = `/admin/${cfg.key}`;

// The tables in the sidebar's "Records" section, in tab order (users and organizations have their own sections).
const RECORD_TABLES = ['donations', 'subscribers', 'stories', 'pillars', 'locations', 'schools', 'students', 'receipts', 'roles'];

module.exports = { TABLES, ROLES, accessFor, CRM_ACCESS, REVIEW_ACCESS, PROJECT_ACCESS, RECORD_TABLES };
