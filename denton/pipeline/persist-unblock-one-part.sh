#!/bin/zsh
# One missing part: stream gateway -> staging key, re-read from S3 and check CID + bytes, then copy to parts/<cid>.parquet.
set -u
read -r st co gr tb cid bytes <<< "$1"
B=persist-ipfs-indexes-008402584743-us-east-2; P=persist-registered-ipfs-indexes/elephant_atlas/parts; STG=manual-part-staging
D=${0:A:h}; K=$P/$cid.parquet
if [ "$(aws s3api head-object --bucket $B --key $K --query ContentLength --output text 2>/dev/null)" = "$bytes" ]; then echo "$(date +%T) already $co/$tb"; exit 0; fi
for try in 1 2 3 4 5; do
  curl -sfL --retry 3 --max-time 7200 "https://ipfs.filebase.io/ipfs/$cid" | aws s3 cp - s3://$B/$STG/$cid --expected-size $bytes --only-show-errors || { echo "$(date +%T) retry $try $co/$tb (download)"; sleep 20; continue; }
  got=$(aws s3 cp s3://$B/$STG/$cid - --only-show-errors | node $D/cid-stdin.mjs)
  if [ "$got" = "$cid $bytes" ]; then
    aws s3 cp s3://$B/$STG/$cid s3://$B/$K --only-show-errors && aws s3 rm s3://$B/$STG/$cid --only-show-errors
    echo "$(date +%T) OK $co/$tb $cid"; exit 0
  fi
  echo "$(date +%T) retry $try $co/$tb: got '$got', want '$cid $bytes'"; aws s3 rm s3://$B/$STG/$cid --only-show-errors; sleep 20
done
echo "$(date +%T) FAILED $co/$tb $cid"; exit 1
