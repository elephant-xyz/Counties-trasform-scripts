#!/bin/zsh
# watch-cloud.sh <run>: keeps every unfinished shard of a run running. One without a summary
# in S3 and without a task is relaunched. Exits (one notification) when all shards finish, a
# shard needs a 4th relaunch, or AWS stops answering.
# Env: BUCKET plus the launch-shard.sh env. Watch one run at a time.
D=${0:h}; R=$1; B=$BUCKET; N=$SHARD_COUNT; C=${CLUSTER:-permit-shards}
typeset -A tries; misses=0
while true; do
  if ! arns=$(aws ecs list-tasks --cluster $C --query 'taskArns[]' --output text 2>/dev/null); then
    misses=$((misses + 1)); [ $misses -ge 3 ] && { echo "AWS not answering (login expired?); shards keep running, crashes retry in place"; exit 0; }
    sleep 300; continue
  fi
  misses=0; running=" "
  [ -n "$arns" ] && [ "$arns" != None ] && running=" $(aws ecs describe-tasks --cluster $C --tasks ${=arns} --include TAGS --query 'tasks[].tags[?key==`shard`].value[]' --output text | tr '\t\n' '  ') "
  done=0
  for i in $(seq 0 $((N - 1))); do
    [[ $running == *" $i "* ]] && continue
    aws s3 ls s3://$B/$R/shards/$i/backfill-summary.json > /dev/null && { done=$((done + 1)); continue; }
    tries[$i]=$((${tries[$i]:-0} + 1))
    [ ${tries[$i]} -ge 4 ] && { echo "shard $i needs a 4th relaunch"; exit 0; }
    echo "$(date '+%H:%M') relaunch shard $i: $(zsh $D/launch-shard.sh $R $i)" >> $D/watch-cloud.log
  done
  echo "$(date '+%H:%M') running=$(echo $running | wc -w | tr -d ' ') finished=$done" >> $D/watch-cloud.log
  [ $done = $N ] && { echo "all shards finished"; exit 0; }
  sleep 300
done
