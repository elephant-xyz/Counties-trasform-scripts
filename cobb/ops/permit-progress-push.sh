#!/usr/bin/env bash
# Push this machine's county coverage (incl. Cobb per-source permit progress.json) and run the County coverage
# workflow so the Console's Permits by source tab picks it up. Hourly via cobb-permit-progress-push.timer and on
# any source status change (started by permit-progress.py). Never touches the harvesters.
set -uo pipefail
# COUNTY_COVERAGE_AUTOPUSH: the county-coverage autopush script of prismteam-ai/meet-backfill-progress-report.
echo "== $(date -u '+%FT%TZ') permit-progress-push"
bash "${COUNTY_COVERAGE_AUTOPUSH:?set COUNTY_COVERAGE_AUTOPUSH}"
rc=$?
echo "autopush rc=$rc"
gh workflow run county-coverage.yml -R prismteam-ai/meet-backfill-progress-report && echo "workflow dispatched"
