#!/bin/zsh
# launch-shard.sh <run> <index>: start one shard of a staged permit run on Fargate.
# Env: AWS_PROFILE, AWS_REGION, CLUSTER (default permit-shards), SUBNETS (comma-separated
# public subnets), PLAN_DIGEST (the plan's planDigest), SHARD_COUNT.
aws ecs run-task --cluster ${CLUSTER:-permit-shards} --launch-type FARGATE --task-definition permit-shard \
  --network-configuration "awsvpcConfiguration={subnets=[$SUBNETS],assignPublicIp=ENABLED}" \
  --overrides "{\"containerOverrides\":[{\"name\":\"shard\",\"environment\":[{\"name\":\"RUN\",\"value\":\"$1\"},{\"name\":\"PLAN_DIGEST\",\"value\":\"$PLAN_DIGEST\"},{\"name\":\"SHARD\",\"value\":\"$2/$SHARD_COUNT\"}]}]}" \
  --tags key=project,value=pima-permits key=run,value=$1 key=shard,value=$2 --query 'failures[0].reason' --output text
