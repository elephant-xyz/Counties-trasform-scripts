#!/usr/bin/env bash
# District of Columbia County, DC: County group test on the fixture seed. Usage: district-of-columbia-dc/pipeline/run.sh <work dir>
set -euo pipefail
HERE="$(cd "$(dirname "$0")/.." && pwd)"
exec "$HERE/../_shared/arcgis-parcel/run.sh" "$HERE" "$HERE/fixtures/seed.csv" "${1:?work dir}"
