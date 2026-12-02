#!/usr/bin/env bash
# usage: monitor.sh <samples> <interval_s>   (ORACLE_RUNTIME_DIR = the Oracle runtime folder)
cd "${ORACLE_RUNTIME_DIR:?set ORACLE_RUNTIME_DIR}" || exit 1
A=data/artifacts/appraisal/cobb/full-20261126; L=data/logs/services.log
N=${1:-8}; IV=${2:-180}; prevErr=$(grep -c 'Error:' $L)
for s in $(seq 0 $((N-1))); do
  [ $s -gt 0 ] && /usr/bin/sleep $IV
  ready=$(find $A -maxdepth 2 -name ready.json | wc -l); dead=$(find $A -maxdepth 2 -name dead.json | wc -l)
  rNew=$(find $A -maxdepth 2 -name ready.json -mmin -3 | wc -l)
  mapfile -t rc < <(find $A -maxdepth 2 -name capture-receipt.json -mmin -3)
  cNew=${#rc[@]}; nonCap=0; multi=0
  if [ $cNew -gt 0 ]; then
    read nonCap multi < <(printf '%s\0' "${rc[@]}" | xargs -0 jq -s -r '[ (map(select(.outcome!="captured"))|length), (map(select((.attempts|length)>1))|length) ] | @tsv')
  fi
  err=$(grep -c 'Error:' $L); dErr=$((err-prevErr)); prevErr=$err
  top=$(grep -o 'Error:.*' $L | cut -c1-90 | sort | uniq -c | sort -rn | head -3 | sed 's/^ *//' | tr '\n' '|')
  inv=$(curl -s localhost:19070/query --json '{"query":"select target_service_name, status, count(*) c from sys_invocation where status != '\''completed'\'' group by 1,2 order by 1,2"}' | jq -r '[.rows[] | "\(.target_service_name)/\(.status)=\(.c)"] | join(" ")')
  echo "$(date +%T) ready=$ready dead=$dead remaining=$((266553-ready-dead)) | new3m ready=$rNew receipts=$cNew nonCaptured=$nonCap multiAttempt=$multi | Error:+$dErr (total $err) top=[$top] | inv: $inv"
done
