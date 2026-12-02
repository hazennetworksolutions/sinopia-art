#!/usr/bin/env bash
# Run from frontend/: bash ../deploy/site/build-gates.sh <mock|live> [min_files]
# Checks the static export before it is uploaded.
set -euo pipefail
MODE="${1:?mode}"; MIN="${2:-50}"
for f in index.html 404.html robots.txt _csp.conf theme-init.js explore/index.html collection/index.html \
         token/index.html mint/index.html studio/index.html; do
  test -f "out/$f" || { echo "::error::out/$f missing - broken build"; exit 1; }
done
COUNT=$(find out -type f | wc -l | tr -d ' ')
[ "$COUNT" -ge "$MIN" ] || { echo "::error::too few files ($COUNT < $MIN)"; exit 1; }
[ -z "$(find out -name '* *' -print -quit)" ] || { echo "::error::a file name contains a space"; exit 1; }
[ "$(wc -l < out/_csp.conf | tr -d ' ')" = 1 ] || { echo "::error::_csp.conf is not a single line"; exit 1; }
grep -qxE "add_header Content-Security-Policy \"[A-Za-z0-9 :;/'+=._*-]+\" always;" out/_csp.conf \
  || { echo "::error::_csp.conf has an invalid format (the server would refuse it)"; exit 1; }
if [ "$MODE" = mock ]; then
  grep -qF 'Preview data.' out/index.html || { echo "::error::the mock build has no banner"; exit 1; }
elif grep -qF 'Preview data.' out/index.html; then
  echo "::error::the live build shows the Preview banner"; exit 1
fi
echo "OK: $COUNT files, mode=$MODE"
