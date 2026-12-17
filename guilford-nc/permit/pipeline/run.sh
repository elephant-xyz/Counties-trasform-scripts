#!/bin/sh
# Test this county's permit sources end to end: download 3 permits with the county-scripts prepare script through the
# P2 test host (_shared/permit-p2-host), then build the Property Improvement group per permit (Transform v2 handler) and
# validate, hash and validate the CAR (_shared/permit-common/pipeline.mjs). Nothing is uploaded.
#   COUNTY_SCRIPTS  a checkout of the county-scripts branch that carries the script (read only):
#   guilford-nc-county-energov: guilford-nc/permit/guilford-nc-county-energov.js on county-scripts branch scripts/lane-3-permit-1 (PR 104)
#   guilford-nc-greensboro-arcgis: guilford-nc/permit/guilford-nc-greensboro-arcgis.js on county-scripts branch scripts/p2-fix-greensboro-numeric-id (PR 115)
#   ELEPHANT_CLI    Elephant CLI 2 (build 230def2); ELEPHANT_SCHEMA_CACHE_DIR + PERMIT_PIN_SCHEMAS=1 pin the lexicon
#   OUT (./permit-test), LOCKS, TO (list windows end; the test used TO=2026-12-09)
set -eu
here=$(cd "$(dirname "$0")/.." && pwd)
repo=$(cd "$here/../.." && pwd)
run() { key=$1; shift; case " ${KEYS:-$key} " in *" $key "*) sh "$repo/_shared/permit-p2-host/run-source.sh" guilford-nc "$key" "$@" ;; esac; }
run guilford-nc-county-energov --page-size 50
run guilford-nc-greensboro-arcgis
