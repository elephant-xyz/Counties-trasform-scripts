import os
"""Write candidates.ndjson (candidates only; nothing built) and not-proposed.ndjson (diagnostics)."""
import json, csv, collections as C
W = os.environ['WAKE_WORK_DIR'] + '/'; OUT = W + 'track-e/gap-v11/cary/'
T = {r['property_cid']: r for r in csv.DictReader(open(W + 'track-e/gap-v11/cary-no-permit.csv'))}
kc = {c['property_cid']: c for c in csv.DictReader(open(W + 'track-d/work/county_keys.csv'))}
att = C.defaultdict(set)
for r in csv.DictReader(open(OUT + 'work/v11-attached.csv')): att[r['permit_number']].add(r['property_cid'])
ul = {json.loads(l)['unit_cid']: json.loads(l) for l in open(W + 'track-b/v11/unit-links.ndjson')}
apr = [json.loads(l) for l in open(W + 'track-e/gap-v9/round2/cary/APPROVED-D31-D32.ndjson')]
apn = {(a['permit_number'], a['property_cid']) for a in apr}
out, notp = [], []
def base(n, cid):
    t = T[cid]; return {'permit_number': n, 'property_cid': cid, 'pin': t['pin'], 'segment': t['segment'], 'property_type': t['property_type'], 'year_built': t['year_built']}
# T1: approved (D31 / D32) but absent from the v11 build
for a in apr:
    if a['property_cid'] not in T: continue
    d = a['decision']; why = ('D31 links were not carried into the v11 build (no build script reads APPROVED-D31-D32.ndjson; none of the 25 D31 permit numbers is in the v11 tables)'
                              if d.startswith('D31') else 'unit link is in track-b/v11/unit-links.ndjson, but the transform copies only records already on the unit\'s OWN complex PIN; this permit sits on another PIN in v11')
    out.append({**base(a['permit_number'], a['property_cid']), 'tier': 'T1_approved_not_applied', 'decision': d, 'rule': a.get('rule'),
                'v11_permit_on_pins': sorted({kc[c]['pin'] for c in att.get(a['permit_number'], ()) if c in kc}), 'why_missing_from_v11': why, 'approved_record': a})
# T2: new under D34 (unit's own unique street address), from cands-raw
for l in open(OUT + 'work/cands-raw.ndjson'):
    x = json.loads(l); k = (x['permit_number'], x['property_cid'])
    if k in apn: continue
    srcpin = sorted({v['pin'].zfill(10) for v in x['variants'] if v['pin']})
    ev = {'variants': [{kk: v[kk] for kk in ('pin', 'addr1', 'addr2', 'zip', 'lat', 'lon', 'sources')} for v in x['variants']], 'source_pins': srcpin,
          'attached_in_v11_to_pins': sorted({kc[c]['pin'] for c in x['attached_elsewhere_v11'] if c in kc})}
    if x['rule'] == 'c_unit_d34' and not srcpin:
        out.append({**base(*k), 'tier': 'T2_new_D34_unit_own_address', 'rule': 'D34 (unit\'s own unique street address)', 'unit_address': kc[x['property_cid']]['ua'],
                    'flags': {'permit_attached_anywhere_in_v11': bool(x['attached_elsewhere_v11']), 'point_in_unit_complex_polygon': False,
                              'note': 'every variant point is one shared community geocode that falls in a neighbouring condo building parcel of the same development'}, 'evidence': ev})
    else:
        reason = ('source PIN names another parcel (PIN in source wins under the rules; P12 pattern)' if srcpin and x['pin'] not in srcpin
                  else 'other snapshots put the point in a different parcel (left out, D31 precedent)')
        notp.append({**base(*k), 'rule_tested': x['rule'], 'not_proposed_because': reason, 'points_in_other_parcels_pins': x.get('points_in_other_parcels_pins'), 'evidence': ev})
with open(OUT + 'candidates.ndjson', 'w') as f:
    for o in out: f.write(json.dumps(o) + '\n')
with open(OUT + 'work/not-proposed.ndjson', 'w') as f:
    for o in notp: f.write(json.dumps(o) + '\n')
s = C.defaultdict(lambda: [0, set()])
for o in out: s[(o['tier'], o.get('decision', ''), o['segment'])][0] += 1; s[(o['tier'], o.get('decision', ''), o['segment'])][1].add(o['property_cid'])
for k, (n, p) in sorted(s.items()): print(k, 'permits', n, 'properties', len(p))
print('total properties', len({o['property_cid'] for o in out}))
s2 = C.defaultdict(lambda: [0, set()])
for o in notp: s2[o['not_proposed_because']][0] += 1; s2[o['not_proposed_because']][1].add(o['property_cid'])
for k, (n, p) in s2.items(): print('NOT PROPOSED', k, n, len(p))
