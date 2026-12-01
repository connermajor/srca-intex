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
const ROLES = ['viewer', 'editor', 'admin'];
const DEFAULT_ACCESS = { read: ['viewer', 'editor', 'admin'], write: ['editor', 'admin'] };
const accessFor = (cfg) => ({ ...DEFAULT_ACCESS, ...(cfg.access || {}) });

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

};

module.exports = { TABLES, ROLES, accessFor };
