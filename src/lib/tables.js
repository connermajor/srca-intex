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
// A "field" is { name, label, type, required, max, min, options, rows, help, defaultValue }.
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

// Who may do what with the editable page text (/admin/page-text, src/lib/site-pages.js).
//   read    everyone signed in can see the text, the draft and the history
//   write   editors and admins save drafts, publish, discard and restore. Publishing is deliberately the same permission as editing: the
//           faculty asked for a very simple admin, and every step is in the audit log and in the page's version history.
const PAGE_TEXT_ACCESS = { read: ['viewer', 'editor', 'admin'], write: ['editor', 'admin'] };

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
};
// Where each table's screens live. Most are /admin/<key>; a table shown inside another section says so with its own `base` above.
for (const cfg of Object.values(TABLES)) if (!cfg.base) cfg.base = `/admin/${cfg.key}`;

module.exports = { TABLES, ROLES, accessFor, CRM_ACCESS, REVIEW_ACCESS, PROJECT_ACCESS, PAGE_TEXT_ACCESS };
