#!/usr/bin/env python3
"""Union of new accounts across the v4 Houston sources (+ the held-data option: HCAD permits.txt rows v3 dropped)."""
import os, gzip, json, collections
V4 = os.path.join(os.environ['HARRIS_REPAIR_DIR'], 'repair', 'harris-tx-permits-v4'); W = f'{V4}/work-houston'; R = os.path.dirname(os.path.dirname(V4))
have = set(open(f'{W}/have.txt').read().split()); city = {}
for l in open(f'{W}/roll.tsv', encoding='utf-8'):
    a = l.split('\t'); city[a[0]] = a[2]
S = {}
S['houston-soldpermits'] = {l.split('\t')[5] for l in gzip.open(f'{W}/soldpermits-joined.tsv.gz', 'rt') if l.split('\t')[5]} - have
for s in ['hgac-ossf', 'houston-pd-sidewalk-2020-2023']:
    S[s] = set(open(f'{W}/{s}-new-accounts.txt').read().split())
# held data: valid HCAD permits.txt rows (agency set, category not 50/16/35/09/39) on accounts v3 left without a permit
bad = {'50', '16', '35', '09', '39'}; h = set()
with open(f'{R}/repair/harris-tx/source/full/Real_acct_owner/permits.txt', encoding='latin1') as f:
    next(f)
    for l in f:
        x = l.split('\t'); a, ag, cat = x[0].strip(), x[2].strip(), x[6].strip()
        if a not in have and ag not in ('', '000') and cat not in bad: h.add(a)
S['held: hcad-rows-dropped-by-v3'] = h
u = set().union(*[v for k, v in S.items() if not k.startswith('held')])
res = {k: {'new': len(v), 'points': round(100 * len(v) / 1583000, 2)} for k, v in S.items()}
res['union_new_sources'] = {'new': len(u), 'points': round(100 * len(u) / 1583000, 2), 'houston_postal': sum(1 for a in u if city.get(a) == 'HOUSTON')}
ua = u | h; res['union_including_held_option'] = {'new': len(ua), 'points': round(100 * len(ua) / 1583000, 2)}
json.dump(res, open(f'{W}/union-counts.json', 'w'), indent=1); print(json.dumps(res, indent=1))
