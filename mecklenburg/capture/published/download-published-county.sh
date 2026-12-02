#!/bin/bash
# Resumable download of the published packed county archive file (range resume; survives a network switch).
W="${MECKLENBURG_WORK_DIR:?set MECKLENBURG_WORK_DIR}"; cd "$W/work/county-v3"; C=bafybeiejlk3tmlknhms762qm3rlo5nhapwmck2skunkp366lq2u5gzvv2a; SIZE=10469598940
for i in $(seq 1 40); do
  curl -sS --http1.1 -C - --speed-limit 20000 --speed-time 60 -o published.car "https://ipfs.filebase.io/ipfs/$C"; got=$(stat -f %z published.car 2>/dev/null || echo 0)
  echo "$(date -u +%FT%TZ) attempt $i bytes $got"; [ "$got" = "$SIZE" ] && { echo DOWNLOAD_DONE; exit 0; }; sleep 20
done; echo DOWNLOAD_FAILED; exit 1
