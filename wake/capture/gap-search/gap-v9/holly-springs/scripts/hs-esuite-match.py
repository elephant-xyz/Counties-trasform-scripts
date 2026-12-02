#!/usr/bin/env python3
import os
"""Holly Springs eSuite rows -> parsed permit NDJSON + target-list coverage.
Address linking uses the SAME strict rule and code path as track-b/scripts/esuite-match.py (read-only import of
track-d addrkey.py and track-d/work/county_keys.csv): full key, then loose key, ZIP narrows; accepted only when the
address names exactly one property, or one PIN shared by several properties (condo). Nothing is relinked in the
published data; this only measures what the new source adds.
Usage: hs-esuite-match.py <harvest-dir> <out-ndjson> <out-summary.json>
"""
import csv, json, re, sys, collections as C
from pathlib import Path
HERE = Path(__file__).resolve().parent; ROOT = Path(os.environ['WAKE_WORK_DIR'])
TB, TD = ROOT / 'track-b', ROOT / 'track-d'
BASE = 'https://esuite.hollyspringsnc.us/eSuite.Permits/AdvancedSearchPage/AdvancedSearch.aspx'
_src = (TD / 'scripts/addrkey.py').read_text().split('\ninp, col, outp')[0]; _ns = {}; exec(compile(_src, 'addrkey.py', 'exec'), _ns); addr_key = _ns['key']
full, loose = C.defaultdict(list), C.defaultdict(list)
with open(TD / 'work/county_keys.csv', newline='') as f:
    for c in csv.DictReader(f):
        if c['k_full']: e = (c['pin'], c['property_cid'], c['zip'] or None); full[c['k_full']].append(e); loose[c['k_loose']].append(e)
TOWNS = ['FUQUAY VARINA', 'FUQUAY-VARINA', 'HOLLY SPRINGS', 'NEW HILL', 'WAKE FOREST', 'APEX', 'CARY', 'RALEIGH', 'GARNER', 'WILLOW SPRING', 'WILLOW SPRINGS', 'ANGIER', 'MORRISVILLE', 'FUQUAY', 'VARINA']

def split(a):
    a = ' '.join((a or '').upper().split()); zip_ = None
    m = re.search(r',?\s*NC\s+(\d{5})(?:-\d{4})?$', a)
    if m: zip_ = m.group(1); a = a[:m.start()].rstrip(', ')
    for t in sorted(TOWNS, key=len, reverse=True):
        if a.endswith(' ' + t): a = a[: -len(t)].rstrip(', '); break
    return a or None, zip_

def match(street, zip_):
    kf, kl, _ = addr_key(street) if street else (None, None, None)
    if not kf or kf.split()[0] == '0': return None, set(), 'no_usable_address'
    cand = full.get(kf) or loose.get(kl)
    if not cand: return None, set(), 'no_match'
    if zip_ and any(z == zip_ for _, _, z in cand): cand = [e for e in cand if e[2] == zip_]
    pins = {p for p, _, _ in cand}; props = {pc for _, pc, _ in cand}
    if len(pins) == 1: return next(iter(pins)), props, ('unique' if len(props) == 1 else 'one_pin_multi_property')
    return None, set(), 'ambiguous_multi_pin'

hd, outp, summp = Path(sys.argv[1]), sys.argv[2], sys.argv[3]
targets = {r['property_cid']: r for r in csv.DictReader(open(ROOT / 'track-e/gap-v9/holly-springs-no-permit.csv'))}
tpin = C.defaultdict(set)
for cid, r in targets.items(): tpin[r['pin']].add(cid)
# receipts: map each leaf token to the exact search request(s) that returned its rows
leaf_req = {}
for l in open(hd / 'receipts.ndjson'):
    x = json.loads(l)
    if 'url' in x and x.get('status') == 200 and 'permitNumber=' in x['url']:
        m = re.search(r'permitNumber=([^&]*)', x['url']); tok = m.group(1).replace('%2D', '-')
        leaf_req.setdefault(tok, {'url': x['url'], 'fetched_at': x['fetched_at'], 'sha256': x['sha256'], 'page_file': f"pages/{x['n']:05d}.html.gz"})
cls, hit_cid, by_year, n, types = C.Counter(), C.defaultdict(list), C.Counter(), 0, C.Counter()
with open(outp, 'w') as o:
    for l in open(hd / 'rows.ndjson'):
        x = json.loads(l); n += 1
        pin, props, k = match(*split(x['address'])); cls[k] += 1
        yr = x['number'][:4]; by_year[yr] += 1; types[x['type']] += 1
        tcids = sorted(props & set(targets)) if pin else []
        for cid in tcids: hit_cid[cid].append(x['number'])
        o.write(json.dumps({'source': 'Town of Holly Springs eSuite Public Information Search', 'permit_number': x['number'], 'permit_type': x['type'],
            'status': x['status'], 'issue_date': None, 'application_year_from_number': yr, 'address': x['address'], 'pin': pin,
            'link_rule': k, 'linked_property_cids': sorted(props) if pin else [], 'target_property_cids': tcids, 'esuite_detail_id': x.get('detail_id'),
            'request': {**leaf_req.get(x['leaf'], {}), 'method': 'GET', 'slice_token': x['leaf']}}) + '\n')
seg = C.Counter(targets[c]['segment'] for c in hit_cid); segall = C.Counter(r['segment'] for r in targets.values())
s = {'rows': n, 'link_classes': dict(cls), 'linked_pct': round(100 * (cls['unique'] + cls['one_pin_multi_property']) / n, 1) if n else None,
     'rows_by_number_year': dict(sorted(by_year.items())), 'types_top': types.most_common(25),
     'target_properties_hit': len(hit_cid), 'target_properties_total': len(targets), 'target_hit_pct': round(100 * len(hit_cid) / len(targets), 2),
     'target_hit_by_segment': {k: f'{seg[k]}/{v}' for k, v in segall.items()}}
json.dump(s, open(summp, 'w'), indent=1); print(json.dumps(s, indent=1))
