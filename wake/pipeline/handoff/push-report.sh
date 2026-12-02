#!/bin/bash
# MINING MAC ONLY: push this Mac's report inputs (incl. the dates-fill progress.json files) to the Console report, safely.
# It exports first WITHOUT pushing, checks nothing already on the report would be dropped, and only then pushes.
set -euo pipefail
R="${REPORT_REPO:-${REPORT_REPO_DIR}}"
export ORACLE_DATA_DIRS="${DATA_DIR:-${WAKE_WORK_DIR}/oracle-runtime/data}"
export COVERAGE_MACHINE_ID="${COVERAGE_MACHINE_ID:-macbookpro}"   # the file that holds the NC/wake counts; never set COUNTY_REPAIR_DIR=/nonexistent
W=$(mktemp -d); cd "$R"; git checkout -q main; git pull -q; git fetch -q origin county-coverage-inputs
git show "origin/county-coverage-inputs:county-coverage/local-inputs/$COVERAGE_MACHINE_ID.json" > "$W/before.json"
cp "$W/before.json" county-coverage/local-inputs.json            # start from what the report has now, never a stale local file
timeout 900 python3 county-coverage/export_local_inputs.py 2>&1 | grep -v duckdb | tail -2
cp county-coverage/local-inputs.json "$W/after.json"
python3 -I - "$W/before.json" "$W/after.json" <<'PY'
import json, sys
b, a = (json.load(open(p)) for p in sys.argv[1:3]); lost = []
for k, v in b.items():
    if isinstance(v, dict):
        av = a.get(k) if isinstance(a.get(k), dict) else {}
        lost += [f'{k}/{s}' for s in v if s not in av]
        if k == 'permit_sources':
            bw, aw = v.get('NC/wake', {}), av.get('NC/wake', {})
            print('NC/wake permit sources:', len(bw), '->', len(aw), '| new:', sorted(set(aw) - set(bw)))
if lost: print('ABORT: the export would drop', lost[:20]); sys.exit(1)
print('check ok: nothing dropped')
PY
timeout 900 python3 county-coverage/export_local_inputs.py --push 2>&1 | grep -v duckdb | tail -2
git checkout -q -- county-coverage/local-inputs.json 2>/dev/null || true
gh workflow run county-coverage.yml -R prismteam-ai/meet-backfill-progress-report && echo "== report build triggered"
