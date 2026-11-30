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

const TABLES = {
  // ---- users: who may sign in to this admin area ---------------------------------------------------
  users: {
    key: 'users', table: 'users', labelField: 'user_email', pk: 'user_id', title: 'Users', singular: 'user',
    blurb: 'The team members who can sign in and maintain this site.',
    fields: [
      { name: 'user_first_name', label: 'First name', type: 'text', required: true, max: 60 },
      { name: 'user_last_name', label: 'Last name', type: 'text', required: true, max: 60 },
      { name: 'user_email', label: 'Email (the login name)', type: 'email', required: true, max: 254 },
      // The password is special: it is hashed before saving, and left blank on edit to keep the old one.
      { name: 'user_password', label: 'Password', type: 'password', required: true, min: 8, max: 72,
        help: 'At least 8 characters. When editing, leave it blank to keep the current password.' },
    ],
    listColumns: [
      { name: 'user_id', label: 'ID' }, { name: 'user_first_name', label: 'First name' }, { name: 'user_last_name', label: 'Last name' },
      { name: 'user_email', label: 'Email' }, { name: 'created_at', label: 'Added', type: 'date' },
    ],
    orderBy: 'user_last_name, user_first_name, user_id',
    search: ['user_first_name', 'user_last_name', 'user_email'],
    // Never send the stored password hash to the browser, even by accident.
    selectColumns: ['user_id', 'user_first_name', 'user_last_name', 'user_email', 'created_at'],
  },

};

module.exports = { TABLES };
