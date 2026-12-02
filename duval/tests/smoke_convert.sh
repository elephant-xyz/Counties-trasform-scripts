#!/bin/bash
# Smoke test: convert the fixture page (120 source records) and check the counts.
# Needs only python3. Writes to a temporary directory and removes it.
set -euo pipefail
HERE=$(cd "$(dirname "$0")/.." && pwd)
OUT=$(mktemp -d); trap 'rm -rf "$OUT"' EXIT
python3 -I "$HERE/transform/convert_permits.py" "$HERE/fixtures/bid" "$HERE/fixtures/identity.jsonl" "$OUT" \
  bafkreibhurphpjdq33ysit57jtzmdldgngepsdbsw4vm7esawth2ezgaxu bafkreicyzywzwhmguojpi2otgrwsyi37le3u4lnavljbxu76cnrudxaxfu \
  --snapshot-date 2026-11-26 >/dev/null
python3 -I - "$OUT/convert-summary.json" <<'PY'
import json, sys
s = json.load(open(sys.argv[1]))
got = (s["source_records"], s["permits_written"], s["properties_written"])
want = (120, 118, 99)
assert got == want, f"got {got}, want {want}"
print("ok: source records, permits, properties =", got)
PY
