#!/bin/sh
# Test this county's permit sources end to end: download 3 permits with the county-scripts prepare script through the
# P2 test host (_shared/permit-p2-host), then build the Property Improvement group per permit (Transform v2 handler) and
# validate, hash and validate the CAR (_shared/permit-common/pipeline.mjs). Nothing is uploaded.
#   COUNTY_SCRIPTS  a checkout of the county-scripts branch that carries the script (read only):
#   beaufort-sc-bluffton-arcgis: beaufort-sc/permit/beaufort-sc-bluffton-arcgis.js on county-scripts branch scripts/lane-4-permit-1 (PR 102)
#   beaufort-sc-county-energov: beaufort-sc/permit/beaufort-sc-county-energov.js on county-scripts branch scripts/lane-4-permit-2 (PR 103)
#   beaufort-sc-hilton-head-energov: beaufort-sc/permit/beaufort-sc-hilton-head-energov.js on county-scripts branch scripts/lane-4-permit-2 (PR 103)
#   ELEPHANT_CLI    Elephant CLI 2 (build 230def2); ELEPHANT_SCHEMA_CACHE_DIR + PERMIT_PIN_SCHEMAS=1 pin the lexicon
#   OUT (./permit-test), LOCKS, TO (list windows end; the test used TO=2026-12-09)
set -eu
here=$(cd "$(dirname "$0")/.." && pwd)
repo=$(cd "$here/../.." && pwd)
run() { key=$1; shift; case " ${KEYS:-$key} " in *" $key "*) sh "$repo/_shared/permit-p2-host/run-source.sh" beaufort-sc "$key" "$@" ;; esac; }
run beaufort-sc-bluffton-arcgis
run beaufort-sc-county-energov --page-size 50
run beaufort-sc-hilton-head-energov --page-size 50
