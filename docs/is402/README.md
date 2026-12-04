# IS 402: The Database

Everything the database deliverable asks for, and where it is.

| What the brief asks for | Where it is |
|---|---|
| The data worked out from the client's description, normalized to 3NF with one step per tab, and a separate surrogate-keys tab | [`SRC-DB-Design.xlsx`](SRC-DB-Design.xlsx): tabs `1NF`, `2NF`, `3NF`, `Surrogate Keys` and `Added After 3NF` (the tables built after the first design) |
| An ERD with all fields, types, relationships, cardinality and optionality | [`erd.png`](erd.png) and [`erd.svg`](erd.svg), drawn from [`erd.mmd`](erd.mmd) by `node docs/is402/build-erd.mjs` |
| A plain-language account of the model and the choices in it | [`data-model.md`](data-model.md) |
| A PostgreSQL script that creates and fills the database | [`../../database/schema.sql`](../../database/schema.sql) plus the numbered files in [`../../db/migrations/`](../../db/migrations/); every one is safe to run twice. Demo data for the live site: `database/mock-data.sql` and its remover `database/mock-data-remove.sql` |
| The app reading and writing the database, with SQL | Every route in `src/routes/` uses parameterized SQL (`$1`, `$2`); there is no ORM |

Notes worth knowing before you read the workbook:
- The workbook's keys match the live database: roles and pillars use short codes (`role_code`, `pillar_code`), everything else a whole-number ID.
- `page_versions` (the table behind the removed Page Text editor) is still in the database but no longer used by the app.
