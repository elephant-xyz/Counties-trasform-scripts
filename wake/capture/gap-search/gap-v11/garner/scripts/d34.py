#!/usr/bin/env python3
import os
"""D34 (unit-addressed rule, approved for ALL towns 2026-11-29) applied to Garner targets. v11's build-units.py took unit
links only from the Raleigh/Cary/Wake Forest/Morrisville round-2 files, so no Garner unit was linked.
A candidate = a permit ALREADY in v11 on the target's own PIN (complex parcel) whose printed address names this unit:
  (a) same street full key and the same unit as the target (unit printed), and that (street, unit) is one county property;
  (b) same street full key, no unit printed, and that street address belongs to exactly one county property (the unit's
      own unique street address).
Same tests as Cary D32 / Raleigh c1-c2. Report-only: writes work/d34-candidates.ndjson.
"""
import csv, json, re, collections as C
from pathlib import Path
W = Path(os.environ['WAKE_WORK_DIR']); OUT = W / 'track-e/gap-v11/garner'; R2 = W / 'track-e/gap-v9/round2/garner'
ns = {}; exec(compile((R2 / 'scripts/link-normalized.py').read_text().split('\ndef main')[0], 'ln', 'exec'), ns)
addr_key, normalise, load_index = ns['addr_key'], ns['normalise'], ns['load_index']
full, loose, names, prop = load_index()
def nu(u): return re.sub(r'^0+(?=\w)', '', re.sub(r'[^A-Z0-9]', '', (u or '').upper())) or None
def lk(a):
    t, _ = normalise(a, names); kf, kl, u = addr_key(t)
    if kf: kf = ' '.join([kf.split()[0].lstrip('0') or '0'] + kf.split()[1:])
    return kf, u
kcount = C.Counter(); kucount = C.Counter()
for c in prop.values():
    if c['k_full']: kcount[c['k_full']] += 1; kucount[(c['k_full'], nu(c['unit']))] += 1
pinperm = C.defaultdict(set)
pp = {r['property_cid']: r['pin'] for r in csv.DictReader(open(OUT / 'work/pin-props.csv'))}
for r in csv.DictReader(open(OUT / 'work/pin-permits.csv')): pinperm[pp[r['property_cid']]].add(r['permit_number'])
out = []
for l in open(OUT / 'work/trace.ndjson'):
    t = json.loads(l); c = prop.get(t['property_cid'])
    if not c: continue
    tkf, tu = c['k_full'], nu(c['unit'])
    seen = set()
    for h in t['hits']:
        if h['by'] != 'address' or h['src'] == 'wellseptic': continue
        num = str(h.get('num'))
        if num not in pinperm[t['pin']] or num in seen: continue      # must already sit on the target's own PIN in v11
        hkf, hu = lk(h['addr']); hu = nu(hu) or nu(h.get('unit'))
        if hkf != tkf: continue
        rule = None
        if hu and tu and hu == tu and kucount[(tkf, tu)] == 1: rule = 'D34a_unit_named'
        elif not hu and kcount[tkf] == 1:
            tail = (h['addr'] or '').split(',', 1)[1] if ',' in (h['addr'] or '') else ''
            rule = 'D34b_own_unique_street_address' if not re.search(r'(?i)\b(unit|apt|ste|suite|bldg|#)\b|#', tail) else 'FLAG_unit_text_after_comma'
        if not rule: continue
        seen.add(num)
        out.append(dict(rule=rule, property_cid=t['property_cid'], pin=t['pin'], target_address=t['address'], segment=t['segment'],
                        property_type=t['property_type'], permit_number=num, source=h['src'], printed_address=h['addr'],
                        case_type=h.get('case_type') or h.get('type'), status=h.get('status'), issued=h.get('issued'),
                        unit_printed=hu, unit_target=tu, county_properties_at_street_address=kcount[tkf], cancelled_or_withdrawn=bool(re.search(r'(?i)cancel|withdraw|void|expired', h.get('status') or ''))))
with open(OUT / 'work/d34-candidates.ndjson', 'w') as f:
    for r in out: f.write(json.dumps(r) + '\n')
print(len(out), 'permit links;', len({r['property_cid'] for r in out}), 'properties;', C.Counter(r['rule'] for r in out), C.Counter(r['source'] for r in out), C.Counter(r['segment'] for r in {x['property_cid']: x for x in out}.values()))
