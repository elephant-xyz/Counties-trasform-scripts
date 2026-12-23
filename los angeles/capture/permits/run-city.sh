#!/bin/bash
# run-city.sh <city> [--detail]: run one city's collector until it finishes. Exit 3 (the site blocked us) is final.
P="$HOME/oracle-jobs/ca-los-angeles/runtime/data/artifacts/permits/los-angeles-cities"
L="$P/logs/$1${2:-}.log"
for i in $(seq 1 30); do
  caffeinate -i node "$P/scripts/la-city-collect.mjs" "$1" --out "$P" $2 >> "$L" 2>&1; rc=$?
  echo "$(date '+%F %T') attempt $i exit $rc" >> "$L"
  [ $rc -eq 0 ] && exit 0; [ $rc -eq 3 ] && exit 3; [ $rc -eq 2 ] && exit 2
  sleep $((i < 10 ? i * 60 : 600))
done
exit 1
