#!/bin/bash
# Poll the upload VM (via SSM, every 2 min) with a status script until a pattern appears; print the final status.
# Usage: IID=<instance> vm_wait_for.sh '<pattern>' <status-script.sh>
pat=$1; status=$2
CODE=$(cd "$(dirname "$0")/.." && pwd)
while true; do
  out=$("$CODE/pipeline/vm_ssm.sh" "$status" 60 2>&1)
  echo "$out" | grep -qE "$pat" && { echo "$out"; exit 0; }
  sleep 120
done
