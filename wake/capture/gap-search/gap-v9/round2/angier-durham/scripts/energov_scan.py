import os
"""Offline: scan the already-harvested Wake County EnerGov search rows (track-b/energov, no new requests)
for rows whose address equals an Angier/Durham target address, and report their MainParcel vs target PIN."""
import json, csv, re, sys, collections
def n(a): return re.sub(r'\s+', ' ', (a or '').upper().replace('"', '').split(',')[0]).strip()
T = os.environ['WAKE_WORK_DIR'] + '/track-e/gap-v9/angier-durham-no-permit.csv'
tg = {n(r['address']): r for r in csv.DictReader(open(T))}
tp = {r['pin']: r for r in tg.values()}
out = open(sys.argv[1], 'w'); c = collections.Counter(); seen = set()
for f in ['streets-run/permits.ndjson', 'full-run/permits.ndjson']:
    for l in open(os.environ['WAKE_WORK_DIR'] + '/track-b/energov/' + f):
        r = json.loads(l)
        ad = r.get('AddressDisplay') or (r.get('Address') or {}).get('FullAddress')
        k = n(ad); mp = (r.get('MainParcel') or '').replace('-', '').strip()
        if k in tg or mp in tp:
            key = (r.get('CaseNumber'), k)
            if key in seen: continue
            seen.add(key)
            t = tg.get(k) or tp.get(mp)
            c[(t['town'], 'addr' if k in tg else 'pin', mp == t['pin'])] += 1
            out.write(json.dumps({'file': f, 'case': r.get('CaseNumber'), 'type': r.get('CaseType'), 'status': r.get('CaseStatus'),
                                  'issue': r.get('IssueDate'), 'address': ad, 'main_parcel': mp, 'target_pin': t['pin'], 'target_addr': t['address']}) + '\n')
print(c)
