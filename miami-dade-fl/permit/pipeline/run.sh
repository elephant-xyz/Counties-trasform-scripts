#!/bin/sh
# Test this county's permit sources end to end: download 3 permits with the county-scripts prepare script through the
# P2 test host (_shared/permit-p2-host), then build the Property Improvement group per permit (Transform v2 handler) and
# validate, hash and validate the CAR (_shared/permit-common/pipeline.mjs). Nothing is uploaded.
#   COUNTY_SCRIPTS  a checkout of the county-scripts branch that carries the script (read only):
#   miami-dade-fl-county-arcgis-permit-data: miami-dade-fl/permit/miami-dade-fl-county-arcgis-permit-data.js on county-scripts branch scripts/lane-4-permit-1 (PR 102)
#   miami-dade-fl-county-gis-buildingpermit: miami-dade-fl/permit/miami-dade-fl-county-gis-buildingpermit.js on county-scripts branch scripts/lane-4-permit-1 (PR 102)
#   miami-dade-fl-hialeah-energov: miami-dade-fl/permit/miami-dade-fl-hialeah-energov.js on county-scripts branch scripts/lane-4-permit-2 (PR 103)
#   miami-dade-fl-miami-arcgis-ibuild: miami-dade-fl/permit/miami-dade-fl-miami-arcgis-ibuild.js on county-scripts branch scripts/lane-4-permit-1 (PR 102)
#   miami-dade-fl-miami-beach-energov: miami-dade-fl/permit/miami-dade-fl-miami-beach-energov.js on county-scripts branch scripts/r1-energov-tenantid-l4 (PR 147)
#   ELEPHANT_CLI    Elephant CLI 2 (build 230def2); ELEPHANT_SCHEMA_CACHE_DIR + PERMIT_PIN_SCHEMAS=1 pin the lexicon
#   OUT (./permit-test), LOCKS, TO (list windows end; the test used TO=2026-12-09)
set -eu
here=$(cd "$(dirname "$0")/.." && pwd)
repo=$(cd "$here/../.." && pwd)
run() { key=$1; shift; case " ${KEYS:-$key} " in *" $key "*) sh "$repo/_shared/permit-p2-host/run-source.sh" miami-dade-fl "$key" "$@" ;; esac; }
run miami-dade-fl-county-arcgis-permit-data
run miami-dade-fl-county-gis-buildingpermit
run miami-dade-fl-hialeah-energov --page-size 50
run miami-dade-fl-miami-arcgis-ibuild
run miami-dade-fl-miami-beach-energov --page-size 50
