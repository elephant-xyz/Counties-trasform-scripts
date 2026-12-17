#!/bin/bash
cd "$(dirname "$0")/.."
PY=${PY:-python3}
run() { "$PY" -I portals/harvest-mygov.py "$1" "$2" "$3" 0.4 > "run/logs/mygov-$1.log" 2>&1; echo "$1 exit $? $(tail -1 run/logs/mygov-$1.log | cut -c1-200)"; }
run celina celina_tx CELINA
run melissa melissa MELISSA
run lavon lavon_tx LAVON
run nevada nevada_tx NEVADA
run roysecity roysecity_tx "ROYSE CITY"
