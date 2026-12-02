#!/bin/bash
# Wave-2 Filebase S3 CAR import (metadata import=car), one upload at a time; Filebase pins each CAR root.
# Credentials come from a mode-0600 env file and are never printed.
set -u
set -a; . "${FILEBASE_ENV_FILE:?set FILEBASE_ENV_FILE}"; set +a
export AWS_ACCESS_KEY_ID=$FILEBASE_ACCESS_KEY AWS_SECRET_ACCESS_KEY=$FILEBASE_SECRET_KEY AWS_DEFAULT_REGION=us-east-1
unset AWS_PROFILE AWS_SESSION_TOKEN
export AWS_CONFIG_FILE=${DALLAS_WORKDIR:?set DALLAS_WORKDIR}/work/wave2/aws_s3_upload.cfg AWS_MAX_ATTEMPTS=10 AWS_RETRY_MODE=adaptive
printf '[default]\ns3 =\n  multipart_chunksize = 16MB\n  multipart_threshold = 16MB\n  max_concurrent_requests = 4\n' > $AWS_CONFIG_FILE
EP=https://s3.filebase.com
cd ${DALLAS_WORKDIR:?set DALLAS_WORKDIR}/out/wave2
for pair in "dallas-property_improvement-tables-full.car dallas-tx/dallas-property_improvement-wave2-tables-full.car" "dallas-property_improvement.car dallas-tx/dallas-property_improvement-wave2.car"; do
  set -- $pair; src=$1; key=$2
  echo "START $key $(date -u +%FT%TZ)"
  ok=0
  for wait in 0 900 1800 3600; do   # retry at 15, 30, 60 minutes, then stop
    sleep $wait
    # multipart with small parts and a read timeout, so a stalled part times out and is retried
    # (a default multipart cp hung at 209 MB; a single PUT was closed by the peer after 15 min)
    # each attempt is capped (perl alarm): the import-on-complete call has hung > 50 min
    if perl -e 'alarm shift; exec @ARGV' $(( $(stat -f %z "$src") / 100000 + 2700 )) aws s3 cp "$src" "s3://$FILEBASE_BUCKET/$key" --endpoint-url $EP --metadata import=car --only-show-errors \
         --cli-read-timeout 300 --cli-connect-timeout 60; then
      echo "UPLOADED $key $(date -u +%FT%TZ)"
      for w in $(seq 1 60); do
        m=$(aws s3api head-object --bucket "$FILEBASE_BUCKET" --key "$key" --endpoint-url $EP --query Metadata --output json 2>&1)
        echo "$m" | grep -q '"cid"' && break; sleep 20
      done
      echo "META $key $(echo "$m" | tr -d '\n ')"
      ok=1; break
    else
      echo "FAILED $key $(date -u +%FT%TZ); retry after backoff"
    fi
  done
  [ $ok = 1 ] || { echo "STOP $key after 15/30/60-minute retries"; exit 1; }
done
echo S3_IMPORT_DONE
