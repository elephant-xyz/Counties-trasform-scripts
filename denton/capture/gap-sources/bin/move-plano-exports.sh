#!/bin/zsh
# Moves finished Plano chunk CSVs (plano-applied-*.csv) from ~/Downloads into raw/chunks.
setopt null_glob
D=~/oracle-jobs/tx-denton/permit-portals/gap-sources/plano-etrakit/raw/chunks; mkdir -p $D
while true; do
  for f in ~/Downloads/plano-applied-*.csv ~/Downloads/mgo-*.json; do
    [[ $(( $(date +%s) - $(stat -f %m "$f") )) -lt 3 ]] && continue
    case $f in *mgo-*) mv "$f" ~/oracle-jobs/tx-denton/permit-portals/gap-sources/mgo-connect/raw/ ;; *) mv "$f" $D/ ;; esac
  done
  sleep 10
done
