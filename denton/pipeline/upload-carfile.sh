#!/bin/zsh
# Atlas CONTRIBUTING: a large archive also gets its CAR added as a file (Filebase object CID = the group's `car`).
# Runs after publish-rest.sh (one large upload at a time). Keys from .env, never printed.
set -u
P=$HOME/oracle-jobs/tx-denton/publish
C=$P/county-pub-v051 CROOT=baguqeera2rcgpu4o6gdflzcca37ppcuxmh6dbzdn2tv3beedmggzlfplqmga
log() { echo "$(date '+%F %I:%M %p %Z') $*" | tee -a $P/publish-rest.log; }
until grep -qE "PUBLISH-REST DONE|STOP" $P/publish-rest.log; do sleep 20; done
set -a; source $P/.env; set +a
export AWS_ACCESS_KEY_ID=$FILEBASE_ACCESS_KEY AWS_SECRET_ACCESS_KEY=$FILEBASE_SECRET_KEY AWS_DEFAULT_REGION=us-east-1
S3=(--endpoint-url https://s3.filebase.com --cli-read-timeout 0 --cli-connect-timeout 60)
KEY=car-files/TX-denton-county-$CROOT.car
SIZE=$(stat -f %z $C/county.car)
if [[ "$(aws s3api head-object --bucket $FILEBASE_BUCKET --key $KEY "${S3[@]}" --query ContentLength --output text 2>/dev/null)" != "$SIZE" ]]; then
  log "upload County CAR file ($SIZE bytes) -> $KEY"
  aws s3 cp $C/county.car "s3://$FILEBASE_BUCKET/$KEY" "${S3[@]}" --expected-size $SIZE --only-show-errors >> $P/publish-rest-aws.log 2>&1 || { log "STOP: CAR file upload failed"; exit 1; }
fi
for i in $(seq 1 40); do
  CID=$(aws s3api head-object --bucket $FILEBASE_BUCKET --key $KEY "${S3[@]}" --query 'Metadata.cid || Metadata.Cid' --output text 2>/dev/null)
  [[ -n "$CID" && "$CID" != "None" ]] && break; sleep 30
done
[[ -n "$CID" && "$CID" != "None" ]] || { log "STOP: no CID for CAR file yet"; exit 1; }
echo "{\"car\": \"$CID\", \"key\": \"$KEY\"}" > $C/car-file.json
code=$(curl -s -o /dev/null -w '%{http_code}' -r 0-0 --max-time 180 "https://ipfs.filebase.io/ipfs/$CID")
log "County CAR file car=$CID gateway HTTP $code"
log "CARFILE DONE"
