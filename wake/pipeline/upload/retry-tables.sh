#!/bin/bash
# Retry the permits tables import at 15, 30 and 60 minutes after a failure, then stop (the user's retry rule).
W=${WAKE_WORK_DIR}
caffeinate -dims -w $$ &
for wait_min in 15 30 60; do
  echo "== permits-tables retry: waiting ${wait_min} min from $(date -u +%FT%TZ)"
  sleep $((wait_min * 60))
  if bash "$W/rpcimport.sh" permits-tables "$W/upload/cars/permits-tables.car" baguqeeraikmpxo7wxihe2jpf6gublrqju2ucguuyc7gjwkqwklihsrlissta; then
    echo "== permits-tables retry succeeded $(date -u +%FT%TZ)"; exit 0
  fi
done
echo "== permits-tables: STOP after retries at 15, 30 and 60 min $(date -u +%FT%TZ)"; exit 1
