#!/usr/bin/env bash
# One read-only look at the Clark permits Persist load run's full detail (current step, history). Key typed, never saved.
set -uo pipefail
D=https://soofi-safavi.account.prismteam.ai
ID=$(cat "$HOME/oracle-runtime/data/publish/clark/persist-load-invocation.txt")
OUT="$HOME/oracle-runtime/logs/clark-persist-load-detail.json"
read -r -s -p "soofi-safavi API key: " K; echo
curl -sS -H "x-api-key: $K" "$D/system/invocations/$ID" | jq 'del(.. | .apiKey?, .token?)' > "$OUT"
echo "Saved to $OUT"; jq -c '{status, step: (.currentStep // .step // .state // null)}' "$OUT" 2>/dev/null
