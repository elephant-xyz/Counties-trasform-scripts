#!/bin/sh
# One permit source end to end, as lane P2 tested it: the county-scripts prepare script through host.mjs (under the
# shared host lock, paced, robots.txt honoured, no login/browser/challenge paths), then the shared pipeline
# (_shared/permit-common/pipeline.mjs: Seed, Transform v2 handler, validate, hash, validate CAR). Nothing is uploaded.
# Usage: sh _shared/permit-p2-host/run-source.sh <county-dir> <source_key> [host.mjs args, e.g. --parcels a,b,c]
#   COUNTY_SCRIPTS  checkout of the county-scripts branch named in the source config's `script` (read only; npm ci there)
#   ELEPHANT_CLI    Elephant CLI 2 (build 230def2); ELEPHANT_SCHEMA_CACHE_DIR + PERMIT_PIN_SCHEMAS=1 pin the lexicon
#   CHEERIO_PATH / CHEERIO_FROM  cheerio when the county-scripts checkout has no node_modules
#   OUT (./permit-test), LOCKS (~/oracle-jobs/tx/work/locks), TO (list windows end, default today)
set -eu
county=$1; key=$2; shift 2
repo=$(cd "$(dirname "$0")/../.." && pwd)
: "${COUNTY_SCRIPTS:?checkout of the county-scripts branch named in the config}"
OUT=${OUT:-./permit-test}; LOCKS=${LOCKS:-$HOME/oracle-jobs/tx/work/locks}; TO=${TO:-$(date +%Y-%m-%d)}
cfg="$repo/$county/permit/$key.config.json"
script=$(node -e 'console.log(require(process.argv[1]).script.split(" ")[1])' "$cfg")
host=$(node -e 'console.log(new URL(require(process.argv[1]).endpoint).host)' "$cfg")
win=$(node -e 'const t=new Date(process.argv[1]+"T00:00:00Z");for(const d of [0,6,29,364]){const f=new Date(t-d*864e5);console.log("--window "+f.toISOString().slice(0,10)+":"+process.argv[1])}' "$TO")
mkdir -p "$OUT/$key" "$LOCKS"
# shellcheck disable=SC2086
lockf -k "$LOCKS/$host.lock" node "$repo/_shared/permit-p2-host/host.mjs" --script "$COUNTY_SCRIPTS/$script" --out "$OUT/$key/host" $win "$@"
CHEERIO_FROM="${CHEERIO_FROM:-$COUNTY_SCRIPTS/package.json}" node "$repo/_shared/permit-common/pipeline.mjs" "$county" "$key" "$OUT/$key/host/captures" "$OUT/$key/run"
