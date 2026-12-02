#!/usr/bin/env python3
"""Apex rows in the saved slice pages that v11 does not hold at all (mostly 1999-2006 YY+8 numbers that eSuite's 'contains'
number search returned on other slices and the harvester dropped). Linked here by the approved eSuite address rule only
(c unique property / d unit). Read-only, no requests. Output: work/d29-extra-links.ndjson, work/d29-extra-summary.json"""
import csv, json, re, collections as C
from pathlib import Path
HERE = Path(__file__).resolve().parent; src = (HERE / 'link-candidates.py').read_text()
ns = {'__file__': str(HERE / 'link-candidates.py')}; exec(compile(src[:src.index('# ---- v11 state ----')], 'lc', 'exec'), ns)
addr_link, esuite_type, props = ns['addr_link'], ns['esuite_type'], ns['props']; W = HERE.parent / 'work'
rid, nums = set(), set()
for r in csv.DictReader(open(W / 'v11-apex-source-ids.csv')): rid.add(r['request_identifier']); nums.add(r['permit_number'])
covered = set()
with open(W / 'v11-all-ids.csv', newline='') as f:
    for r in csv.DictReader(f): covered.add(r['property_cid'])
tg = {t['property_cid'] for t in csv.DictReader(open(HERE.parent.parent / 'apex-no-permit.csv'))}
out = []; t = C.Counter()
for l in open(W / 'permits-esuite-reparse.ndjson'):
    x = json.loads(l); n = x['number']
    if not n or f"{n}|{x['detail_id']}" in rid or n in nums: continue
    t['rows_not_in_v11'] += 1
    if esuite_type(x['type'] or '') is None: t['type_excluded'] += 1; continue
    z = (re.search(r'(\d{5})(?:-\d{4})?\s*$', x['address'] or '') or [None, None])[1]
    rule, cid, pin, det = addr_link(x['address'], z)
    if not cid: t['not_linked:' + (det.split(' (')[0].split(';')[0] if not rule else 'one_pin_multi_property')] += 1; continue
    st = 'gap_property' if cid in tg else 'already_covered_property' if cid in covered else 'uncovered_property_outside_apex_gap_list'
    t['linked:' + st] += 1
    out.append(dict(x, rule=rule, property_cid=cid, pin=pin, match=det, target_state=st))
with open(W / 'd29-extra-links.ndjson', 'w') as f:
    for o in out: f.write(json.dumps(o) + '\n')
t['distinct_properties_linked'] = len({o['property_cid'] for o in out})
t['years'] = dict(C.Counter(('19' if o['number'][:2] == '99' else '20') + o['number'][:2] if '-' not in o['number'] else o['number'][:4] for o in out))
json.dump(t, open(W / 'd29-extra-summary.json', 'w'), indent=1); print(json.dumps(t, indent=1))
