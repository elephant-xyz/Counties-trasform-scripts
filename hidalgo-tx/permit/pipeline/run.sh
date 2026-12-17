#!/bin/sh
# Test this county's permit sources end to end: download 3 permits with the county-scripts prepare script through the
# P2 test host (_shared/permit-p2-host), then build the Property Improvement group per permit (Transform v2 handler) and
# validate, hash and validate the CAR (_shared/permit-common/pipeline.mjs). Nothing is uploaded.
#   COUNTY_SCRIPTS  a checkout of the county-scripts branch that carries the script (read only):
#   hidalgo-tx-edinburg-energov: hidalgo-tx/permit/hidalgo-tx-edinburg-energov.js on county-scripts branch scripts/lane-3-permit-1 (PR 104)
#   hidalgo-tx-mcallen-accela: hidalgo-tx/permit/hidalgo-tx-mcallen-accela.js on county-scripts branch scripts/lane-3-permit-1 (PR 104)
#   hidalgo-tx-weslaco-energov: hidalgo-tx/permit/hidalgo-tx-weslaco-energov.js on county-scripts branch scripts/lane-3-permit-1 (PR 104)
#   ELEPHANT_CLI    Elephant CLI 2 (build 230def2); ELEPHANT_SCHEMA_CACHE_DIR + PERMIT_PIN_SCHEMAS=1 pin the lexicon
#   OUT (./permit-test), LOCKS, TO (list windows end; the test used TO=2026-12-09)
set -eu
here=$(cd "$(dirname "$0")/.." && pwd)
repo=$(cd "$here/../.." && pwd)
run() { key=$1; shift; case " ${KEYS:-$key} " in *" $key "*) sh "$repo/_shared/permit-p2-host/run-source.sh" hidalgo-tx "$key" "$@" ;; esac; }
run hidalgo-tx-edinburg-energov --page-size 50
run hidalgo-tx-mcallen-accela
run hidalgo-tx-weslaco-energov --page-size 50
