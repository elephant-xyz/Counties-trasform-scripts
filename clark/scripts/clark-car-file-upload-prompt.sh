#!/bin/zsh
# Upload the archive CAR as a plain file (no import=car) so Atlas validate/publish fetch it in one request
# (entry field `car`). Writes <P>-car-file.json with the file CID Filebase reports.
set -euo pipefail
read -s "FILEBASE_ACCESS_KEY?Filebase access key: "; echo; read -s "FILEBASE_SECRET_KEY?Filebase secret key: "; echo
P=$HOME/oracle-runtime/data/publish/clark/out/clark-property_improvement; B=elephant-oracle-county-repair
ROOT=$(python3 -I -c 'import json,sys; print(json.load(open(sys.argv[1]))["car"]["root"])' "$P-hash.json")
KEY="car/NV-clark-property_improvement-$ROOT.car"
export AWS_ACCESS_KEY_ID=$FILEBASE_ACCESS_KEY AWS_SECRET_ACCESS_KEY=$FILEBASE_SECRET_KEY AWS_DEFAULT_REGION=us-east-1 AWS_MAX_ATTEMPTS=10
echo "[$(TZ=America/Los_Angeles date +%H:%M) PT] plain-file upload $(du -h "$P.car" | cut -f1) -> s3://$B/$KEY"
aws --endpoint-url https://s3.filebase.com s3 cp "$P.car" "s3://$B/$KEY" --only-show-errors
CID=$(aws --endpoint-url https://s3.filebase.com s3api head-object --bucket $B --key "$KEY" --query 'Metadata.cid' --output text)
echo "file cid: $CID"
[[ "$CID" == bafy* ]] || { echo "STOP: no file cid" >&2; exit 1; }
printf '{"key":"%s","root":"%s","carFileCid":"%s"}\n' "$KEY" "$ROOT" "$CID" > "$P-car-file.json"
code=$(curl -s -o /dev/null -w '%{http_code}' -r 0-1023 -m 120 "https://ipfs.filebase.io/ipfs/$CID"); echo "gateway range read: HTTP $code"
echo "DONE"
