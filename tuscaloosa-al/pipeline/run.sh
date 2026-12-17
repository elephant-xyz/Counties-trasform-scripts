#!/usr/bin/env bash
# Tuscaloosa County, AL: County group test on the fixture seed. Usage: tuscaloosa-al/pipeline/run.sh <work dir>
set -euo pipefail
HERE="$(cd "$(dirname "$0")/.." && pwd)"
exec "$HERE/../_shared/arcgis-parcel/run.sh" "$HERE" "$HERE/fixtures/seed.csv" "${1:?work dir}"
