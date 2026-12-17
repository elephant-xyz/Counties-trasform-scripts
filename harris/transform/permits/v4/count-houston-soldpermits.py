#!/usr/bin/env python3
"""Join City of Houston sold permits (source/houston-soldpermits/raw/<zip>/<yyyymm>.csv) to HCAD accounts and count
accounts not already holding a permit in v3 (work-houston/roll.tsv 'have'). Writes work-houston/soldpermits-joined.tsv.gz."""
import sys, os, csv, glob, gzip, json, collections
sys.path.insert(0, os.path.dirname(__file__)); from houston_addr import Index
V4 = os.path.join(os.environ['HARRIS_REPAIR_DIR'], 'repair', 'harris-tx-permits-v4')
WORK = f'{V4}/work-houston'
# permit types that are work on a property (PERMIT_TYPE code); billing, renewals, fees, reviews, signs, CO excluded
WORKTYPES = {'11':'electrical','12':'plumbing','13':'building','14':'mechanical','SD':'demolition','15':'sidewalk/driveway','SE':'structural emergency','SF':'structural emergency','SG':'structural emergency',
 'E1':'electrical','E2':'electrical','A1':'mechanical','P1':'plumbing','P2':'plumbing','P3':'plumbing','PG':'plumbing (gas)','SU':'solar','RF':'roofing','AT':'mechanical','AP':'mechanical (appliance)',
 'AR':'mechanical (refrigeration)','4P':'plumbing','4S':'building','ES':'electrical','GS':'building','SV':'paving','FG':'grading/fill','OL':'fire alarm','FP':'fire sprinkler','V1':'elevator','FB':'building','FA':'building','FJ':'building','OB':'building'}
idx = Index(f'{WORK}/roll.tsv')
tot = collections.Counter(); meth = collections.Counter(); new = set(); joined = set(); newby = collections.defaultdict(set)
newcity = collections.Counter(); seen = set()
out = gzip.open(f'{WORK}/soldpermits-joined.tsv.gz', 'wt')
for f in sorted(glob.glob(f'{V4}/source/houston-soldpermits/raw/*/*.csv')):
    ym = os.path.basename(f)[:6]
    for r in csv.reader(open(f, encoding='latin1')):
        if len(r) < 7: tot['short_row'] += 1; continue
        pn, desc, _owner, addr, pdesc, val, pt = [x.strip() for x in r[:7]]
        key = (pn, pt, addr)
        if key in seen: tot['dup'] += 1; continue
        seen.add(key); tot['rows'] += 1
        kind = WORKTYPES.get(pt)
        if not kind: tot['not_work'] += 1; continue
        tot['work_rows'] += 1
        a, m = idx.join(addr, os.path.basename(os.path.dirname(f))); meth[m] += 1
        out.write('\t'.join([ym, pn, pt, desc, addr, a or '', m]) + '\n')
        if not a: continue
        joined.add(a)
        if not idx.info[a][0]:
            new.add(a); newby[kind].add(a)
for a in new: newcity[idx.info[a][1]] += 1
out.close()
res = {'totals': dict(tot), 'join_methods': dict(meth), 'joined_accounts': len(joined), 'new_accounts': len(new),
       'new_points_of_1583000': round(100 * len(new) / 1583000, 2), 'new_by_kind_any': {k: len(v) for k, v in sorted(newby.items(), key=lambda x: -len(x[1]))},
       'new_by_postal_city': dict(newcity.most_common(15))}
json.dump(res, open(f'{WORK}/soldpermits-counts.json', 'w'), indent=1); print(json.dumps(res, indent=1))
