#!/bin/zsh
# Wait for the permit transform shards, gather every shard's group zips into one group dir (resume shards out-r* win),
# then run the Property Improvement publish pipeline.
set -u
D=$HOME/oracle-jobs/tx-denton/publish/permits-v7
while pgrep -f denton-merged-permits-transform >/dev/null; do sleep 15; done
echo "$(date '+%F %I:%M %p') transform shards done"
grep -l Traceback $D/shards/log-*.txt && { echo "STOP: a resume shard failed"; exit 1; }
mkdir -p $D/group
for o in $D/shards/out-[0-9]; do
  find $o/group -name '*.zip' -exec mv -f {} $D/group/ \;
done
echo "$(date '+%F %I:%M %p') group zips: $(ls $D/group | wc -l)"
python3 -I -c "
import json,glob,collections
t=collections.Counter()
for f in glob.glob('$D/shards/out-*/summary.json'):
    d=json.load(open(f)); t['properties']+=d.get('properties',0); t['permits']+=d.get('permits',0); t['skipped_no_source_url']+=d.get('skipped_no_source_url',0)
print(dict(t))"
cd $HOME/oracle-jobs/tx-denton/publish && ./run-group.sh property_improvement $D/group $HOME/oracle-jobs/tx-denton/publish/permits-pub-v7
