#!/usr/bin/env bash
# Pull the archive's shard CARs and the table parts through the public Filebase gateway (the same
# ?format=car / ?format=raw URLs Atlas verify fetches), 32 at a time, so the gateway is warm before
# the PR's validate run starts. Downloads are discarded; only counts and failures are printed.
set -euo pipefail
P=$HOME/oracle-runtime/data/publish/clark/out/clark-property_improvement
G=https://ipfs.filebase.io/ipfs
ROOT=$(python3 -I -c 'import json,sys; print(json.load(open(sys.argv[1]))["car"]["root"])' "$P-hash.json")
TROOT=$(python3 -I -c 'import json,sys; print(json.load(open(sys.argv[1]))["root"])' "$P-tables-export.json")
W=$(mktemp -d)
curl -sf -m 120 "$G/$ROOT?format=raw" -o "$W/root"
python3 -I - "$W/root" > "$W/urls" <<'PY'
import json, sys
d = json.loads(open(sys.argv[1], "rb").read())
for s in d.get("shards", []): print(s["/"] if isinstance(s, dict) else s)
PY
python3 -I -c 'import json,sys; d=json.load(open(sys.argv[1])); [print(p["cid"]["/"]) for t in d.get("tables",{}).values() for p in t["parts"]] if "tables" in d else None' "$P-tables-export.json" > "$W/parts" 2>/dev/null || true
[[ -s "$W/parts" ]] || curl -sf -m 120 "$G/$TROOT?format=raw" | python3 -I -c 'import json,sys; d=json.loads(sys.stdin.buffer.read()); [print(p["cid"]["/"]) for t in d["tables"].values() for p in t["parts"]]' > "$W/parts"
echo "$(TZ=America/Los_Angeles date +%H:%M) prewarm: $(wc -l < "$W/urls") shard CARs, $(wc -l < "$W/parts") table parts"
fetch() { for i in 1 2 3 4; do curl -sf -m 1800 -o /dev/null "$1" && { echo ok; return; }; done; echo "FAIL $1"; }
export -f fetch
{ sed "s#^#$G/#; s#\$#?format=car#" "$W/urls"; sed "s#^#$G/#; s#\$#?format=raw#" "$W/parts"; } | xargs -P 32 -I{} bash -c 'fetch "{}"' | sort | uniq -c
echo "$(TZ=America/Los_Angeles date +%H:%M) prewarm done"
rm -rf "$W"
