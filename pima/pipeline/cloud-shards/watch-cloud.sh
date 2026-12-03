#!/bin/zsh
# Relaunches crashed shards; exits (one notification) when a shard crashes a 4th time
# or every shard has finished.
# Env: AWS_PROFILE, AWS_REGION, BUCKET, RUNS (space-separated run names), plus launch-shard.sh env.
D=${0:h}; B=s3://$BUCKET; C=${CLUSTER:-permit-shards}
touch $D/handled-tasks.txt
while true; do
  for t in $(aws ecs list-tasks --cluster $C --desired-status STOPPED --query 'taskArns[]' --output text 2>/dev/null); do
    grep -qx $t $D/handled-tasks.txt && continue
    read run shard code reason <<< "$(aws ecs describe-tasks --cluster $C --tasks $t --include TAGS --query 'tasks[0].[tags[?key==`run`].value|[0],tags[?key==`shard`].value|[0],containers[0].exitCode,containers[0].reason]' --output text)"
    echo $t >> $D/handled-tasks.txt
    echo "$(date '+%H:%M') $run shard $shard stopped exit=$code $reason" >> $D/watch-cloud.log
    [ "$code" = 0 ] && continue
    n=$(grep -c "$run shard $shard stopped" $D/watch-cloud.log)
    if [ $n -ge 4 ]; then echo "$run shard $shard crashed $n times: $reason"; exit 0; fi
    zsh $D/launch-shard.sh $run $shard >> $D/watch-cloud.log
  done
  running=$(aws ecs list-tasks --cluster $C --query 'length(taskArns)' --output text 2>/dev/null)
  line="$(date '+%H:%M') running=$running"
  for run in ${=RUNS}; do line="$line $run=$(aws s3 ls --recursive $B/$run/shards/ 2>/dev/null | grep -c '_ledger/work/')"; done
  echo $line >> $D/watch-cloud.log
  [ "$running" = 0 ] && { echo "all shards finished"; exit 0; }
  sleep 300
done
