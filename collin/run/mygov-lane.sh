#!/bin/bash
# usage: mygov-lane.sh city tenant "CITY NAME" [city tenant "CITY NAME" ...]
cd "$(dirname "$0")/.."
PY=${PY:-python3}
while [ $# -ge 3 ]; do
  "$PY" -I portals/harvest-mygov.py "$1" "$2" "$3" 0.4 >> "run/logs/mygov-$1.log" 2>&1
  echo "$1 exit $? $(tail -1 run/logs/mygov-$1.log | cut -c1-200)"
  shift 3
done
