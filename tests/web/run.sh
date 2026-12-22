#!/bin/sh
# Runs every web app browser check (tests/web/*.test.js), a few at a time (JOBS, default 3). Needs Python 3 and
# Playwright with Chromium; set PLAYWRIGHT (its folder) or CHROMIUM (a browser binary) if they aren't found on
# their own. Name tests to run only those: sh tests/web/run.sh core week
cd "$(dirname "$0")/../.." || exit 1
out=$(mktemp -d)
if [ $# -gt 0 ]; then list=$(for n in "$@"; do echo "tests/web/$n.test.js"; done); else list=$(ls tests/web/*.test.js); fi
echo "$list" | xargs -P "${JOBS:-3}" -I{} sh -c 'n=$(basename "$1" .test.js); timeout 240 node "$1" > "$2/$n.log" 2>&1 || touch "$2/$n.failed"' _ {} "$out"
for f in "$out"/*.log; do
  n=$(basename "$f" .log)
  grep -E '^(FAIL|[a-z0-9-]+: [0-9]+ passed)' "$f" || echo "$n: no result"
  [ -e "$out/$n.failed" ] && grep -E 'Error' "$f" | head -3
done
if ls "$out"/*.failed > /dev/null 2>&1; then echo "Some web checks FAILED"; rm -rf "$out"; exit 1; fi
rm -rf "$out"
echo "All web checks passed"
