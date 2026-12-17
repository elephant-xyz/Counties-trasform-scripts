#!/bin/bash
# Test tooling, not product code: run the county-scripts mortgage package (dist/mortgage.zip) on
# every prepared input prepare.mjs wrote, then validate against the live lexicon; with a Seed, also
# `package` (hash + self-verified CAR) and validate the CAR. Nothing is uploaded or published.
#   pipeline.sh <run-dir> [<mortgage.zip>] [<elephant-cli>]
# PRE238=<schema cache dir> also validates/packages offline against a pinned pre-lexicon-#238 cache
# (lexicon #238 replaced `address` with normalized_address + location and removed
# loan.legal_description_as_written; the package and CLI 230def2 still write the old shape).
set -uo pipefail
RUN=$(cd "$1" && pwd)
ZIP=${2:-$HOME/oracle-jobs/tx/wt/cs-mortgage/dist/mortgage.zip}
CLI=${3:-$HOME/oracle-jobs/elephant-cli-2-230def2/elephant-cli}
OUT="$RUN/out"; rm -rf "$OUT"; mkdir -p "$OUT"
status=0
check() { # <label> <name> [env...]: validate, then (Seed) package + CAR validate
  local label=$1 name=$2; shift 2
  if ! env "$@" "$CLI" validate "$OUT/$name.zip" -o "$OUT/$name.$label.validate.csv" > "$OUT/$name.$label.validate.log" 2>&1; then
    echo "[$label] validate FAILED: $(grep -E 'Errors:|error' "$OUT/$name.$label.validate.log" | head -2 | tr -s ' ' | tr '\n' ' ')"; status=1; return
  fi
  echo "[$label] validate ok"
  if [ ! -f "$RUN/prepared/$name/parcel.json" ]; then echo "[$label] package skipped: Seedless input"; return; fi
  # `transform` leaves the Seed to the handler and writes no Seed group, so `hash` cannot key the
  # property; `package` writes the Seed, hashes packed and self-validates the CAR.
  if ! env "$@" "$CLI" package --input-dir "$RUN/prepared/$name" --handler "$(dirname "$ZIP")/mortgage/handler.js" \
      --data-group Mortgage --embed-captures --timeout-ms 300000 --output-dir "$OUT/$name.$label.pkg" \
      > "$OUT/$name.$label.package.log" 2>&1; then
    echo "[$label] package FAILED: $(tail -1 "$OUT/$name.$label.package.log")"; status=1; return
  fi
  if ! env "$@" "$CLI" validate "$OUT/$name.$label.pkg/property.car" -o "$OUT/$name.$label.car.csv" > "$OUT/$name.$label.car.log" 2>&1; then
    echo "[$label] CAR validate FAILED: $(grep -E 'Errors:' "$OUT/$name.$label.car.log" | tr -s ' ')"; status=1; return
  fi
  echo "[$label] package + CAR validate ok: $(grep 'Property CID' "$OUT/$name.$label.package.log" | tr -s ' ')"
}
for input in "$RUN"/prepared/*.zip; do
  name=$(basename "$input" .zip)
  echo "== $name"
  if ! "$CLI" transform --input-zip "$input" --transform-zip "$ZIP" --data-group Mortgage \
      --embed-captures --output-zip "$OUT/$name.zip" > "$OUT/$name.transform.log" 2>&1; then
    echo "transform FAILED: $(tail -1 "$OUT/$name.transform.log")"; status=1; continue
  fi
  echo "transform ok: $(unzip -Z1 "$OUT/$name.zip" | grep -v -E 'source_document|bafk' | sed 's#data/##' | tr '\n' ' ')"
  check live "$name"
  [ -n "${PRE238:-}" ] && check pre238 "$name" ELEPHANT_OFFLINE=1 ELEPHANT_SCHEMA_CACHE_DIR="$PRE238"
done
exit $status
