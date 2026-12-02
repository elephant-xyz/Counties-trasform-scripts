#!/usr/bin/env bash
# Download 2 random shards, check sha256 against SHARDS.sha256, extract 20 random
# files from one of them and check size + sha256 against MANIFEST.tsv.
set -euo pipefail
ST=${1:?staging root}; BUCKET=${2:?}; PREFIX=${3:?}
S=$ST/full-20261126; V=$ST/verify-dl; X=$ST/verify-x
AWS=${AWS_CLI:-aws}; A=(--profile "${AWS_PROFILE:?set AWS_PROFILE}" --region "${AWS_REGION:-us-east-1}")
mkdir -p "$V" "$X"
mapfile -t pick < <(awk '$2 ~ /^(appraisal|permits)-/ {print $2}' "$S/SHARDS.sha256" | shuf -n 2)
echo "picked shards: ${pick[*]}"
for n in "${pick[@]}"; do
  "$AWS" "${A[@]}" s3 cp "s3://$BUCKET/$PREFIX$n" "$V/$n" --only-show-errors
  want=$(awk -v n="$n" '$2==n {print $1}' "$S/SHARDS.sha256")
  got=$(sha256sum "$V/$n" | cut -d' ' -f1)
  [ "$want" = "$got" ] && echo "SHARD_OK $n $got" || { echo "SHARD_MISMATCH $n want=$want got=$got"; exit 1; }
done
n=${pick[0]}
awk -F'\t' -v n="$n" '$1==n {print $2"\t"$3"\t"$4}' "$S/MANIFEST.tsv" | shuf -n 20 > "$X/sample.tsv"
cut -f1 "$X/sample.tsv" > "$X/sample.lst"
mkdir -p "$X/out"
zstd -dc "$V/$n" | tar -C "$X/out" -xf - --verbatim-files-from -T "$X/sample.lst"
ok=0; bad=0
while IFS=$'\t' read -r p size sha; do
  f="$X/out/$p"
  if [ -f "$f" ] && [ "$(stat -c %s "$f")" = "$size" ] && [ "$(sha256sum "$f" | cut -d' ' -f1)" = "$sha" ]; then
    ok=$((ok+1))
  else
    bad=$((bad+1)); echo "FILE_MISMATCH $p"
  fi
done < "$X/sample.tsv"
echo "files from $n: ok=$ok bad=$bad"
[ "$bad" -eq 0 ] && [ "$ok" -eq 20 ] && echo VERIFY_PASS || { echo VERIFY_FAIL; exit 1; }
