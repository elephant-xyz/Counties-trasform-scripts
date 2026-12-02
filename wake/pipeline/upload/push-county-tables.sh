#!/bin/bash
# Permits tables via RPC, retried every 5 minutes (user-approved) until pinned; stops after 23:30.
W=${WAKE_WORK_DIR}; n=0
caffeinate -dims -w $$ &
until bash "$W/rpcimport.sh" county-tables "$W/upload/cars/county-tables.car" baguqeera3fgvrbpux2hckucq25jtfkcimifqdm67xnc76qx47c52uebmrdla; do
  n=$((n+1)); [ "$(date +%H%M)" -ge 2330 ] && { echo "== county-tables STOP after $n attempts"; exit 1; }
  echo "== county-tables attempt $n failed; retry in 5 min $(date -u +%FT%TZ)"; sleep 300
done
