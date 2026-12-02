#!/bin/bash
# Wave-1 full build, detached: fetch the published Dallas tables, rebuild property_improvement and county
# (build_full.py), then stage 1 (validate -> hash -> validate CAR -> export) for both groups.
# Settings: DALLAS_WORKDIR (work tree with .venv, work/table_urls.txt, published/, out/).
CODE=$(cd "$(dirname "$0")/.." && pwd)  # this county folder
D=${DALLAS_WORKDIR:?set DALLAS_WORKDIR}
cd "$D" && mkdir -p logs published/tables/county published/tables/pi
run() {
  ts() { date -u +%FT%TZ; }
  echo "$(ts) phase tables start"
  xargs -P 4 -L 1 "$CODE/capture/fetch_one_table.sh" < work/table_urls.txt > logs/fetch_tables.log 2>&1
  echo "$(ts) phase tables end parts=$(ls published/tables/county published/tables/pi | grep -c 'parquet$')"
  echo "$(ts) phase build_pi start"; .venv/bin/python "$CODE/transform/build_full.py" property_improvement > logs/build_pi.log 2>&1; echo "$(ts) phase build_pi end exit=$?"
  echo "$(ts) phase build_county start"; .venv/bin/python "$CODE/transform/build_full.py" county > logs/build_county.log 2>&1; echo "$(ts) phase build_county end exit=$?"
  echo "$(ts) phase stage1_pi start"; "$CODE/pipeline/stage1_full.sh" property_improvement > logs/stage1_pi.log 2>&1; echo "$(ts) phase stage1_pi end"
  echo "$(ts) phase stage1_county start"; "$CODE/pipeline/stage1_full.sh" county > logs/stage1_county.log 2>&1; echo "$(ts) phase stage1_county end"
  echo "$(ts) ALL DONE"
}
run > logs/vm_build.log 2>&1 &
echo "started; progress in $D/logs/vm_build.log"
