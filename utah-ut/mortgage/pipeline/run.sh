#!/bin/bash
# utah-ut mortgage CLI test: list one window, fetch 3, OCR, prepare, transform/validate/package.
# Needs: county-scripts scripts/mortgage-utah-ut-1 checked out at $CS_COUNTY, the mortgage package built at $CS
# (npm ci --ignore-scripts && npm run build), elephant-cli 230def2. Writes only to $RUN.
# Two hosts: the index (www.utahcounty.gov) and the images (bmiwebdocs.utahcounty.gov, --also-host).
# Read robots.txt and the terms of both under their host locks before the first run.
set -euo pipefail
HERE=$(cd "$(dirname "$0")/../../../_shared/mortgage-cli-test" && pwd)
CS=${CS:-$HOME/oracle-jobs/tx/wt/cs-mortgage}
CS_COUNTY=${CS_COUNTY:?county-scripts checkout of scripts/mortgage-utah-ut-1}
RUN=${RUN:-$(mktemp -d)}
HOST=www.utahcounty.gov
IMG=bmiwebdocs.utahcounty.gov
LOCKS=$HOME/oracle-jobs/tx/work/locks
H="$CS_COUNTY/utah-ut/handler.js"
lockf -k "$LOCKS/$HOST.lock" node "$HERE/host.mjs" list --handler "$H" --host $HOST --from ${FROM:-2026-12-09} --to ${TO:-2026-12-09} --types "D TR" --county utah-ut --out "$RUN"
lockf -k "$LOCKS/$HOST.lock" lockf -k "$LOCKS/$IMG.lock" node "$HERE/host.mjs" fetch --handler "$H" --host $HOST --also-host $IMG --rows "$RUN/rows.json" --take 3 --county utah-ut --out "$RUN"
node "$HERE/prepare.mjs" --run "$RUN" --package "$CS/dist/mortgage/handler.js" --fips 49049 --source-url https://$IMG/BMIWeb/ --seed county --county-handler "$H"
PRE238=${PRE238:-} "$HERE/pipeline.sh" "$RUN" "$CS/dist/mortgage.zip" || true
echo "run dir: $RUN"
