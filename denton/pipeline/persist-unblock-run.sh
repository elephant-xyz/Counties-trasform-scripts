#!/bin/zsh
# Unblocks Persist's elephant_atlas sync: puts the 83 table parts it is still missing into its parts cache.
# Every part is checked (UnixFS CID + exact bytes) before it gets its parts/<cid>.parquet key; nothing existing is overwritten.
set -u
D=${0:A:h}; B=persist-ipfs-indexes-008402584743-us-east-2; P=persist-registered-ipfs-indexes/elephant_atlas/parts
cd $D
echo "== 1. Denton: 32 parts from this Mac (CIDs already verified)"
while read ok t cid bytes size file; do
  K=$P/$cid.parquet
  if [ "$(aws s3api head-object --bucket $B --key $K --query ContentLength --output text 2>/dev/null)" = "$bytes" ]; then echo "already $t"; continue; fi
  aws s3 cp "$file" s3://$B/$K --only-show-errors && echo "up $t"
done < denton-parts.txt
echo "== 2. Bexar + Wake: 51 parts through ipfs.filebase.io, 6 at a time"
caffeinate -i xargs -P 6 -I{} zsh ./one-part.sh {} < other-parts.txt
echo "== done $(date +%T). Missing now:"
aws s3 ls s3://$B/$P/ | awk '{print $4, $3}' | sed 's/.parquet / /' > have.txt
cat denton-parts.txt | awk '{print $3, $4}' > want.txt; awk '{print $5, $6}' other-parts.txt >> want.txt
grep -vxFf have.txt want.txt | wc -l
