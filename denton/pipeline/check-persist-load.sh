#!/bin/zsh
# Shows the status of the two TX/denton Persist loads started 2026-11-30 1:16 PM PT. Key asked for, never printed.
B=${SYSTEM_URL:?set SYSTEM_URL to the System account URL}/system/invocations
printf 'Paste the System API key, then press Enter: '
read -s KEY; echo
for n in "county f9cb513d-3f57-4243-b13f-5450e6ceee2d" "permits 5cfba123-73fe-470b-b73d-28403ff8c297"; do
  echo "== ${n% *}"
  curl -s -H "x-api-key: $KEY" "$B/${n#* }/status" | head -c 600; echo
done
