import os, sys, json, collections, random; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from base import *
k2p = collections.defaultdict(set)
for a in master():
    p = s(a.get('num_parent_parcel'))
    if p: k2p[portal_key(a)].add(p)
st = collections.Counter(); un = []; notg = []; P1 = set(); seen=set()
for l in open(os.path.join(W, 'capture', 'webpermit-listing', 'rows.ndjson')):
    r = json.loads(l)
    if r['permit'] in seen: continue
    seen.add(r['permit'])
    if r['permit'][0] not in 'EMPB': continue
    k = s(r.get('address')).upper(); ps = k2p.get(k)
    if not k: st['no_address'] += 1
    elif not ps: st['not_in_master'] += 1; un.append(r)
    elif len(ps) > 1: st['several'] += 1
    else:
        p = next(iter(ps))
        if p in G: P1.add(p); st['joined_G'] += 1
        else: st['joined_notG'] += 1; notg.append((r, p))
print(dict(st), 'P1', len(P1), 'P1 new vs P0', len(P1 - P0), 'P0|P1', len(P0 | P1))
random.seed(1)
for r in random.sample(un, 40): print('UN', r['address'])
for r, p in random.sample(notg, 15): print('NG', p, r['address'])
noaddr=[r for r in map(json.loads, open(os.path.join(W,'capture','webpermit-listing','rows.ndjson'))) if not s(r.get('address'))][:5]
print(noaddr)
