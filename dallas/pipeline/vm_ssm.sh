#!/bin/bash
# Run a local shell script on the Dallas VM through SSM and print its output (short steps only).
set -u
export AWS_PROFILE=${AWS_PROFILE:?} AWS_REGION=us-east-1
IID=${IID:?set IID to the upload VM instance id}
script=$1; timeout=${2:-600}
params=$(python3 -c "import json,sys;print(json.dumps({'commands':[open(sys.argv[1]).read()],'executionTimeout':[sys.argv[2]]}))" "$script" "$timeout")
cid=$(aws ssm send-command --instance-ids $IID --document-name AWS-RunShellScript --parameters "$params" --query Command.CommandId --output text)
echo "command $cid"
while true; do
  st=$(aws ssm get-command-invocation --command-id $cid --instance-id $IID --query Status --output text 2>/dev/null)
  case "$st" in Success|Failed|Cancelled|TimedOut) break;; esac
  sleep 5
done
echo "status $st"
aws ssm get-command-invocation --command-id $cid --instance-id $IID --query StandardOutputContent --output text
aws ssm get-command-invocation --command-id $cid --instance-id $IID --query StandardErrorContent --output text | tail -20
