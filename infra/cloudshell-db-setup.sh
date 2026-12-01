#!/usr/bin/env bash
# infra/cloudshell-db-setup.sh: creates the tables and the website's restricted database account. Run it INSIDE the network.
#
# Where to run it: AWS CloudShell, as a VPC environment (CloudShell, then Actions or the + menu, "Create VPC environment"):
#   VPC srca-vpc, one PRIVATE subnet (for example srca-subnet-private1), security group srca-db-admin-sg.
#   (A VPC CloudShell has no internet access. That is fine: it only needs the database and AWS's own services.)
# Upload two files first (Actions, Upload file): srca-db-setup.sql (from `npm run db:bundle`, in dist/) and this script.
# Then:  bash cloudshell-db-setup.sh
#
# It never prints a password. The admin password is read from AWS Secrets Manager into an environment variable for the one psql run,
# and so is the website account's password (which this sets on the database account).
set -euo pipefail

DB_ID="${DB_ID:-srca-db}"
APP_SECRET="${APP_SECRET:-srca/database/app-role}"
SQL_FILE="${SQL_FILE:-srca-db-setup.sql}"
DB_NAME="${DB_NAME:-srca}"

[ -f "$SQL_FILE" ] || { echo "STOPPED: $SQL_FILE is not here. Upload it first (Actions, Upload file)." >&2; exit 1; }
command -v psql >/dev/null || { echo "STOPPED: psql is not installed in this shell. Use a VPC CloudShell." >&2; exit 1; }
command -v python3 >/dev/null || { echo "STOPPED: python3 is needed to read the secrets." >&2; exit 1; }

echo "==> Finding the database $DB_ID"
read -r DB_HOST MASTER_SECRET_ARN < <(aws rds describe-db-instances --db-instance-identifier "$DB_ID" \
  --query 'DBInstances[0].[Endpoint.Address,MasterUserSecret.SecretArn]' --output text)
[ -n "$DB_HOST" ] && [ "$DB_HOST" != "None" ] || { echo "STOPPED: could not find the database address (is $DB_ID available?)." >&2; exit 1; }
echo "    address: $DB_HOST"

json_field() { python3 -c 'import sys,json; print(json.load(sys.stdin)[sys.argv[1]])' "$1"; }
echo "==> Reading the passwords from Secrets Manager (not shown)"
ADMIN_PW="$(aws secretsmanager get-secret-value --secret-id "$MASTER_SECRET_ARN" --query SecretString --output text | json_field password)"
APP_PW="$(aws secretsmanager get-secret-value --secret-id "$APP_SECRET" --query SecretString --output text | json_field password)"

echo "==> Applying the tables, migrations, and the website's account (as srcaadmin)"
PGPASSWORD="$ADMIN_PW" psql "host=$DB_HOST port=5432 dbname=$DB_NAME user=srcaadmin sslmode=require" \
  -v ON_ERROR_STOP=1 -v app_password="$APP_PW" -f "$SQL_FILE"

echo
echo "==> Proving the website's account is restricted (this is evidence for the IS 404 handoff, section 6.8)"
run_app() { PGPASSWORD="$APP_PW" psql "host=$DB_HOST port=5432 dbname=$DB_NAME user=srca_app_role sslmode=require" -v ON_ERROR_STOP=0 -At "$@" 2>&1; }
echo "-- Connected as: $(run_app -c 'SELECT current_user')"
echo "-- A normal write permission (DELETE ... WHERE false) should work:"
OUT_OK="$(run_app -c 'DELETE FROM users WHERE false;')"; echo "   $OUT_OK"
echo "-- Dropping a table must FAIL:"
OUT_DROP="$(run_app -c 'DROP TABLE users;')"; echo "   $OUT_DROP"
echo "-- Creating a table must FAIL:"
OUT_CREATE="$(run_app -c 'CREATE TABLE should_not_exist (id int);')"; echo "   $OUT_CREATE"
if echo "$OUT_DROP" | grep -qi "must be owner" && echo "$OUT_CREATE" | grep -qi "permission denied" && echo "$OUT_OK" | grep -q "DELETE"; then
  echo; echo "RESULT: PASS. The website's account can read and write rows but cannot drop or create tables."
else
  echo; echo "RESULT: CHECK THE OUTPUT ABOVE. The restriction did not behave as expected. Do not continue until this is resolved." >&2; exit 2
fi
unset ADMIN_PW APP_PW PGPASSWORD
echo
echo "Next: the web environment (.\\infra\\aws-40-beanstalk.ps1 on your computer)."
