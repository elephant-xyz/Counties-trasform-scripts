#!/bin/bash
# v3 property_improvement upload sequence (kit car-publication steps 5-6 + S3 tables-full import).
# Credentials are loaded only inside this process from ~/.collin-filebase.env and never printed.
set -u
cd "$(dirname "$0")/.."
V=property_improvement-v3
CAR=collin-property_improvement-v3.car
ROOT=baguqeeratobstfsw3kquj2wvfru2wdxrkhrln2ejitwcf2fu3k3um5vff52q
TROOT=baguqeeraxmpxqpoyvoz2movudf7u4lequhq7kyn53ecefbivglym62nabugq
PARTS="address=bafybeifwqqqrgdajpqmqfqsjlxh4j5zj4nr7gjxhgtnh5vpojb3heiimwi
address_has_parcel=bafybeihwgck5356fv2p7s3sdm3i3qfb3zuqabuklfj67ny27jwigx4zydq
parcel=bafybeifxqrh3wia2aruei5viumi2segoh5jvkemx3ovdbk5nrrqtngfqe4
properties=bafybeiehtdy5zho2qwxeoxvsh6ceatcejimtov2jxx47qz33x6fprfbl7i
property=bafybeibrmx3jmluj6stfvzvzyzomn2tcffi5q5m5eqtzvnlpvymt6frcgy
property_has_property_improvement=bafybeibjshjbm3nqmgxe3nvgoctbgorqwwn33hpjolakmxpzeeuh6hyeba
property_improvement=bafybeibalm7hd3glqrm3y25xn3kvqdvxhb4ft7de7qphw2hujmbuc6m7xq"
GW=https://ipfs.filebase.io
API=https://rpc.filebase.io
set -a; . "$HOME/.collin-filebase.env"; set +a
TOKEN=$(printf %s "$FILEBASE_ACCESS_KEY:$FILEBASE_SECRET_KEY:$FILEBASE_BUCKET" | base64 | tr -d '\n')
rpc() { curl -sS -X POST -H "Authorization: Bearer $TOKEN" "$@"; }
s3put() { # key file
  ( export AWS_ACCESS_KEY_ID="$FILEBASE_ACCESS_KEY" AWS_SECRET_ACCESS_KEY="$FILEBASE_SECRET_KEY" AWS_DEFAULT_REGION="${FILEBASE_REGION:-us-east-1}"
    aws s3api put-object --bucket "$FILEBASE_BUCKET" --endpoint-url "${FILEBASE_ENDPOINT:-https://s3.filebase.com}" --key "$1" --body "$2" \
      --metadata import=car --cli-read-timeout 0 --cli-connect-timeout 60 2>&1 | grep -v -i "secret\|AccessKey"
    aws s3api head-object --bucket "$FILEBASE_BUCKET" --endpoint-url "${FILEBASE_ENDPOINT:-https://s3.filebase.com}" --key "$1" --query Metadata 2>&1 | grep -v -i "secret\|AccessKey" )
}
step() { echo; echo "== $1 $(date -u +%FT%TZ)"; }

step "A archive CAR via S3 import=car"
s3put "import/TX-collin-property_improvement-$ROOT.car" "$CAR"

step "B add table parts (expect CIDs to match)"
args=(); while read -r p; do args+=("$p"); done <<< "$PARTS"
python3 -I scripts/readd-parts.py $V/tables "${args[@]}"

step "C part CARs from gateway"
mkdir -p $V/parts-export
while read -r p; do cid=${p#*=}
  for try in 1 2 3; do
    curl -sS -m 1800 -o "$V/parts-export/$cid.car" -w "$cid %{http_code} %{size_download}\n" "$GW/ipfs/$cid?format=car&dag-scope=all" && break; sleep 30
  done
done <<< "$PARTS"

step "D merge tables-full CAR and S3 import"
python3 -I scripts/merge-cars.py collin-property_improvement-v3-tables-full.car $V/tables/tables.car "$CAR" $V/parts-export/*.car || { echo "merge failed"; exit 2; }
s3put "import/TX-collin-property_improvement-tables-full-$TROOT.car" collin-property_improvement-v3-tables-full.car

step "E add archive CAR as one plain file"
CARCID=$(rpc -F "file=@$CAR" "$API/api/v0/add?pin=true&cid-version=1&raw-leaves=true&chunker=size-262144" | tail -n1 | python3 -I -c "import json,sys;print(json.loads(sys.stdin.read())['Hash'])")
echo "car file cid: $CARCID"
echo "$CARCID" > $V/car-file-cid.txt
for t in 1 2 3 4 5; do
  if curl -sS -m 600 -r 0-65535 "$GW/ipfs/$CARCID" | cmp -s - <(head -c 65536 "$CAR"); then echo "car $CARCID read back"; break; fi
  echo "readback try $t failed"; sleep 60
done

step "F pins"
for c in $ROOT $TROOT $CARCID; do echo "$c: $(rpc "$API/api/v0/pin/ls?arg=$c&type=recursive" | head -c 300)"; done
step "done"
