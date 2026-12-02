#!/bin/bash
# Filebase S3 CAR import now refuses a CAR with a link to a block outside it ("missing blocks its DAG
# requires"). The tables root links to the archive root (county_root), so upload one CAR: the tables CAR
# (header root = tables root) followed by every block section of the archive CAR (its header skipped).
set -u; export PATH=/snap/bin:$PATH; WAVE=${WAVE:?set WAVE}; W=${WORK_ROOT:-$HOME}/$WAVE; cd $W
exec >> $W/combined.log 2>&1
echo "BEGIN $(date -u +%FT%TZ)"
W=$W python3 -I - <<'PY'
import os
W = os.environ['W']
import shutil
def varint(f):
    n=sh=0; k=0
    while True:
        b=f.read(1)[0]; k+=1; n|=(b&0x7f)<<sh
        if not b&0x80: return n,k
        sh+=7
with open(W + '/combined.car','wb') as out:
    with open(W + '/dallas-property_improvement-tables-full.car','rb') as t: shutil.copyfileobj(t,out,1<<24)
    with open(W + '/dallas-property_improvement.car','rb') as a:
        hl,k=varint(a); a.seek(k+hl); shutil.copyfileobj(a,out,1<<24)
print('combined bytes', out.tell() if False else 'written')
PY
ls -l $W/combined.car
get() { aws secretsmanager get-secret-value --region "${SECRETS_REGION:-us-east-2}" --secret-id "$1" --query SecretString --output text; }
export AWS_ACCESS_KEY_ID=$(get "${FILEBASE_ACCESS_SECRET_ID:?}") AWS_SECRET_ACCESS_KEY=$(get "${FILEBASE_SECRET_SECRET_ID:?}") AWS_DEFAULT_REGION=us-east-1
unset AWS_SESSION_TOKEN; export AWS_CONFIG_FILE=$W/fb.cfg AWS_SHARED_CREDENTIALS_FILE=/dev/null AWS_MAX_ATTEMPTS=10 AWS_RETRY_MODE=adaptive
EP=https://s3.filebase.com; FB=${FILEBASE_BUCKET:?}; key=dallas-tx/dallas-property_improvement-$WAVE-tables-full.car
echo "START $key $(date -u +%FT%TZ)"
if aws s3 cp $W/combined.car s3://$FB/$key --endpoint-url $EP --metadata import=car 2>&1 | tr '\r' '\n' | grep -v '^Completed' | tail -3; then :; fi
for w in $(seq 1 90); do
  m=$(aws s3api head-object --bucket $FB --key "$key" --endpoint-url $EP --query Metadata --output json 2>&1)
  echo "$m" | grep -q '"Cid"\|"cid"' && break; sleep 20
done
echo "META $key $(echo "$m" | tr -d '\n ')"
echo "COMBINED_DONE $(date -u +%FT%TZ)"
