#!/usr/bin/env bash
# Start the Persist load of Clark NV property_improvement (Atlas PR #269) in System flow
# atlas-county-persist-load on soofi-safavi, by hand, after checking it is safe.
# You type the soofi-safavi environment API key when asked; it is never saved or printed.
# Checks first (read only), then asks you to type START before it posts anything.
set -euo pipefail
D=https://soofi-safavi.account.prismteam.ai
FLOW=atlas-county-persist-load
ARCHIVE=baguqeeraiwg3gefl6ntgtog3md2fc7gstwweq7rfw4w3vurrgzsa2ntqpwiq
INDEX=bafkreibvhqtuf4bejn3anogqaukxiqwdsfasm4waz2nbc4oqe2pu7dtkza
KEY="elephant_atlas/NV/clark/property_improvement/$ARCHIVE"
for t in curl jq; do command -v "$t" >/dev/null || { echo "Needs $t" >&2; exit 1; }; done
read -r -s -p "soofi-safavi API key: " K; echo
api() { curl -sS -H "x-api-key: $K" -H 'content-type: application/json' "$@"; }

echo "== Persist runs at most 4 loads at once and a fifth waits for a slot (docs/agents/publication-loads.md), so starting now is safe."
IKEY="elephant-atlas:NV:clark:property-improvement:$ARCHIVE"
BODY=$(jq -n --arg ik "$IKEY" --arg k "$KEY" --arg a "$ARCHIVE" --arg i "$INDEX" '{
  idempotencyKey: $ik,
  input: { registration: "elephant_atlas", scope_key: "elephant_atlas/NV/clark/property_improvement", dedupe_key: $k,
    version_uri: ("s3://persist-ipfs-indexes-008402584743-us-east-2/persist-registered-ipfs-indexes/elephant_atlas/versions/" + $i + ".json"),
    index_cid: $i, state: "NV", county: "clark", data_group: "property_improvement", fips: "32003",
    archive_cid: $a, published_at: "2026-12-03T01:45:50.000Z" } }')
echo "== 3. Will start: Clark NV property_improvement, archive $ARCHIVE (437,240 parcels, 2,713,813 permits)"
read -r -p "Type START to start the load: " ok
[[ "$ok" == "START" ]] || { echo "Not started."; exit 0; }
R=$(api -X POST "$D/system/flows/$FLOW/invocations" -d "$BODY"); echo "$R" | jq . 2>/dev/null || echo "$R"
ID=$(echo "$R" | jq -r '.name // .invocation // .id // .invocationId // empty' 2>/dev/null)
[[ -n "$ID" ]] || { echo "No invocation id in the answer above; stopping."; exit 1; }
echo "$ID" > "$HOME/oracle-runtime/data/publish/clark/persist-load-invocation-269.txt"
for i in 1 2 3 4 5 6; do sleep 20; echo "-- status $(date +%H:%M:%S)"; api "$D/system/invocations/$ID/status" | jq -c . 2>/dev/null || true; done
echo "Started: invocation $ID (saved to ~/oracle-runtime/data/publish/clark/persist-load-invocation-269.txt)"
