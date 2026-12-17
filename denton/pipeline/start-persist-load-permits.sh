#!/bin/zsh
# Starts the System flow atlas-county-persist-load for TX/denton property_improvement only
# (atlas#273 root baguqeera3ujhkakk…, index bafkreiby5t77…). Asks for the API key (hidden), never prints it.
set -u
URL=${SYSTEM_URL:?set SYSTEM_URL to the System account URL}/system/flows/atlas-county-persist-load/invocations
D=$HOME/oracle-jobs/tx-denton/publish
printf 'Paste the System API key, then press Enter: '
read -s KEY; echo
curl -s -w '\nHTTP %{http_code}\n' -X POST "$URL" -H "x-api-key: $KEY" -H "content-type: application/json" \
  --data @$D/persist-load-property_improvement.json | tee $D/persist-load-property_improvement.response.txt
