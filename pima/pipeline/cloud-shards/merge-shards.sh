#!/bin/zsh
# merge-shards.sh <run> <shard count> <local runs folder>: copy every shard's ledger into the local run folder.
# A permit saved by several shards keeps its largest copy. Ends by comparing counts with S3.
set -e
# Env: AWS_PROFILE, AWS_REGION, BUCKET.
run=$1; count=$2; runs=$3
src=s3://$BUCKET/$run/shards
seq 0 $((count - 1)) | xargs -P 5 -I{} aws s3 cp --only-show-errors --recursive $src/{}/_ledger $runs/$run/_ledger
python3 - $run $runs/$run $src <<'E'
import collections, os, subprocess, sys
run, local, src = sys.argv[1:]
listing = subprocess.run(["aws", "s3", "ls", "--recursive", src + "/"], capture_output=True, text=True, check=True).stdout
copies = collections.defaultdict(list)
for line in listing.splitlines():
    size, key = line.split(None, 3)[2:]
    shard, path = key.split("/shards/")[1].split("/", 1)
    if path.startswith("_ledger/"):
        copies[path].append((int(size), shard))
for path, found in copies.items():
    if len({size for size, _ in found}) > 1:
        subprocess.run(["aws", "s3", "cp", "--only-show-errors", f"{src}/{max(found)[1]}/{path}", f"{local}/{path}"], check=True)
missing = [p for p, f in copies.items() if not os.path.exists(f"{local}/{p}") or os.path.getsize(f"{local}/{p}") != max(f)[0]]
print(run, len(copies), "files in S3;", len(missing), "missing or different locally", missing[:3])
E
