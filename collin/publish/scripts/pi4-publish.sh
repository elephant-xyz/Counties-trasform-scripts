#!/bin/bash
# v4 property_improvement upload sequence. Build outputs live on the shared Mac Studio (~/collin-pi4/publish)
# and are streamed over SSH; Filebase credentials stay on this Mac (~/.collin-filebase.env) and are never printed.
# Usage: pi4-publish.sh <archive-root> <tables-root> ; PARTS read from the studio's tables-export.json
set -u
cd "$(dirname "$0")/.."
H=${STUDIO_HOST:?set STUDIO_HOST=user@host of the US build machine}
RD=collin-pi4/publish
V=property_improvement-v4
CAR=collin-property_improvement-v4.car
TCAR=collin-property_improvement-v4-tables-full.car
ROOT=$1; TROOT=$2
GW=https://ipfs.filebase.io
API=https://rpc.filebase.io
r() { ssh -o BatchMode=yes $H "$@"; }
PARTS=$(r "python3 -I collin-pi4/bin/tables-parts.py $RD/$V/tables/tables.car")
set -a; . "$HOME/.collin-filebase.env"; set +a
TOKEN=$(printf %s "$FILEBASE_ACCESS_KEY:$FILEBASE_SECRET_KEY:$FILEBASE_BUCKET" | base64 | tr -d '\n')
rpc() { curl -sS -X POST -H "Authorization: Bearer $TOKEN" "$@"; }
s3stream() { # key remote-file
  ( export AWS_ACCESS_KEY_ID="$FILEBASE_ACCESS_KEY" AWS_SECRET_ACCESS_KEY="$FILEBASE_SECRET_KEY" AWS_DEFAULT_REGION="${FILEBASE_REGION:-us-east-1}"
    r cat "$2" | aws s3 cp - "s3://$FILEBASE_BUCKET/$1" --endpoint-url "${FILEBASE_ENDPOINT:-https://s3.filebase.com}" --metadata import=car \
      --expected-size $(r stat -f %z "$2") --only-show-errors 2>&1 | grep -v -i "secret\|AccessKey"
    aws s3api head-object --bucket "$FILEBASE_BUCKET" --endpoint-url "${FILEBASE_ENDPOINT:-https://s3.filebase.com}" --key "$1" --query Metadata 2>&1 | grep -v -i "secret\|AccessKey" )
}
step() { echo; echo "== $1 $(date -u +%FT%TZ)"; }
echo "parts:"; echo "$PARTS"

step "A archive CAR via S3 import=car"
s3stream "import/TX-collin-property_improvement-$ROOT.car" "$RD/$CAR"

step "B add table parts (expect CIDs to match)"
while read -r p; do t=${p%%=*}; c=${p#*=}
  r cat "$RD/$V/tables/$t/part-00000.parquet" | python3 -I scripts/readd-part-stdin.py "$t" "$c"
done <<< "$PARTS"

step "C part CARs from gateway (on the studio)"
r "mkdir -p $RD/$V/parts-export"
while read -r p; do cid=${p#*=}
  r "for try in 1 2 3; do curl -sS -m 1800 -o $RD/$V/parts-export/$cid.car -w '$cid %{http_code} %{size_download}\n' '$GW/ipfs/$cid?format=car&dag-scope=all' && break; sleep 30; done"
done <<< "$PARTS"

step "D merge tables-full CAR (on the studio) and S3 import"
r "cd $RD && python3 -I ../bin/merge-cars.py $TCAR $V/tables/tables.car $CAR $V/parts-export/*.car" || { echo "merge failed"; exit 2; }
s3stream "import/TX-collin-property_improvement-tables-full-$TROOT.car" "$RD/$TCAR"

step "E add archive CAR as one plain file"
CARCID=$(r cat "$RD/$CAR" | rpc -F "file=@-;filename=$CAR" "$API/api/v0/add?pin=true&cid-version=1&raw-leaves=true&chunker=size-262144" | tail -n1 | python3 -I -c "import json,sys;print(json.loads(sys.stdin.read())['Hash'])")
echo "car file cid: $CARCID"
echo "$CARCID" > $V-car-file-cid.txt
for t in 1 2 3 4 5; do
  if [ "$(curl -sS -m 600 -r 0-65535 "$GW/ipfs/$CARCID" | shasum | cut -c1-40)" = "$(r head -c 65536 "$RD/$CAR" | shasum | cut -c1-40)" ]; then echo "car $CARCID read back"; break; fi
  echo "readback try $t failed"; sleep 60
done

step "F pins"
for c in $ROOT $TROOT $CARCID; do echo "$c: $(rpc "$API/api/v0/pin/ls?arg=$c&type=recursive" | head -c 300)"; done
step "done"
