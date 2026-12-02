#!/bin/bash
# Replays the fixtures in ../fixtures through the transforms and runs the unit tests in this folder.
# Needs node (>= 20) and python3 only. Writes to temporary directories and removes them.
set -euo pipefail
HERE=$(cd "$(dirname "$0")/.." && pwd)
C=$HERE/transform/converter
T=$(mktemp -d); trap 'rm -rf "$T"; find "$HERE" -name __pycache__ -prune -exec rm -rf {} +' EXIT

echo "== BCAD appraiser page transform (scripts/), fixtures/bcad"
BEXAR_BCAD_FIXTURE=$HERE/fixtures/bcad node --test "$HERE/scripts/data_extractor.test.js"

echo "== County Clerk deed handler, fixtures/clerk"
cp "$C/vendor/oracle-bexar/clerk/handler.js" "$HERE/tests/clerk_handler.test.js" "$T/"
cp -r "$HERE/fixtures/clerk" "$T/fixtures"
(cd "$T" && node --test clerk_handler.test.js)

echo "== Permit request_identifier and County merge (python unittest)"
python3 -I -m unittest discover -s "$HERE/tests" -p 'test_*.py'
