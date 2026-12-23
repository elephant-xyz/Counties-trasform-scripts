#!/bin/bash
# Test tooling, not product code: run the county-scripts mortgage package (dist/mortgage.zip) on
# every prepared input prepare.mjs wrote: transform -> validate -> hash (packed ZIPs, CSV, CAR) ->
# validate the CAR. Nothing is uploaded or published; `export-tables` and `upload` are never run.
#   pipeline.sh <run-dir> [<mortgage.zip>] [<elephant-cli>]
# Elephant CLI >= 2.5.0: `package` is gone (elephant-cli#312); transform, validate and hash replace it,
# and a prepared input without parcel.json/address.json is a Seedless (standalone) Mortgage group that
# hashes under its own group CID. With --variant document the package OCRs each PDF itself (ocr()).
# SCHEMA_CACHE=<dir> passes --schema-cache; OFFLINE=1 passes --offline (fetch the live schemas once,
# then run offline). PRE238=<schema cache dir> also validates offline against a pinned pre-lexicon-#238
# cache (lexicon #238 replaced `address` with normalized_address + location; the package still writes
# the old shape).
set -uo pipefail
RUN=$(cd "$1" && pwd)
ZIP=${2:-$HOME/oracle-jobs/tx/wt/cs-mortgage/dist/mortgage.zip}
CLI=${3:-$HOME/oracle-jobs/elephant-cli-2-v2.6.0/elephant-cli}
G=()
[ -n "${SCHEMA_CACHE:-}" ] && G+=(--schema-cache "$SCHEMA_CACHE")
[ "${OFFLINE:-}" = 1 ] && G+=(--offline)
OUT="$RUN/out"; rm -rf "$OUT"; mkdir -p "$OUT"
status=0
check() { # <label> <name> [global CLI options...]: validate, hash, validate the CAR
  local label=$1 name=$2; shift 2
  if ! "$CLI" "$@" validate "$OUT/$name.zip" -o "$OUT/$name.$label.validate.csv" > "$OUT/$name.$label.validate.log" 2>&1; then
    echo "[$label] validate FAILED: $(grep -E 'Errors:|error' "$OUT/$name.$label.validate.log" | head -2 | tr -s ' ' | tr '\n' ' ')"; status=1; return
  fi
  echo "[$label] validate ok"
  if ! "$CLI" "$@" hash "$OUT/$name.zip" --output-zip "$OUT/$name.$label.hashed" --output-csv "$OUT/$name.$label.hash.csv" \
      --output-car "$OUT/$name.$label.car" > "$OUT/$name.$label.hash.log" 2>&1; then
    echo "[$label] hash FAILED: $(tail -2 "$OUT/$name.$label.hash.log" | tr '\n' ' ')"; status=1; return
  fi
  if ! "$CLI" "$@" validate "$OUT/$name.$label.car" -o "$OUT/$name.$label.car.csv" > "$OUT/$name.$label.car.log" 2>&1; then
    echo "[$label] CAR validate FAILED: $(grep -E 'Errors:' "$OUT/$name.$label.car.log" | tr -s ' ')"; status=1; return
  fi
  echo "[$label] hash + CAR validate ok: $(tail -n +2 "$OUT/$name.$label.hash.csv" | head -3 | cut -c1-140 | tr '\n' ' ')"
}
for input in "$RUN"/prepared/*.zip; do
  name=$(basename "$input" .zip)
  echo "== $name"
  if ! "$CLI" ${G[@]+"${G[@]}"} transform --input-zip "$input" --transform-zip "$ZIP" --data-group Mortgage \
      --embed-captures --output-zip "$OUT/$name.zip" > "$OUT/$name.transform.log" 2>&1; then
    echo "transform FAILED: $(tail -2 "$OUT/$name.transform.log" | tr '\n' ' ')"; status=1; continue
  fi
  echo "transform ok: $(unzip -Z1 "$OUT/$name.zip" | grep -v -E 'source_document|bafk' | sed 's#data/##' | tr '\n' ' ')"
  check live "$name" ${G[@]+"${G[@]}"}
  [ -n "${PRE238:-}" ] && check pre238 "$name" --offline --schema-cache "$PRE238"
done
exit $status
