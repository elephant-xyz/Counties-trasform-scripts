#!/bin/bash
# Permits tables via RPC, retried every 5 minutes (user-approved) until pinned; stops after 23:30.
W=${WAKE_WORK_DIR}; n=0
caffeinate -dims -w $$ &
until bash "$W/rpcimport.sh" permits-tables "$W/upload/cars/permits-tables.car" baguqeeraikmpxo7wxihe2jpf6gublrqju2ucguuyc7gjwkqwklihsrlissta; do
  n=$((n+1)); [ "$(date +%H%M)" -ge 2330 ] && { echo "== permits-tables STOP after $n attempts"; exit 1; }
  echo "== permits-tables attempt $n failed; retry in 5 min $(date -u +%FT%TZ)"; sleep 300
done
