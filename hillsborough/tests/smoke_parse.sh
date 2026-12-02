#!/bin/bash
# Smoke test: parse the four saved old-site permit pages in fixtures/old-site and check the fields.
# Needs only python3. Inspector names and notes are blanked in the fixtures.
set -euo pipefail
HERE=$(cd "$(dirname "$0")/.." && pwd)
python3 -I - "$HERE/transform" "$HERE/fixtures/old-site" <<'PY'
import sys
sys.path.insert(0, sys.argv[1])
from county_legacy_parse import parse
want = {
    "RFG61219": ("RES REPAIR TILE VALLEY", "057472.6132", "7/9/2008", "FINAL", 4),
}
for n, w in want.items():
    p = parse(f"{sys.argv[2]}/{n}.html.gz")
    got = (p["description"], p["parcel"], p["issued"], p["status"], len(p["inspections"]))
    assert got == w, f"{n}: got {got}, want {w}"
for n in ("SFR71905", "13851", "NPO35670"):
    p = parse(f"{sys.argv[2]}/{n}.html.gz")
    assert p and p["number"] == n and p["status"], f"{n}: {p}"
print("ok: 4 pages parsed")
PY
