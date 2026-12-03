#!/usr/bin/env python3
"""Stream the DCAD certified Prodigy JSON export (zip, one JSON array) and write every
property's permits[] entry to JSON Lines, one row per permit, keyed by pID. Never unpacks to disk.
usage: denton-dcad-permits-extract.py <certified.zip> <out.jsonl>"""
import json, sys, zipfile, collections, ijson
zpath, out = sys.argv[1], sys.argv[2]
z = zipfile.ZipFile(zpath)
name = max(z.infolist(), key=lambda i: i.file_size).filename
cols = None; n_prop = n_with = n_perm = 0
by_issuer = collections.Counter(); by_year = collections.Counter(); by_type = collections.Counter()
with z.open(name) as f, open(out, 'w') as o:
    for p in ijson.items(f, 'item', use_float=True):
        n_prop += 1
        perms = p.get('permits') or []
        if perms: n_with += 1
        for q in perms:
            row = {'pID': p.get('pID'), 'propType': p.get('propType'), **q}
            if cols is None: cols = list(row.keys())
            o.write(json.dumps(row, default=str) + '\n'); n_perm += 1
            by_issuer[str(q.get('issuer'))] += 1; by_type[str(q.get('permitType'))] += 1
            by_year[str(q.get('issueDate') or '')[:4]] += 1
        if n_prop % 50000 == 0: print(f'{n_prop} properties, {n_perm} permits', flush=True)
print(f'properties {n_prop}; with permits {n_with}; permits {n_perm}')
print('first-row columns:', cols)
print('by issuer:'); [print(f'  {c:8d} {k}') for k, c in by_issuer.most_common(80)]
print('by year:', sorted(by_year.items()))
print('by type (top 30):'); [print(f'  {c:8d} {k}') for k, c in by_type.most_common(30)]
