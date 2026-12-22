#!/bin/bash
# Usage: upload.sh <seconds> <input> <output-json> <log>
# Loads Filebase credentials only inside this process; enforces a wall-clock limit.
set -u
limit=$1 input=$2 out=$3 log=$4
set -a; . "$HOME/.collin-filebase.env"; set +a
start=$(date -u +%FT%TZ)
perl -e '$lim=shift @ARGV; $SIG{ALRM}=sub{kill "TERM", $pid; sleep 5; kill "KILL", $pid; exit 124}; $pid=fork; if(!$pid){exec @ARGV or exit 127} alarm $lim; waitpid $pid,0; exit($?>>8)' "$limit" \
  "$HOME/.local/elephant-cli-2/elephant-cli" upload "$input" --api https://rpc.filebase.io --output-json "$out" > "$log" 2>&1
code=$?
echo "{\"input\":\"$input\",\"started\":\"$start\",\"ended\":\"$(date -u +%FT%TZ)\",\"exit\":$code,\"limit_s\":$limit}"
exit $code
