#!/bin/bash
# Offline self-test of the test tooling (no network): render the synthetic sample page to a PDF,
# OCR it with ocr.swift, prepare it with prepare.mjs and run pipeline.sh, once Seedless and once
# with a test Seed from the document's printed parcel and address.
#   selftest/run.sh [<work-dir>]
set -euo pipefail
HERE=$(cd "$(dirname "$0")/.." && pwd)
CS=${CS:-$HOME/oracle-jobs/tx/wt/cs-mortgage}
WORK=${1:-$(mktemp -d)}
mkdir -p "$WORK/docs/1"
cupsfilter -m application/pdf "$HERE/selftest/sample-page-1.txt" > "$WORK/docs/1/document.pdf" 2>/dev/null
cat > "$WORK/docs/1/row.json" <<JSON
{"schemaVersion":"elephant.mortgage-index.v1","state":"FL","county":"selftest","instrumentNumber":"2026000001",
 "requestIdentifier":"selftest-or:2026000001","recordDate":"2026-11-05","source":{"detailUrl":"https://example.invalid/"}}
JSON
for seed in none document; do
  echo "### seed=$seed"
  node "$HERE/prepare.mjs" --run "$WORK" --package "$CS/dist/mortgage/handler.js" --fips 00000 \
    --source-url https://example.invalid/ --seed $seed
  "$HERE/pipeline.sh" "$WORK" "$CS/dist/mortgage.zip" || true
done
echo "work dir: $WORK"
