#!/bin/sh
# Build permits v5 (publish 2c) locally: live permits v3 content (as in v4) + County old-site permits fetched so far.
# Converts the saved old-site pages, builds per-parcel files, validates every parcel, hashes, checks the CAR, exports tables.
# Stops at the first failed check. Usage: sh pipeline/build_permits.sh <work dir>. Settings: PERMITS_BUILD, ATLAS_PAGE, ELEPHANT_CLI,
# PYTHON, LEGACY_ADDITIONS (reuse converted old-site permits instead of converting again), EXTRA_ADDITIONS (more
# comma-separated {strap, rid, record} files, e.g. the Accela 2b additions from transform/accela_2b_permits.py)
set -e
C=$(cd "$(dirname "$0")/.." && pwd)  # this county folder of the scripts repository
cd "$1"
CLI=${ELEPHANT_CLI:-elephant-cli}
PY=${PYTHON:-python3}
B=${PERMITS_BUILD:-full-v5}
log() { echo "$(date '+%H:%M:%S') $*" >> $B/build.log; }
mkdir -p $B
rm -rf $B/output $B/pack $B/tables
if [ -n "$LEGACY_ADDITIONS" ]; then
  LEG=$LEGACY_ADDITIONS; log "reuse old-site permits $LEG"
else
  LEG=$B/legacy_additions.ndjson; log "convert old-site permits"; $PY $C/transform/county_legacy_permits.py . raw/county_legacy/all_permits.txt $B > $B/legacy.log 2>&1
fi
log "build parcels"; BUILD=$B ISSUER_ADDITIONS=full-v3/issuer_additions.ndjson,$LEG${EXTRA_ADDITIONS:+,$EXTRA_ADDITIONS} $PY $C/transform/permits_transform.py . full > $B/transform.log 2>&1
grep -q '"duplicate_request_identifiers": 0' $B/transform.log || { log "STOP duplicate ids"; exit 1; }
log "validate"; $CLI validate $B/output --output-csv $B/validate-errors.csv > $B/validate.log 2>&1 || true
tail -1 $B/validate.log | grep -q 'failed: 0' || { log "STOP validation: $(tail -1 $B/validate.log)"; exit 1; }
mkdir -p $B/pack
log "hash"; $CLI hash $B/output --output-zip $B/pack/hashed --output-csv $B/pack/hash.csv --output-car $B/pack/hillsborough-property_improvement.car > $B/pack/hash.log 2>&1
grep -q 'failed: 0' $B/pack/hash.log || { log "STOP hash"; exit 1; }
log "validate CAR"; $CLI validate $B/pack/hillsborough-property_improvement.car --output-csv $B/pack/car-errors.csv > $B/pack/car-validate.log 2>&1 || true
grep -q 'integrity errors:       0' $B/pack/car-validate.log || { log "STOP CAR"; exit 1; }
log "export tables"; cp ${ATLAS_PAGE:-atlas-page-v4.json} $B/page.json
$CLI export-tables $B/pack/hillsborough-property_improvement.car --output $B/tables --output-json $B/pack/tables-export.json --atlas-page $B/page.json --county hillsborough --state FL --fips 12057 > $B/pack/export.log 2>&1
grep -q 'Tables written' $B/pack/export.log || { log "STOP export"; exit 1; }
log "BUILD OK"
