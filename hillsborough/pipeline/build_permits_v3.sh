#!/bin/sh
# Build permits v3 locally: convert issuer permits, build per-parcel files, validate every parcel, hash, check CAR, export tables.
# Stops at the first failed check. Usage: sh pipeline/build_permits_v3.sh <work dir>
set -e
C=$(cd "$(dirname "$0")/.." && pwd)  # this county folder of the scripts repository
cd "$1"
CLI=${ELEPHANT_CLI:-elephant-cli}
B=full-v3
log() { echo "$(date '+%H:%M:%S') $*" >> $B/build.log; }
mkdir -p $B
rm -rf $B/output $B/pack $B/tables
log "convert issuer permits"; python3 $C/transform/issuer_permits.py . > $B/issuer.log 2>&1
log "build parcels"; BUILD=$B ISSUER_ADDITIONS=$B/issuer_additions.ndjson python3 $C/transform/permits_transform.py . full > $B/transform.log 2>&1
grep -q '"duplicate_request_identifiers": 0' $B/transform.log || { log "STOP duplicate ids"; exit 1; }
log "validate"; $CLI validate $B/output --output-csv $B/validate-errors.csv > $B/validate.log 2>&1 || true
tail -1 $B/validate.log | grep -q 'failed: 0' || { log "STOP validation: $(tail -1 $B/validate.log)"; exit 1; }
mkdir -p $B/pack
log "hash"; $CLI hash $B/output --output-zip $B/pack/hashed --output-csv $B/pack/hash.csv --output-car $B/pack/hillsborough-property_improvement.car > $B/pack/hash.log 2>&1
grep -q 'failed: 0' $B/pack/hash.log || { log "STOP hash"; exit 1; }
log "validate CAR"; $CLI validate $B/pack/hillsborough-property_improvement.car --output-csv $B/pack/car-errors.csv > $B/pack/car-validate.log 2>&1 || true
grep -q 'integrity errors:       0' $B/pack/car-validate.log || { log "STOP CAR"; exit 1; }
log "export tables"; cp atlas-page/counties/FL/hillsborough.json $B/page.json
$CLI export-tables $B/pack/hillsborough-property_improvement.car --output $B/tables --output-json $B/pack/tables-export.json --atlas-page $B/page.json --county hillsborough --state FL --fips 12057 > $B/pack/export.log 2>&1
grep -q 'Tables written' $B/pack/export.log || { log "STOP export"; exit 1; }
log "BUILD OK"
