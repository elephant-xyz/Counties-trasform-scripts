"""Sold-permit rows whose type code v4 excludes as 'not property work': per type code, rows, joined accounts and accounts
not in v4. Reads the raw exports only (owner column not read)."""
import sys, os, csv, glob, json, collections
sys.path.insert(0, os.path.dirname(__file__)); import v5lib
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'v4'))
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'v4', 'count-houston-soldpermits.py')).read()
import re; WORK = set(re.findall(r"'([A-Z0-9]{2})':", src[src.index('WORKTYPES'):src.index('idx = Index')]))
idx = v5lib.index(); have = v5lib.have(); rows = collections.Counter(); acc = collections.defaultdict(set); ex = {}; desc = collections.defaultdict(collections.Counter); seen = set()
for f in sorted(glob.glob(f'{v5lib.R}/repair/harris-tx-permits-v4/source/houston-soldpermits/raw/*/*.csv')):
    z = os.path.basename(os.path.dirname(f))
    for r in csv.reader(open(f, encoding='latin1')):
        if len(r) < 7: continue
        pn, d, addr, pdesc, pt = r[0].strip(), r[1].strip(), r[3].strip(), r[4].strip(), r[6].strip()
        if pt in WORK or (pn, pt, addr) in seen: continue
        seen.add((pn, pt, addr)); rows[pt] += 1; desc[pt][d] += 1
        a, m = idx.join(addr, z)
        if a: acc[pt].add(a)
out = []
for pt, n in rows.most_common(40):
    out.append((pt, n, len(acc[pt]), len(acc[pt] - have), desc[pt].most_common(2)))
    print(pt, n, len(acc[pt]), len(acc[pt] - have), desc[pt].most_common(2))
allnew = set().union(*acc.values()) - have
print('all excluded types: accounts not in v4', len(allnew))
json.dump({'by_type': out, 'all_new': len(allnew)}, open(f'{v5lib.V5}/work/soldpermit-excluded-types.json', 'w'), indent=1)
for pt in acc: open(f'{v5lib.V5}/work/new-sold-excluded-{pt}.txt', 'w').write('\n'.join(sorted(acc[pt] - have)) + '\n') if len(acc[pt] - have) >= 300 else None
