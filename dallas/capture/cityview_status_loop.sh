#!/bin/bash
# Resume the Carrollton CityView status pass; restart after a crash (the script skips saved pages).
CODE=$(cd "$(dirname "$0")/.." && pwd)  # this county folder
cd ${DALLAS_WORKDIR:?set DALLAS_WORKDIR}
for i in $(seq 1 60); do
  echo "RUN $i start $(date -u +%FT%TZ)"
  .venv/bin/python $CODE/capture/cityview_harvest.py status && { echo "STATUS_DONE $(date -u +%FT%TZ)"; exit 0; }
  echo "RUN $i exit=$? $(date -u +%FT%TZ); waiting 15 min"; sleep 900
done
echo GAVE_UP
