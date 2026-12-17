#!/bin/bash
# burlington-nj mortgage CLI test: list one window, fetch 3, OCR, prepare, transform/validate/package.
# Needs: county-scripts scripts/mortgage-fetch-nj-2 checked out at $CS_COUNTY, the mortgage package built at $CS
# (npm ci --ignore-scripts && npm run build), elephant-cli 230def2. Writes only to $RUN.
# Read robots.txt and the terms of press.co.burlington.nj.us under its host lock before the first run.
set -euo pipefail
HERE=$(cd "$(dirname "$0")/../../../_shared/mortgage-cli-test" && pwd)
CS=${CS:-$HOME/oracle-jobs/tx/wt/cs-mortgage}
CS_COUNTY=${CS_COUNTY:?county-scripts checkout of scripts/mortgage-fetch-nj-2}
RUN=${RUN:-$(mktemp -d)}
HOST=press.co.burlington.nj.us
LOCK=$HOME/oracle-jobs/tx/work/locks/$HOST.lock
lockf -k "$LOCK" node "$HERE/host.mjs" list --handler "$CS_COUNTY/burlington-nj/handler.js" --host $HOST --from ${FROM:-2026-12-09} --to ${TO:-2026-12-09} --types MTG --out "$RUN"
lockf -k "$LOCK" node "$HERE/host.mjs" fetch --handler "$CS_COUNTY/burlington-nj/handler.js" --host $HOST --rows "$RUN/rows.json" --take 3 --out "$RUN"
node "$HERE/prepare.mjs" --run "$RUN" --package "$CS/dist/mortgage/handler.js" --fips 34005 --source-url https://$HOST/ --seed county --county-handler "$CS_COUNTY/burlington-nj/handler.js"
PRE238=${PRE238:-} "$HERE/pipeline.sh" "$RUN" "$CS/dist/mortgage.zip" || true
echo "run dir: $RUN"
