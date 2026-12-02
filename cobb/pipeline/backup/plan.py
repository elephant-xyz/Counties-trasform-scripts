#!/usr/bin/env python3
"""Plan deterministic shards and hash every file for the Cobb full-20261126 backup.

Reads lists/appraisal.all.tsv and lists/permits.all.tsv (path<TAB>size, C-sorted,
paths relative to DATA_DIR). Writes lists/<shard>.lst (one path per line, in tar
order) and MANIFEST.tsv (shard, path, size, sha256).
"""
import hashlib, os, sys
from concurrent.futures import ThreadPoolExecutor

STAGE = sys.argv[1]
DATA = sys.argv[2]           # .../runtime/data
RUNTIME = os.path.dirname(DATA.rstrip('/'))
LISTS = os.path.join(STAGE, 'lists')
APPRAISAL_CAP = 520 * 1024 * 1024   # uncompressed tar bytes; ~0.66 zstd ratio -> ~340 MB shards
PERMITS_CAP = 9 * 1024 ** 3          # permits compress ~97%, so this caps compressed far below 400 MB


def tar_cost(size):
    return 512 + ((size + 511) // 512) * 512


def read(name):
    rows = []
    with open(os.path.join(LISTS, name)) as f:
        for line in f:
            p, s = line.rstrip('\n').split('\t')
            rows.append((p, int(s)))
    return rows


shards = []  # (shard_name, base_dir_label, [(path,size)])

# Appraisal: group by parcel directory so a parcel never straddles shards.
app = read('appraisal.all.tsv')
cur, cur_bytes, cur_parcel = [], 0, None
groups = []
for p, s in app:
    parcel = p.split('/')[4]
    if parcel != cur_parcel:
        if cur_parcel is not None:
            groups.append(cur)
        cur, cur_parcel = [], parcel
    cur.append((p, s))
if cur:
    groups.append(cur)
batch, bbytes = [], 0
for g in groups:
    gb = sum(tar_cost(s) for _, s in g)
    if batch and bbytes + gb > APPRAISAL_CAP:
        shards.append(batch); batch, bbytes = [], 0
    batch.extend(g); bbytes += gb
if batch:
    shards.append(batch)
named = [(f'appraisal-{i:03d}.tar.zst', 'data', b) for i, b in enumerate(shards)]

perm = read('permits.all.tsv')
pb, pbytes, pshards = [], 0, []
for p, s in perm:
    c = tar_cost(s)
    if pb and pbytes + c > PERMITS_CAP:
        pshards.append(pb); pb, pbytes = [], 0
    pb.append((p, s)); pbytes += c
if pb:
    pshards.append(pb)
named += [(f'permits-{i:03d}.tar.zst', 'data', b) for i, b in enumerate(pshards)]

seed = 'seeds/cobb.csv'
named.append(('seed.tar', 'data', [(seed, os.path.getsize(os.path.join(DATA, seed)))]))
docs = 'docs/cobb-sources.yaml'
if os.path.exists(os.path.join(RUNTIME, docs)):
    named.append(('docs.tar', 'runtime', [(docs, os.path.getsize(os.path.join(RUNTIME, docs)))]))


def sha(args):
    base, p = args
    h = hashlib.sha256()
    with open(os.path.join(base, p), 'rb') as f:
        while True:
            b = f.read(1 << 20)
            if not b:
                break
            h.update(b)
    return h.hexdigest()


with open(os.path.join(STAGE, 'MANIFEST.tsv.tmp'), 'w') as man, ThreadPoolExecutor(16) as ex:
    man.write('shard\tpath\tsize\tsha256\n')
    for name, base_label, rows in named:
        base = DATA if base_label == 'data' else RUNTIME
        with open(os.path.join(LISTS, name + '.lst'), 'w') as lf:
            for p, _ in rows:
                lf.write(p + '\n')
        with open(os.path.join(LISTS, name + '.base'), 'w') as bf:
            bf.write(base + '\n')
        for (p, s), d in zip(rows, ex.map(sha, [(base, p) for p, _ in rows], chunksize=256)):
            man.write(f'{name}\t{p}\t{s}\t{d}\n')
        print(name, len(rows), sum(s for _, s in rows), flush=True)
os.replace(os.path.join(STAGE, 'MANIFEST.tsv.tmp'), os.path.join(STAGE, 'MANIFEST.tsv'))
