"""Harris County Engineer Culvert_Permit_History: rows whose permit number / ID is not in the held IssuedPermits rows,
joined by address (v4 rules) else by point in exactly one parcel; new accounts vs the v4 set."""
import sys, os, gzip, json, re, collections
sys.path.insert(0, os.path.dirname(__file__)); import v5lib
held = set(); heldid = set()
with gzip.open(f'{v5lib.R}/repair/harris-tx-permits-v3/source/harris-county/rows.ndjson.gz', 'rt') as f:
    for l in f:
        a = json.loads(l)['attributes']; held.add(a.get('PERMITNUMBER')); heldid.add(a.get('ID'))
sp = {}
for l in gzip.open(f'{v5lib.V5}/work/spatial-culvert.ndjson.gz', 'rt'):
    r = json.loads(l); sp[r['oid']] = r.get('acct')
idx = v5lib.index(); have = v5lib.have(); t = collections.Counter(); accts = set(); out = []
with gzip.open(f'{v5lib.V5}/source/hc-culvert-permits/rows.ndjson.gz', 'rt') as f:
    for l in f:
        a = json.loads(l)['attributes']; t['rows'] += 1
        if a['PERMITNUMBER'] in held: t['held_by_permit_number'] += 1; continue
        if a['ID'] in heldid: t['held_by_id'] += 1; continue
        t['not_held'] += 1
        addr = re.sub(r'\sTX\s+(\d{5})\s*$', r' \1', a['FULLADDRESS'] or '')
        acct, m = idx.join(addr); s = sp.get(a['OBJECTID'])
        if acct and s: t['addr_and_point_agree' if acct == s else 'addr_and_point_differ'] += 1
        if acct: t['join_' + m] += 1
        elif s: acct = s; t['join_point_in_parcel'] += 1
        else: t['unjoined_' + m] += 1
        if acct: accts.add(acct); out.append(acct)
new = accts - have
open(f'{v5lib.V5}/work/new-culvert.txt', 'w').write('\n'.join(sorted(new)) + '\n')
city = collections.Counter(idx.info[a][1] for a in new)
print(json.dumps({'totals': dict(t), 'joined_permits': len(out), 'joined_accounts': len(accts), 'new_accounts': len(new), 'points': round(100 * len(new) / v5lib.DENOM, 3), 'new_by_city': city.most_common(8)}))
