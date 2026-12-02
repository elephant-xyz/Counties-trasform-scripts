#!/bin/zsh
# Source cut of Maricopa permits v7 = v6's cut (Atlas PR 256), plus
#   * Peoria ACA (devservices.peoriaaz.gov): every window of the live harvest folder whose receipt is written (adds 2025-11 on);
#   * Chandler and Goodyear (aca-prod.accela.com queue, still running): the windows of years the queue has finished since the v6
#     snapshot (all month receipts written and the year's fetch-grid summary present). The year being harvested is left out.
# Read-only on the live harvest folders (APFS clones). Tempe ePermits stays at the v6 snapshot.
set -eu
H=${0:A:h}; C=${H:h:h}; DATA_DIR=${DATA_DIR:?set DATA_DIR}
M=$DATA_DIR/artifacts/permits/maricopa-az; V6=$M/v6/source-cut; V7=$M/v7/source-cut; LIVE=$M/v3/source
[[ -e $V7 ]] && { echo "$V7 exists"; exit 1; }
mkdir -p $M/v7; cp -ac $V6 $V7
: > $M/v7/cut-added.txt
for f in $LIVE/peoria-aca/grid/*.receipt.json; do b=${f:t:r:r}; [[ -e $V7/peoria-aca/grid/$b.receipt.json ]] && continue
  [[ -e $LIVE/peoria-aca/grid/$b.ndjson.gz ]] || continue
  cp -c $LIVE/peoria-aca/grid/$b.ndjson.gz $LIVE/peoria-aca/grid/$b.receipt.json $V7/peoria-aca/grid/; echo "peoria-aca $b" >> $M/v7/cut-added.txt; done
for c in chandler goodyear; do
  for s in $LIVE/$c/fetch-grid-*-01-01_*-12-31.json; do y=${${s:t}[12,15]}
    n=$(ls $LIVE/$c/grid | grep -c "^$y-.*\.receipt\.json$" || true); (( n == 12 )) || continue
    grep -q finished_at $s || continue
    for f in $LIVE/$c/grid/$y-*.receipt.json; do b=${f:t:r:r}; [[ -e $V7/$c/grid/$b.receipt.json ]] && continue
      cp -c $LIVE/$c/grid/$b.ndjson.gz $f $V7/$c/grid/; echo "$c $b" >> $M/v7/cut-added.txt; done
  done
done
date -u +%Y%m%dT%H%MZ > $M/v7/SNAPSHOT
cut -d' ' -f1 $M/v7/cut-added.txt | sort | uniq -c
