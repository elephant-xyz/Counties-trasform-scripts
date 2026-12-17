#!/bin/bash
# surry-nc mortgage CLI test: list one window, fetch 3, OCR, prepare, transform/validate/package.
# Needs: county-scripts scripts/mortgage-fetch-nc-2 checked out at $CS_COUNTY, the mortgage package built at $CS
# (npm ci --ignore-scripts && npm run build), elephant-cli 230def2. Writes only to $RUN.
# Read robots.txt and the terms of rod.co.surry.nc.us under its host lock before the first run.
set -euo pipefail
HERE=$(cd "$(dirname "$0")/../../../_shared/mortgage-cli-test" && pwd)
CS=${CS:-$HOME/oracle-jobs/tx/wt/cs-mortgage}
CS_COUNTY=${CS_COUNTY:?county-scripts checkout of scripts/mortgage-fetch-nc-2}
RUN=${RUN:-$(mktemp -d)}
HOST=rod.co.surry.nc.us
LOCK=$HOME/oracle-jobs/tx/work/locks/$HOST.lock
lockf -k "$LOCK" node "$HERE/host.mjs" list --handler "$CS_COUNTY/surry-nc/handler.js" --host $HOST --from ${FROM:-2026-12-09} --to ${TO:-2026-12-09} --types DT --out "$RUN"
lockf -k "$LOCK" node "$HERE/host.mjs" fetch --handler "$CS_COUNTY/surry-nc/handler.js" --host $HOST --rows "$RUN/rows.json" --take 3 --out "$RUN"
node "$HERE/prepare.mjs" --run "$RUN" --package "$CS/dist/mortgage/handler.js" --fips 37171 --source-url http://$HOST/ 
PRE238=${PRE238:-} "$HERE/pipeline.sh" "$RUN" "$CS/dist/mortgage.zip" || true
echo "run dir: $RUN"
