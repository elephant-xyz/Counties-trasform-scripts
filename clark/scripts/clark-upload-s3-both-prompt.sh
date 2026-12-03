#!/bin/zsh
# Prompt for Filebase keys (never echoed), then S3 CAR-import the archive CAR and the self-contained tables CAR,
# then read both roots back (clark-tables-s3-upload.sh). Multipart upload with retries.
set -euo pipefail
read -s "FILEBASE_ACCESS_KEY?Filebase access key: "; echo; read -s "FILEBASE_SECRET_KEY?Filebase secret key: "; echo
export FILEBASE_ACCESS_KEY FILEBASE_SECRET_KEY FILEBASE_BUCKET=elephant-oracle-county-repair
P=$HOME/oracle-runtime/data/publish/clark/out/clark-property_improvement
ROOT=$(python3 -I -c 'import json,sys; print(json.load(open(sys.argv[1]))["car"]["root"])' "$P-hash.json")
KEY="clark-nv-property_improvement-$ROOT.car"
echo "[$(TZ=America/Los_Angeles date +%H:%M) PT] S3 CAR import archive $(du -h "$P.car" | cut -f1) root $ROOT"
AWS_ACCESS_KEY_ID=$FILEBASE_ACCESS_KEY AWS_SECRET_ACCESS_KEY=$FILEBASE_SECRET_KEY AWS_DEFAULT_REGION=us-east-1 AWS_MAX_ATTEMPTS=10 \
  aws --endpoint-url https://s3.filebase.com s3 cp "$P.car" "s3://$FILEBASE_BUCKET/$KEY" --metadata import=car --only-show-errors
printf '{"method":"filebase-s3-import-car","bucket":"%s","key":"%s","root":"%s","uploadedAt":"%s"}\n' "$FILEBASE_BUCKET" "$KEY" "$ROOT" "$(date -u +%FT%TZ)" > "$P-upload.json"
echo "[$(TZ=America/Los_Angeles date +%H:%M) PT] archive uploaded; tables next"
AWS_MAX_ATTEMPTS=10 bash $HOME/oracle-runtime/scripts/clark-tables-s3-upload.sh || python3 -I $HOME/oracle-runtime/scripts/clark-readback.py
