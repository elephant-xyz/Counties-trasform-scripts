#!/bin/sh
# Full rehearsal on the data downloaded so far: build every parcel and validate every parcel. Output is deleted afterwards.
# Usage: sh pipeline/rehearsal.sh <work dir>
C=$(cd "$(dirname "$0")/.." && pwd)  # this county folder of the scripts repository
cd "$1"
R=full-v3-rehearsal; rm -rf $R; mkdir -p $R
echo "$(date '+%H:%M:%S') convert" >> $R/r.log
python3 $C/transform/issuer_permits.py . > $R/issuer.log 2>&1 && cp full-v3/issuer_additions.ndjson $R/additions.ndjson
echo "$(date '+%H:%M:%S') build" >> $R/r.log
BUILD=$R ISSUER_ADDITIONS=$R/additions.ndjson python3 $C/transform/permits_transform.py . full > $R/transform.log 2>&1
echo "$(date '+%H:%M:%S') validate" >> $R/r.log
${ELEPHANT_CLI:-elephant-cli} validate $R/output --output-csv $R/validate-errors.csv > $R/validate.log 2>&1
echo "$(date '+%H:%M:%S') done: $(tail -1 $R/validate.log)" >> $R/r.log
rm -rf $R/output
