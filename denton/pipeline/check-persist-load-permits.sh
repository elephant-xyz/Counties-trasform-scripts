#!/bin/zsh
# Status of the TX/denton permits Persist load for atlas#273 (started 2026-12-02 7:02 PM PT). Key asked for, never printed.
printf 'Paste the System API key, then press Enter: '
read -s KEY; echo
curl -s -H "x-api-key: $KEY" "${SYSTEM_URL:?set SYSTEM_URL to the System account URL}/system/invocations/95e937f3-f1ef-46c4-8169-e7d958c6bf60/status" | head -c 800; echo
