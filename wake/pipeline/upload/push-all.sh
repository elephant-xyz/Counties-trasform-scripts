#!/bin/bash
# User-approved (2026-11-26): county CAR first, then county tables, then permits tables; each one at a time,
# retried every 5 minutes after a Filebase failure until pinned. Stops for good after STOP_AT (local time, HHMM).
W=${WAKE_WORK_DIR}
STOP_AT=${STOP_AT:-2330}
caffeinate -dims -w $$ &
push() { # name car root
  local n=0
  until bash "$W/rpcimport.sh" "$1" "$2" "$3"; do
    n=$((n+1))
    [ "$(date +%H%M)" -ge "$STOP_AT" ] && { echo "== $1: STOP, past $STOP_AT after $n failed attempts $(date -u +%FT%TZ)"; exit 1; }
    echo "== $1: attempt $n failed; retrying in 5 min $(date -u +%FT%TZ)"
    sleep 300
  done
}
push county-car     "$W/track-a/out3/wake-county.car"       baguqeerapfiimwlf7vtdvdfdyo7avaojlbhpqpodbkh4sfgvetkkh6hmbaga
push county-tables  "$W/upload/cars/county-tables.car"      baguqeera3fgvrbpux2hckucq25jtfkcimifqdm67xnc76qx47c52uebmrdla
push permits-tables "$W/upload/cars/permits-tables.car"     baguqeeraikmpxo7wxihe2jpf6gublrqju2ucguuyc7gjwkqwklihsrlissta
echo "== ALL PINNED $(date -u +%FT%TZ)"
