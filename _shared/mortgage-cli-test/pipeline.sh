#!/bin/bash
# Test tooling, not product code: run the county-scripts mortgage package (dist/mortgage.zip) on
# every prepared input prepare.mjs wrote, then validate; when validate passes and the input has a Seed,
# `package` (hash + self-verified CAR) and validate the CAR. Nothing is uploaded or published.
#   pipeline.sh <run-dir> [<mortgage.zip>] [<elephant-cli>]
set -uo pipefail
RUN=$(cd "$1" && pwd)
ZIP=${2:-$HOME/oracle-jobs/tx/wt/cs-mortgage/dist/mortgage.zip}
CLI=${3:-$HOME/oracle-jobs/elephant-cli-2-230def2/elephant-cli}
OUT="$RUN/out"; rm -rf "$OUT"; mkdir -p "$OUT"
status=0
for input in "$RUN"/prepared/*.zip; do
  name=$(basename "$input" .zip)
  echo "== $name"
  if ! "$CLI" transform --input-zip "$input" --transform-zip "$ZIP" --data-group Mortgage \
      --embed-captures --output-zip "$OUT/$name.zip" > "$OUT/$name.transform.log" 2>&1; then
    echo "transform FAILED: $(tail -1 "$OUT/$name.transform.log")"; status=1; continue
  fi
  echo "transform ok: $(unzip -Z1 "$OUT/$name.zip" | tr '\n' ' ')"
  if ! "$CLI" validate "$OUT/$name.zip" -o "$OUT/$name.validate.csv" > "$OUT/$name.validate.log" 2>&1; then
    echo "validate FAILED: $(tail -3 "$OUT/$name.validate.log" | tr '\n' ' ')"; status=1; continue
  fi
  echo "validate ok"
  # `transform` leaves the Seed records to the handler and writes no Seed data group, so `hash`
  # cannot key the property; `package` writes the Seed, hashes packed, self-validates the CAR.
  if [ ! -f "$RUN/prepared/$name/parcel.json" ]; then echo "hash skipped: Seedless input"; continue; fi
  if ! "$CLI" package --input-dir "$RUN/prepared/$name" --handler "$(dirname "$ZIP")/mortgage/handler.js" \
      --data-group Mortgage --embed-captures --timeout-ms 300000 --output-dir "$OUT/$name.pkg" \
      > "$OUT/$name.package.log" 2>&1; then
    echo "package FAILED: $(tail -1 "$OUT/$name.package.log")"; status=1; continue
  fi
  if ! "$CLI" validate "$OUT/$name.pkg/property.car" -o "$OUT/$name.car.validate.csv" > "$OUT/$name.car.validate.log" 2>&1; then
    echo "CAR validate FAILED: $(tail -3 "$OUT/$name.car.validate.log" | tr '\n' ' ')"; status=1; continue
  fi
  echo "package + CAR validate ok: $(grep 'Property CID' "$OUT/$name.package.log" | tr -s ' ')"
done
exit $status
