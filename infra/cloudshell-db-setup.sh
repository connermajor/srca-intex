#!/usr/bin/env bash
# infra/cloudshell-db-setup.sh: creates the tables and the website's restricted database account. Run it INSIDE the network.
#
# Where to run it: AWS CloudShell, as a VPC environment (the same kind you made in Lab 5 Part 2):
#   name srca-db-admin-shell, VPC srca-vpc, a PRIVATE subnet (srca-subnet-private1), security group srca-db-admin-sg.
# A VPC CloudShell has NO internet access and cannot call AWS services, so this script does not try to. It asks YOU for three things,
# which you copy from the AWS console in your browser (the hidden ones are not shown as you paste):
#   1. the database address       RDS > Databases > srca-db > Connectivity & security > Endpoint
#   2. the admin password         Secrets Manager > the secret named like  rds!db-...  > Retrieve secret value > password
#   3. the website's password     Secrets Manager > srca/database/app-role > Retrieve secret value > password
# Get two files into the shell first (VPC shells have no Upload menu; use `aws s3 cp` through the private S3 route):
# srca-db-setup.sql (made by `npm run db:bundle`, in dist/) and this script.
# Then:  bash cloudshell-db-setup.sh
#
# It never prints a password. For automation and tests the three values can be given as environment variables instead
# (DB_HOST, ADMIN_PW, APP_PW), along with DB_USER, DB_NAME, DB_PORT, SSLMODE, SQL_FILE.
set -euo pipefail

SQL_FILE="${SQL_FILE:-srca-db-setup.sql}"
DB_NAME="${DB_NAME:-srca}"
DB_USER="${DB_USER:-srcaadmin}"
DB_PORT="${DB_PORT:-5432}"
SSLMODE="${SSLMODE:-require}"

[ -f "$SQL_FILE" ] || { echo "STOPPED: $SQL_FILE is not here. Copy it in first (aws s3 cp from the setup/ folder of the photo bucket)." >&2; exit 1; }
command -v psql >/dev/null || { echo "STOPPED: psql is not installed in this shell. Use a VPC CloudShell." >&2; exit 1; }

ask() {   # ask VAR "prompt" [hidden]
  local var="$1" prompt="$2" hidden="${3:-}"
  if [ -n "${!var:-}" ]; then return; fi
  if [ -n "$hidden" ]; then read -r -s -p "$prompt" "$var" || { echo; echo "STOPPED: no input was given." >&2; exit 1; }; echo
  else read -r -p "$prompt" "$var" || { echo "STOPPED: no input was given." >&2; exit 1; }; fi
  [ -n "${!var}" ] || { echo "STOPPED: nothing was entered." >&2; exit 1; }
}
ask DB_HOST "1/3 Database address (RDS > srca-db > Endpoint): "
ask ADMIN_PW "2/3 Admin password (Secrets Manager > rds!db-... > password; hidden): " hidden
ask APP_PW "3/3 Website account password (Secrets Manager > srca/database/app-role > password; hidden): " hidden
case "$DB_HOST" in *[[:space:]]*|*'"'*|*"'"*) echo "STOPPED: the database address has a space or quote in it. Copy just the address." >&2; exit 1;; esac
# The website password is made only of letters and digits. Anything else means a paste mistake (a space, a quote mark, or the whole JSON).
[[ "$APP_PW" =~ ^[A-Za-z0-9]{20,}$ ]] || { echo "STOPPED: the website password should be only letters and digits (about 40 of them). Copy just the password value, not the quotes or the rest of the secret." >&2; exit 1; }

echo
echo "==> Applying the tables, migrations, and the website's account (as $DB_USER on $DB_HOST)"
PGPASSWORD="$ADMIN_PW" psql "host=$DB_HOST port=$DB_PORT dbname=$DB_NAME user=$DB_USER sslmode=$SSLMODE connect_timeout=15" \
  -v ON_ERROR_STOP=1 -v app_password="$APP_PW" -f "$SQL_FILE"

echo
echo "==> Proving the website's account is restricted (this is evidence for the IS 404 handoff, section 6.8)"
run_app() { PGPASSWORD="$APP_PW" psql "host=$DB_HOST port=$DB_PORT dbname=$DB_NAME user=srca_app_role sslmode=$SSLMODE connect_timeout=15" -v ON_ERROR_STOP=0 -At "$@" 2>&1 || true; }   # "|| true": a command that is SUPPOSED to fail (the drop) must not stop this script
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
