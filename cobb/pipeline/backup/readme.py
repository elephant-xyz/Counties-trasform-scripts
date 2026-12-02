#!/usr/bin/env python3
"""Write README.json for the Cobb full-20261126 raw-capture backup."""
import csv, datetime, hashlib, json, os, sys

STAGE, RUNTIME, BUCKET, PREFIX = sys.argv[1:5]
ENV = os.path.join(RUNTIME, '.env')

key, tdir = 'TRANSFORM_SCRIPTS_DIR_COBB', None
with open(ENV) as f:
    for line in f:
        if line.startswith(key + '='):
            tdir = line.split('=', 1)[1].strip().strip('"').strip("'")

# Content hash of the pinned scripts dir (sorted "sha256  relpath" lines, hashed).
lines = []
for root, _, files in os.walk(tdir):
    for fn in files:
        p = os.path.join(root, fn)
        with open(p, 'rb') as fh:
            lines.append(f"{hashlib.sha256(fh.read()).hexdigest()}  {os.path.relpath(p, tdir)}")
lines.sort()
tree_hash = hashlib.sha256(('\n'.join(lines) + '\n').encode()).hexdigest()

capture = dead = permits = 0
shard_files = {}
with open(os.path.join(STAGE, 'MANIFEST.tsv')) as f:
    r = csv.reader(f, delimiter='\t')
    next(r)
    for shard, path, size, _ in r:
        shard_files[shard] = shard_files.get(shard, 0) + 1
        if path.endswith('/capture.zip'):
            capture += 1
        elif path.endswith('/dead.json'):
            dead += 1
        elif path.startswith('artifacts/permits/'):
            permits += 1

shards = []
with open(os.path.join(STAGE, 'SHARDS.sha256')) as f:
    for line in f:
        h, name = line.split()
        shards.append({'name': name, 'bytes': os.path.getsize(os.path.join(STAGE, 'shards', name)),
                       'sha256': h, 'files': shard_files[name]})

readme = {
    'county': {'state': 'GA', 'county': 'cobb', 'fips': '13067'},
    'job': 'full-20261126',
    'created_at': datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
    'location': {'bucket': BUCKET, 'prefix': PREFIX, 'region': 'us-east-1', 'storage_class': 'STANDARD_IA'},
    'counts': {
        'parcels_with_capture': capture,
        'dead_parcels': dead,
        'permit_files': permits,
        'manifest_files': sum(shard_files.values()),
        'shards': len(shards),
    },
    'contents': {
        'appraisal': 'artifacts/appraisal/cobb/full-20261126/<parcel>/{capture.zip,page.full.html.gz,capture-receipt.json,dead.json}; '
                     'transformed.zip and other derived sidecars excluded; shards grouped by sorted parcel-id ranges, a parcel never spans shards',
        'permits': 'artifacts/permits/cobb/** (full-20261126 raw/status/extracted, permits-dev-20261125 bulk snapshots, pilot/smoke/skipcheck runs), *.tmp excluded',
        'seed': 'seeds/cobb.csv (seed.tar)',
        'docs': 'docs/cobb-sources.yaml (docs.tar; path is relative to the runtime dir, i.e. DATA_DIR/..)',
    },
    'format': {
        'tar': 'GNU tar, --format=gnu --no-recursion, members in C-sorted path order, uid/gid 0, mtime 2026-11-26T00:00:00Z, paths relative to DATA_DIR (docs.tar: relative to runtime dir)',
        'compression': '*.tar.zst: zstd -10 --long=27 (plain `zstd -d` decodes it; window is within the default limit). seed.tar and docs.tar are uncompressed.',
        'manifest': 'MANIFEST.tsv: shard, path, size, sha256 for every file. SHARDS.sha256: sha256sum format, one line per shard.',
        'object_metadata': 'each shard object carries x-amz-meta-sha256 = hex sha256 of the shard',
    },
    'transform_pin': {
        'env_key': key,
        'path': tdir,
        'repo': 'Counties-trasform-scripts',
        'commit': '6efc0ca',
        'commit_source': 'pinned dir name cobb-6efc0ca and runtime/docs/cobb-county-findings.md ("Transform pinned to a detached worktree at Counties-trasform-scripts 6efc0ca (land-use mapping pass)"); the dir is a plain copy, not a git checkout',
        'scripts_tree_sha256': tree_hash,
        'scripts_tree_sha256_method': 'sha256 of the sorted lines "<file sha256>  <path relative to the scripts dir>\\n"',
    },
    'atlas': {
        'pr': 'elephant-xyz/atlas#186',
        'archive_cid': 'baguqeeragaqgpeix2i3l4z7x3iockpich72gkgio5h6vc5pi435i5hws4ifa',
        'tables_root': 'baguqeeras5b2gm72vr3h6cet533co6atkc6lq5kexxtejin5i3dlmjs26h2q',
    },
    'shards': shards,
    'restore': [
        f'aws s3 cp --recursive s3://{BUCKET}/{PREFIX} ./restore/ && cd restore && sha256sum -c SHARDS.sha256',
        'for f in appraisal-*.tar.zst permits-*.tar.zst; do zstd -dc "$f" | tar -C "$DATA_DIR" -xf -; done',
        'tar -C "$DATA_DIR" -xf seed.tar; tar -C "$DATA_DIR/.." -xf docs.tar',
        'optionally verify: every MANIFEST.tsv row (path relative to DATA_DIR, docs/ relative to DATA_DIR/..) matches size and sha256',
        f'recreate the transform pin ({key}) from Counties-trasform-scripts at 6efc0ca and check scripts_tree_sha256',
        'then re-enqueue the same job (full-20261126) with the same seed: Parcel.process skips capture when capture.zip/receipt '
        'are present and re-transforms by hash, so derived files (transformed.zip etc.) are regenerated without hitting the source site',
    ],
}
with open(os.path.join(STAGE, 'README.json'), 'w') as f:
    json.dump(readme, f, indent=2)
    f.write('\n')
print(json.dumps(readme['counts']), tree_hash)
