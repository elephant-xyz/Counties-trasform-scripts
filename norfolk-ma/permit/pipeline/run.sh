#!/bin/sh
# Test this county's permit sources end to end: download 3 permits with the county-scripts prepare script through the
# P2 test host (_shared/permit-p2-host), then build the Property Improvement group per permit (Transform v2 handler) and
# validate, hash and validate the CAR (_shared/permit-common/pipeline.mjs). Nothing is uploaded.
#   COUNTY_SCRIPTS  a checkout of the county-scripts branch that carries the script (read only):
#   norfolk-ma-braintree-permiteyes: norfolk-ma/permit/norfolk-ma-braintree-permiteyes.js on county-scripts branch scripts/lane-3-permit-1 (PR 104)
#   norfolk-ma-foxborough-permiteyes: norfolk-ma/permit/norfolk-ma-foxborough-permiteyes.js on county-scripts branch scripts/lane-3-permit-1 (PR 104)
#   norfolk-ma-milton-permiteyes: norfolk-ma/permit/norfolk-ma-milton-permiteyes.js on county-scripts branch scripts/lane-3-permit-1 (PR 104)
#   norfolk-ma-randolph-permiteyes: norfolk-ma/permit/norfolk-ma-randolph-permiteyes.js on county-scripts branch scripts/lane-3-permit-1 (PR 104)
#   norfolk-ma-stoughton-permiteyes: norfolk-ma/permit/norfolk-ma-stoughton-permiteyes.js on county-scripts branch scripts/lane-3-permit-1 (PR 104)
#   ELEPHANT_CLI    Elephant CLI 2 (build 230def2); ELEPHANT_SCHEMA_CACHE_DIR + PERMIT_PIN_SCHEMAS=1 pin the lexicon
#   OUT (./permit-test), LOCKS, TO (list windows end; the test used TO=2026-12-09)
set -eu
here=$(cd "$(dirname "$0")/.." && pwd)
repo=$(cd "$here/../.." && pwd)
run() { key=$1; shift; case " ${KEYS:-$key} " in *" $key "*) sh "$repo/_shared/permit-p2-host/run-source.sh" norfolk-ma "$key" "$@" ;; esac; }
run norfolk-ma-braintree-permiteyes
run norfolk-ma-foxborough-permiteyes
run norfolk-ma-milton-permiteyes
run norfolk-ma-randolph-permiteyes
run norfolk-ma-stoughton-permiteyes
