#!/bin/bash
# Upload one CAR to Filebase through its S3 endpoint with import=car (the path Atlas itself uses).
# Usage: s3upload.sh <name> <car-file> <object-key>. Keys come from .env.filebase and are never printed.
set -uo pipefail
NAME=$1; CAR=$2; KEY=$3
OUT=${WAKE_WORK_DIR}/upload; mkdir -p "$OUT"
set -a; . "${FILEBASE_ENV_FILE}"; set +a
export AWS_ACCESS_KEY_ID="$FILEBASE_ACCESS_KEY" AWS_SECRET_ACCESS_KEY="$FILEBASE_SECRET_KEY" AWS_DEFAULT_REGION=us-east-1 AWS_PAGER=""
unset AWS_PROFILE; export AWS_CONFIG_FILE=${WAKE_WORK_DIR}/upload/aws-s3.config
caffeinate -dims -w $$ &
echo "== $NAME s3 start $(date -u +%FT%TZ) key=$KEY size=$(stat -f%z "$CAR")"
aws s3 cp "$CAR" "s3://$FILEBASE_BUCKET/$KEY" --endpoint-url https://s3.filebase.com --metadata import=car --only-show-errors --cli-read-timeout 900 --cli-connect-timeout 60
rc=$?; echo "== $NAME s3 exit $rc $(date -u +%FT%TZ)"
[ $rc -eq 0 ] || exit 1
aws s3api head-object --bucket "$FILEBASE_BUCKET" --key "$KEY" --endpoint-url https://s3.filebase.com --output json > "$OUT/$NAME.head.json"
python3 -I -c "import json,sys;d=json.load(open(sys.argv[1]));m=d.get('Metadata',{});print('== '+sys.argv[2]+' metadata',json.dumps(m),'size',d.get('ContentLength'))" "$OUT/$NAME.head.json" "$NAME"
