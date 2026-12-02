#!/bin/bash
# One upload wave on a temporary upload VM (usage: WAVE=wave9 vm_upload_wave.sh): Filebase keys from Secrets Manager (never printed), CARs from the
# transfer bucket, then Filebase S3 CAR import (metadata import=car) and head-object until a cid.
# Runs detached; progress in $W/upload.log. Settings: TRANSFER_BUCKET, FILEBASE_BUCKET,
# FILEBASE_ACCESS_SECRET_ID, FILEBASE_SECRET_SECRET_ID (Secrets Manager ids), optional SECRETS_REGION.
set -u
WAVE=${WAVE:?set WAVE, e.g. wave9}; W=${WORK_ROOT:-$HOME}/$WAVE; mkdir -p $W; cd $W
exec >> $W/upload.log 2>&1
echo "BEGIN $(date -u +%FT%TZ)"
command -v aws >/dev/null || snap install aws-cli --classic
export PATH=/snap/bin:$PATH
umask 077
get() { aws secretsmanager get-secret-value --region "${SECRETS_REGION:-us-east-2}" --secret-id "$1" --query SecretString --output text; }
FA=$(get "${FILEBASE_ACCESS_SECRET_ID:?}") || { echo "secret read failed"; exit 1; }
FS=$(get "${FILEBASE_SECRET_SECRET_ID:?}") || { echo "secret read failed"; exit 1; }
case "$FA$FS" in *"{"*) echo "secret is JSON, not a single value; stopping"; exit 1;; esac
B=s3://${TRANSFER_BUCKET:?}/$WAVE
for f in dallas-property_improvement-tables-full.car dallas-property_improvement.car; do
  [ -s $W/$f ] || aws s3 cp $B/$f $W/$f --only-show-errors --region us-east-1 || { echo "transfer download failed $f"; exit 1; }
  echo "DOWNLOADED $f $(stat -c %s $W/$f) bytes"
done
export AWS_ACCESS_KEY_ID=$FA AWS_SECRET_ACCESS_KEY=$FS AWS_DEFAULT_REGION=us-east-1
unset FA FS AWS_SESSION_TOKEN
export AWS_CONFIG_FILE=$W/fb.cfg AWS_SHARED_CREDENTIALS_FILE=/dev/null AWS_MAX_ATTEMPTS=10 AWS_RETRY_MODE=adaptive
printf '[default]\ns3 =\n  multipart_chunksize = 64MB\n  max_concurrent_requests = 8\n' > $AWS_CONFIG_FILE
EP=https://s3.filebase.com; FB=${FILEBASE_BUCKET:?}
# archive first: the tables root links to the archive root (county_root), and Filebase refuses a CAR
# whose DAG has a block it does not hold yet ("missing blocks its DAG requires")
# combined tables CAR = tables CAR (header root = tables root) + every block section of the archive CAR
W=$W python3 -I - <<'PY'
import os
W = os.environ['W']
import shutil
def varint(f):
    n=sh=k=0
    while True:
        b=f.read(1)[0]; k+=1; n|=(b&0x7f)<<sh
        if not b&0x80: return n,k
        sh+=7
with open(W + '/combined.car','wb') as out:
    with open(W + '/dallas-property_improvement-tables-full.car','rb') as t: shutil.copyfileobj(t,out,1<<24)
    with open(W + '/dallas-property_improvement.car','rb') as a:
        hl,k=varint(a); a.seek(k+hl); shutil.copyfileobj(a,out,1<<24)
PY
echo "COMBINED $(stat -c %s $W/combined.car) bytes"
for pair in "dallas-property_improvement.car dallas-tx/dallas-property_improvement-$WAVE.car" \
            "combined.car dallas-tx/dallas-property_improvement-$WAVE-tables-full.car"; do
  set -- $pair; src=$1; key=$2; ok=0
  for a in 1 2 3; do
    echo "START $key attempt=$a $(date -u +%FT%TZ)"
    if aws s3 cp "$W/$src" "s3://$FB/$key" --endpoint-url $EP --metadata import=car --only-show-errors; then
      echo "UPLOADED $key $(date -u +%FT%TZ)"
      for w in $(seq 1 90); do
        m=$(aws s3api head-object --bucket $FB --key "$key" --endpoint-url $EP --query Metadata --output json 2>&1)
        echo "$m" | grep -q '"cid"\|"Cid"' && break; sleep 20
      done
      echo "META $key $(echo "$m" | tr -d '\n ')"; ok=1; break
    fi
    echo "FAILED $key attempt=$a $(date -u +%FT%TZ)"; sleep 60
  done
  [ $ok = 1 ] || { echo "STOP $key"; exit 1; }
done
echo "UPLOAD_DONE $WAVE $(date -u +%FT%TZ)"
