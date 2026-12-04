#!/usr/bin/env bash
# Builds the database from database/tailorflow.sql, then runs
# database/rule_checks.sql and fails if any business-rule check fails.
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

echo "== Building the database from database/tailorflow.sql"
"$PSQL" -X -q -v ON_ERROR_STOP=1 -f database/tailorflow.sql > /dev/null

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

if [ "$total" -eq 0 ]; then
    echo "No checks ran. Is rule_checks.sql empty?" >&2
    exit 1
fi
if [ "$failed" -gt 0 ]; then
    exit 1
fi
