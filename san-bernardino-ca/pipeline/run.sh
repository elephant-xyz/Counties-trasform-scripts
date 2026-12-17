#!/usr/bin/env bash
# San Bernardino County, CA: County group test on the fixture seed. Usage: san-bernardino-ca/pipeline/run.sh <work dir>
set -euo pipefail
HERE="$(cd "$(dirname "$0")/.." && pwd)"
exec "$HERE/../_shared/arcgis-parcel/run.sh" "$HERE" "$HERE/fixtures/seed.csv" "${1:?work dir}"
