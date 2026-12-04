#!/usr/bin/env bash
# Builds the database from database/tailorflow.sql twice (the script must
# be safe to re-run), then runs database/rule_checks.sql. Fails if the two
# builds differ, if any business-rule check fails, or if the checks changed
# any data.
#
# Used by CI, and can be run locally in Git Bash against an EMPTY database
# (it drops and recreates every table, so never point it at real data):
#
#   PGHOST=localhost PGUSER=postgres PGDATABASE=tailorflow bash scripts/check-database.sh
#
# Connection settings come from the standard PG* environment variables.
# Set PSQL to the full path of psql if it isn't on your PATH.

set -euo pipefail

PSQL="${PSQL:-psql}"
cd "$(dirname "$0")/.."

# One fingerprint of every row in every table, to tell whether the data
# changed. (Identity counters are left out: PostgreSQL never rolls them back.)
fingerprint() {
    "$PSQL" -X -q -A -t -v ON_ERROR_STOP=1 -c "
        SELECT md5(string_agg(tablename || ':' ||
                   md5(query_to_xml(format('SELECT * FROM %I t ORDER BY t::text', tablename),
                                    true, false, '')::text),
                   '|' ORDER BY tablename))
        FROM   pg_tables WHERE schemaname = 'public'"
}

echo "== Building the database from database/tailorflow.sql"
"$PSQL" -X -q -v ON_ERROR_STOP=1 -f database/tailorflow.sql > /dev/null
first_build="$(fingerprint)"

# The script must be safe to run again: it drops the old objects first and
# loads the same sample data.
echo "== Building it again, to prove the script can be re-run"
"$PSQL" -X -q -v ON_ERROR_STOP=1 -f database/tailorflow.sql > /dev/null
second_build="$(fingerprint)"
if [ "$first_build" != "$second_build" ]; then
    echo "Running tailorflow.sql a second time gave different data." >&2
    exit 1
fi

echo "== Running database/rule_checks.sql"
# -A -t -F'|' prints one plain row per check, in order, like:
#   An order can't be cancelled once cutting has started|PASS  refused: ...
results="$("$PSQL" -X -q -v ON_ERROR_STOP=1 -A -t -F '|' -f database/rule_checks.sql)"

total=0
failed=0
while IFS='|' read -r rule result; do
    [ -z "$rule" ] && continue
    total=$((total + 1))
    if [[ "$result" == PASS* ]]; then
        printf 'PASS  %2d  %s\n' "$total" "$rule"
    else
        failed=$((failed + 1))
        printf 'FAIL  %2d  %s\n      %s\n' "$total" "$rule" "$result"
    fi
done <<< "$results"

echo "== $((total - failed)) of $total checks passed"

# rule_checks.sql runs in a transaction that is rolled back, so the sample
# data must be exactly as it was before the checks.
if [ "$(fingerprint)" != "$second_build" ]; then
    echo "The rule checks changed the data. Nothing they do should be saved." >&2
    exit 1
fi
echo "== The data is unchanged after the checks"

if [ "$total" -eq 0 ]; then
    echo "No checks ran. Is rule_checks.sql empty?" >&2
    exit 1
fi
if [ "$failed" -gt 0 ]; then
    exit 1
fi
