#!/bin/zsh
# After `elephant-cli upload <car>`: archive pin check, add the CAR as one file + readback (car-publication step 6),
# then the tables (CLI upload; on Filebase's partial-CAR refusal, pipeline/publish/import-tables.mjs via S3 import=car).
# Credentials from the file named by FILEBASE_ENV_FILE; never printed.
set -u
VER=${VER:-permits-v7}
H=${0:A:h}; C=${H:h:h}; DATA_DIR=${DATA_DIR:?set DATA_DIR}
P=$DATA_DIR/publish/maricopa-az/${VER}/property_improvement; cd $P
set -a; . ${FILEBASE_ENV_FILE:?set FILEBASE_ENV_FILE}; set +a
CLI=${ELEPHANT_CLI:?set ELEPHANT_CLI}
API=https://rpc.filebase.io; GW=https://ipfs.filebase.io
TOKEN=$(printf %s "$FILEBASE_ACCESS_KEY:$FILEBASE_SECRET_KEY:$FILEBASE_BUCKET" | base64 | tr -d '\n')
HDR=$(mktemp); chmod 600 $HDR; printf 'Authorization: Bearer %s\n' "$TOKEN" > $HDR
rpc() { curl -sfS --http1.1 -X POST -H @$HDR "$@"; }
ROOT=$(python3 -c "import json;print(json.load(open('maricopa-property_improvement-upload.json'))['root'])")
TROOT=$(python3 -c "import json;print(json.load(open('export-tables.json'))['root'])")
echo "$(date -u +%FT%TZ) archive pin/ls"; rpc "$API/api/v0/pin/ls?arg=$ROOT&type=recursive" | tee pin-archive.json; echo
if [[ ! -s car-add.json ]]; then
  echo "$(date -u +%FT%TZ) car add"
  for i in 1 2 3; do rpc -F file=@maricopa-property_improvement.car "$API/api/v0/add?pin=true&cid-version=1&raw-leaves=true&chunker=size-262144" | tail -n1 > car-add.json && [[ -s car-add.json ]] && break; echo "car add try $i failed"; sleep 900; done
fi
CAR=$(python3 -c "import json;print(json.load(open('car-add.json'))['Hash'])"); echo "car=$CAR"
rpc "$API/api/v0/pin/ls?arg=$CAR&type=recursive" | tee pin-car.json; echo
curl -sfS -r 0-65535 "$GW/ipfs/$CAR" | cmp - <(head -c 65536 maricopa-property_improvement.car) && echo "car $CAR read back" | tee car-readback.txt
echo "$(date -u +%FT%TZ) tables upload (CLI)"
$CLI upload maricopa-property_improvement-tables --api $API --output-json maricopa-property_improvement-tables-upload.json > upload-tables.log 2>&1; rc=$?
tail -4 upload-tables.log
if (( rc != 0 )); then
  echo "$(date -u +%FT%TZ) CLI tables upload rc=$rc; pinning with import-tables.mjs (S3 import=car)"
  IMPORT_COUNTY=AZ/maricopa IMPORT_GROUP=property_improvement IMPORT_COUNTY_CAR=$P/maricopa-property_improvement.car \
    node $C/pipeline/publish/import-tables.mjs $P/maricopa-property_improvement-tables $ROOT $P/maricopa-property_improvement-tables-upload.json > import-tables.log 2>&1
  echo "import-tables rc=$?"; tail -3 import-tables.log
fi
rpc "$API/api/v0/pin/ls?arg=$TROOT&type=recursive" | tee pin-tables.json; echo
curl -sfS -o /dev/null -w "tables gateway HTTP %{http_code}\n" "$GW/ipfs/$TROOT?format=raw"
curl -sfS -o /dev/null -w "archive gateway HTTP %{http_code}\n" "$GW/ipfs/$ROOT?format=raw"
rm -f $HDR; echo DONE
