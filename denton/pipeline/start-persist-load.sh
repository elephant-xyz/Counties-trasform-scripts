#!/bin/zsh
# Starts the System flow atlas-county-persist-load for TX/denton (county, then property_improvement).
# Asks for the environment API key (hidden) and never prints it.
set -u
URL=${SYSTEM_URL:?set SYSTEM_URL to the System account URL}/system/flows/atlas-county-persist-load/invocations
D=$HOME/oracle-jobs/tx-denton/publish
printf 'Paste the System API key, then press Enter: '
read -s KEY; echo
for g in county property_improvement; do
  echo "== $g"
  curl -s -w '\nHTTP %{http_code}\n' -X POST "$URL" -H "x-api-key: $KEY" -H "content-type: application/json" \
    --data @$D/persist-load-$g.json | tee $D/persist-load-$g.response.txt
done
