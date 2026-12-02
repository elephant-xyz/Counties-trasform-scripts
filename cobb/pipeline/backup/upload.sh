#!/usr/bin/env bash
# Resumable upload of the staged backup. Skips an object that already exists with
# the same size and x-amz-meta-sha256. Shards first; MANIFEST.tsv, SHARDS.sha256, README.json last.
set -uo pipefail
S=${1:?stage dir}; BUCKET=${2:?bucket}; PREFIX=${3:?prefix}
AWS=${AWS_CLI:-aws}
A=(--profile "${AWS_PROFILE:?set AWS_PROFILE}" --region "${AWS_REGION:-us-east-1}")
cd "$S"
log() { echo "$(date -u +%FT%TZ) $*"; }

up() {  # up <local file> <key>
  local f=$1 key=$2 size sha rsize rsha
  size=$(stat -c %s "$f")
  sha=$(grep -E "  $(basename "$f")\$" SHARDS.sha256 | cut -d' ' -f1)
  [ -n "$sha" ] || sha=$(sha256sum "$f" | cut -d' ' -f1)
  read -r rsize rsha < <("$AWS" "${A[@]}" s3api head-object --bucket "$BUCKET" --key "$key" \
      --query '[ContentLength, Metadata.sha256]' --output text 2>/dev/null || echo "- -")
  if [ "$rsize" = "$size" ] && [ "$rsha" = "$sha" ]; then
    log "skip $key ($size bytes, sha256 matches)"; return 0
  fi
  for attempt in 1 2 3 4 5; do
    local t0; t0=$(date +%s)
    if "$AWS" "${A[@]}" s3 cp "$f" "s3://$BUCKET/$key" --storage-class STANDARD_IA \
         --checksum-algorithm SHA256 --metadata "sha256=$sha" --only-show-errors; then
      log "uploaded $key ($size bytes) in $(( $(date +%s) - t0 ))s"; return 0
    fi
    log "retry $attempt failed for $key"; sleep $(( attempt * 15 ))
  done
  log "FAILED $key"; return 1
}

log "upload start bucket=$BUCKET prefix=$PREFIX"
rc=0
while read -r _ name; do up "shards/$name" "$PREFIX$name" || rc=1; done < SHARDS.sha256
if [ $rc -eq 0 ]; then
  for f in MANIFEST.tsv SHARDS.sha256 README.json; do up "$f" "$PREFIX$f" || rc=1; done
else
  log "shard failures: metadata files not uploaded"
fi
[ $rc -eq 0 ] && log UPLOAD_DONE || log UPLOAD_FAILED
exit $rc
