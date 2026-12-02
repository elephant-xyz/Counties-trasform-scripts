#!/usr/bin/env bash
# Build deterministic shards from lists/<shard>.lst. Idempotent: skips finished shards.
set -euo pipefail
S=${1:?stage dir}
cd "$S"
mkdir -p shards
TAROPTS=(--format=gnu --sort=name --no-recursion --verbatim-files-from
         --owner=0 --group=0 --numeric-owner --mtime=2026-11-26T00:00:00Z)
for lst in lists/*.tar.zst.lst lists/*.tar.lst; do
  [ -e "$lst" ] || continue
  name=$(basename "$lst" .lst)
  out="shards/$name"
  [ -s "$out" ] && { echo "skip $name"; continue; }
  base=$(cat "lists/$name.base")
  t0=$(date +%s)
  if [[ $name == *.zst ]]; then
    tar -C "$base" "${TAROPTS[@]}" -cf - -T "$S/$lst" | zstd -q -10 --long=27 -T16 -o "$out.tmp"
  else
    tar -C "$base" "${TAROPTS[@]}" -cf "$out.tmp" -T "$S/$lst"
  fi
  mv "$out.tmp" "$out"
  echo "built $name $(stat -c %s "$out") bytes in $(( $(date +%s) - t0 ))s"
done
( cd shards && sha256sum -- *.tar.zst *.tar ) > SHARDS.sha256.tmp
mv SHARDS.sha256.tmp SHARDS.sha256
echo BUILD_DONE
