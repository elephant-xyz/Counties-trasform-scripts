#!/bin/sh
# Test this county's permit sources end to end: download 3 permits with the county-scripts prepare script through the
# local test host, then build the Property Improvement group per permit (Transform v2 handler) and validate, hash and
# validate the CAR. Nothing is uploaded.
#   COUNTY_SCRIPTS  a checkout of the county-scripts branch that carries the script (read only):
#   davidson-tn-nashville-permit-applications-arcgis: davidson-tn/permit/davidson-tn-nashville-permit-applications-arcgis.js on county-scripts branch scripts/lane-2-permit-1 (PR 107)
#   davidson-tn-nashville-permits-issued-arcgis: davidson-tn/permit/davidson-tn-nashville-permits-issued-arcgis.js on county-scripts branch scripts/lane-2-permit-1 (PR 107)
#   davidson-tn-nashville-trade-permits-arcgis: davidson-tn/permit/davidson-tn-nashville-trade-permits-arcgis.js on county-scripts branch scripts/lane-2-permit-1 (PR 107)
#   ELEPHANT_CLI    Elephant CLI 2 (build 230def2); ELEPHANT_SCHEMA_CACHE_DIR + PERMIT_PIN_SCHEMAS=1 pin the lexicon
#   OUT             work directory (default ./permit-test)
#   KEYS            sources to run (default: all of this county's tested sources)
set -eu
here=$(cd "$(dirname "$0")/.." && pwd)
repo=$(cd "$here/../.." && pwd)
: "${COUNTY_SCRIPTS:?checkout of the county-scripts branch named above}"
OUT=${OUT:-./permit-test}
for key in ${KEYS:-davidson-tn-nashville-permit-applications-arcgis davidson-tn-nashville-permits-issued-arcgis davidson-tn-nashville-trade-permits-arcgis}; do
  script=$(node -e 'const c=require(process.argv[1]); console.log(c.script.split(" ")[1])' "$here/$key.config.json")
  node "$repo/_shared/permit-common/test-host.mjs" "$COUNTY_SCRIPTS/$script" "$OUT/$key/prep" > "$OUT/$key.prep.json"
  node "$repo/_shared/permit-common/pipeline.mjs" davidson-tn "$key" "$OUT/$key/prep" "$OUT/$key/run"
done
