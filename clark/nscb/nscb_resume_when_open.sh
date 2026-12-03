#!/bin/zsh
# Polite resume: one GET probe per hour; when the search page returns 200 again,
# resume the license harvest at 1 request / 3 s (a third of the rate that drew the 403).
cd ~/oracle-runtime/nscb-clark
URL="https://app.nvcontractorsboard.com/Clients/NVSCB/Public/ContractorLicenseSearch/ContractorLicenseSearch.aspx"
LOG=~/oracle-runtime/data/logs/nscb-clark-licenses-20261129.log
while true; do
  c=$(curl -s -o /dev/null -w "%{http_code}" -A "Mozilla/5.0" "$URL")
  echo "$(date -u +%FT%TZ) probe search page: HTTP $c" >> $LOG
  if [[ "$c" == "200" ]]; then
    python3 -E nscb_harvest.py --input ~/oracle-runtime/data/artifacts/licenses/clark/nscb/licenses-input.csv --min-interval 3.0 --floor 3.0 --tag full >> $LOG 2>&1
    rc=$?; echo "$(date -u +%FT%TZ) harvest exit $rc" >> $LOG
    [[ $rc -eq 0 ]] && grep -q '"error": 0' <(tail -1 $LOG) && exit 0
    [[ $(wc -l < ~/oracle-runtime/data/artifacts/licenses/clark/nscb/checkpoints/done.ndjson) -ge 13520 ]] && exit 0
  fi
  sleep 3600
done
