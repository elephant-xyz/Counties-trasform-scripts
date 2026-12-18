#!/bin/bash
# Start every remaining city, one process per server, detached. EdgeSoft cities run one after the other.
S="$HOME/oracle-jobs/ca-los-angeles/runtime/data/artifacts/permits/los-angeles-cities/scripts/run-city.sh"
go() { nohup bash -c "$1" > /dev/null 2>&1 < /dev/null & disown; }
go "$S norwalk && $S lynwood; $S norwalk --detail; $S lynwood --detail"
go "$S claremont && $S claremont --detail"
go "$S malibu"
go "$S rancho-palos-verdes"
go "$S temple-city"
go "$S long-beach"
