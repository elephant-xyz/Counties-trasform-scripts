#!/usr/bin/env bash
# Smyrna pre-OpenGov permits (2015-05 .. 2020-11) from the City of Smyrna's public ArcGIS Online layers
# (org hE9igMm8RoNeQRbh, owner Smyrna_GA). One query per layer (each is under maxRecordCount 1000)
# plus the layer metadata (field list), through the US SOCKS tunnel.
#
# Rewritten for this repository from the request recorded in the capture's README (2026-11-28):
# the original fetch was run by hand, not from a saved script. Same URLs and parameters.
#
#   OUT=$ORACLE_RUNTIME_DIR/data/artifacts/permits/cobb/<job>/bulk/smyrna-legacy-arcgis \
#     bash fetch-smyrna-legacy-arcgis.sh
#
# Writes <layer>.json (query result) and <layer>.layer.json (layer metadata). The permit builders
# (transform/permits/build-superset-*.mjs) map and link these rows (sources.mjs mapSmyrnaLegacy).
set -euo pipefail
OUT=${OUT:?set OUT to the output folder}
SOCKS=${COBB_SOCKS:-127.0.0.1:1080}
BASE=https://services2.arcgis.com/hE9igMm8RoNeQRbh/arcgis/rest/services
LAYERS=(_2017_Permits _2018_Permits Permits_2019 Permits_2020 SpecialHazardFloodPermits)
mkdir -p "$OUT"
for layer in "${LAYERS[@]}"; do
  curl -sSf --socks5-hostname "$SOCKS" "$BASE/$layer/FeatureServer/0?f=json" -o "$OUT/$layer.layer.json"
  sleep 2
  curl -sSf --socks5-hostname "$SOCKS" \
    "$BASE/$layer/FeatureServer/0/query?where=1=1&outFields=*&returnGeometry=true&outSR=4326&f=json" \
    -o "$OUT/$layer.json"
  rows=$(jq '.features | length' "$OUT/$layer.json")
  exceeded=$(jq '.exceededTransferLimit // false' "$OUT/$layer.json")
  echo "$layer rows=$rows exceededTransferLimit=$exceeded"
  [[ $exceeded == false ]] || { echo "$layer: more rows than one page; page with resultOffset" >&2; exit 1; }
  sleep 2
done
