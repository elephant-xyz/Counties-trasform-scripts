#!/bin/bash
# car-publication.md steps 1-4, Elephant CLI 2 build 94db3af (packed; no --linked)
set -u
cd "${GWINNETT_PUBLISH_DIR:?}"   # outputs (CAR, tables, CSVs) are written here
C=${ELEPHANT_CLI_V2:?set ELEPHANT_CLI_V2 to the Elephant CLI 2 binary (build 94db3af was used)}
county=gwinnett; state=GA; fips=13135; group=property_improvement
GROUP_DIR=${GWINNETT_GROUP_DIR:?}   # <runtime DATA_DIR>/groups/gwinnett/permits-20261201/property_improvement
ATLAS=${ATLAS_DIR:?}   # checkout of elephant-xyz/atlas
$C --version
echo "== 1 validate dir $(date -u +%FT%TZ)"; $C validate $GROUP_DIR --output-csv $county-$group-errors.csv; echo "exit $?"
[ "$(wc -l < $county-$group-errors.csv)" -le 1 ] || { echo "STOP: validation findings"; exit 1; }
echo "== 2 hash $(date -u +%FT%TZ)"; $C hash $GROUP_DIR --output-zip ./$county-$group-hashed --output-csv $county-$group-hash.csv --output-car $county-$group.car 2> hash.stderr || { echo "STOP hash"; tail -5 hash.stderr; exit 1; }
tail -3 hash.stderr
echo "== 3 validate car $(date -u +%FT%TZ)"; $C validate $county-$group.car --output-csv $county-$group-car-errors.csv || { echo "STOP validate car"; exit 1; }
echo "== 4 export-tables $(date -u +%FT%TZ)"; $C export-tables $county-$group.car --output ./$county-$group-tables --part-size 1g --output-json $county-$group-tables-export.json --atlas-page $ATLAS/counties/$state/$county.json --county $county --state $state --fips $fips || { echo "STOP export"; exit 1; }
echo "== done $(date -u +%FT%TZ)"
