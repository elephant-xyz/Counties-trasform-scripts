#!/usr/bin/env python3
import os
"""gap-v11 Apex: evidence that only a USER DECISION could turn into links (not normal-rule candidates). Read-only; no requests.
  V1  street-type spelling variant: held eSuite row has the same house number + street name, only the street-type word differs
      (e.g. county 'RANGE OVERLOOK CRSG' vs eSuite 'RANGE OVERLOOK XING') -> same class as P20 ('LA' read as 'LN', option B)
  V2  unit text on one side only (e.g. property '1525 APEX PEAKWAY LH', permit '1525 APEX PEAKWAY') -> not D34 (unit not named)
  V3  point-only: an Apex CO / Wake layer point falls inside the gap parcel but the address names another property or none (D19)
Also moves the non-exact rows out of candidates.ndjson (kept there only when address_exact is true).
Output: work/decision-candidates.ndjson, work/decision-summary.json; rewrites candidates.ndjson (exact only) and keeps the
full list at work/candidates-all.ndjson."""
import csv, gzip, json, re, subprocess, sys, collections as C
from pathlib import Path
HERE = Path(__file__).resolve().parent; sys.path.insert(0, str(HERE))
from norm import norm, SUF, DIRS
ROOT = Path(os.environ['WAKE_WORK_DIR']) / '.'; TB = ROOT / 'track-b'; TD = ROOT / 'track-d'; G9 = ROOT / 'track-e/gap-v9'
OUTD = HERE.parent; W = OUTD / 'work'
targets = {t['property_cid']: t for t in csv.DictReader(open(ROOT / 'track-e/gap-v11/apex-no-permit.csv', newline=''))}
VAR = {'CRSG': 'XING', 'LA': 'LN', 'PKY': 'PKWY', 'CRES': 'CRES', 'CRSE': 'CRSE', 'TRCE': 'TRCE', 'STA': 'STA', 'PEWY': 'PKWY'}
def base(line):
    s = ' '.join((line or '').upper().split()); s = re.sub(r',?\s*NC\s+\d{5}(-?\d{4})?\s*$', '', s).split(',')[0]
    s = re.sub(r'\s+(APEX|NEW HILL|CARY|HOLLY SPRINGS)$', '', s); s = re.sub(r'\s+(UNIT|APT|STE|SUITE|BLDG|#)\s*\S+$', '', s)
    t = s.split()
    if len(t) < 3 or not t[0].isdigit(): return None
    num = t[0].lstrip('0'); rest = t[1:]
    pre = DIRS.get(rest[0]) if rest[0] in DIRS and len(rest) > 2 else None
    if pre: rest = rest[1:]
    if len(rest) >= 2 and (rest[-1] in SUF or rest[-1] in VAR): typ = rest[-1]; rest = rest[:-1]
    else: typ = None
    return f"{num}|{pre or ''}|{''.join(rest)}", typ

# ---- split candidates: exact -> candidates.ndjson, non-exact -> V2 ----
allc = [json.loads(l) for l in open(OUTD / 'candidates.ndjson')] if not (W / 'candidates-all.ndjson').exists() else [json.loads(l) for l in open(W / 'candidates-all.ndjson')]
with open(W / 'candidates-all.ndjson', 'w') as f:
    for x in allc: f.write(json.dumps(x) + '\n')
dec = []
with open(OUTD / 'candidates.ndjson', 'w') as f:
    for x in allc:
        if x['address_exact']: f.write(json.dumps(x) + '\n')
        else: dec.append(dict(x, decision_class='V2_unit_text_one_side', kind='decision_only'))

# ---- V1 street-type variants over held eSuite rows ----
tb = C.defaultdict(list)
for cid, t in targets.items():
    b = base(t['address'])
    if b: tb[b[0]].append((cid, b[1]))
URL = 'https://secure.apexnc.org/eSuite.Permits/AdvancedSearchPage/AdvancedSearch.aspx'
rows = [dict(json.loads(l), _src='esuite_slice') for l in open(TB / 'apex/harvest/rows.ndjson')]
rows += [dict(json.loads(l), _src='esuite_reparse') for l in open(W / 'permits-esuite-reparse.ndjson')]
seen = set(); v1 = 0
for r in rows:
    if r['detail_id'] in seen or not r.get('number'): continue
    seen.add(r['detail_id']); b = base(r['address'])
    if not b or b[0] not in tb: continue
    for cid, ttyp in tb[b[0]]:
        if (ttyp and b[1] and VAR.get(ttyp, ttyp) != VAR.get(b[1], b[1]) and ttyp != b[1]) or ttyp == b[1]: continue
        t = targets[cid]
        req = {'method': 'GET', 'url': URL, 'multiValueQueryString': {'permitNumber': [r.get('leaf') or ''], 'permitType': ['-1'], 'serviceAddress': ['']}} if r['_src'] == 'esuite_slice' else r['request']
        dec.append({'decision_class': 'V1_street_type_spelling', 'kind': 'decision_only', 'segment': t['segment'], 'property_cid': cid, 'pin': t['pin'],
                    'target_address': t['address'], 'target_year_built': t['year_built'] or None, 'source': r['_src'], 'permit_number': r['number'],
                    'request_identifier': f"{r['number']}|{r['detail_id']}", 'source_type': r['type'], 'source_status': r['status'], 'source_address': r['address'],
                    'match': f'same number + street name; street type {ttyp} (county) vs {b[1]} (eSuite)', 'request': req}); v1 += 1
# rechecked addresses (this session, esuite-recheck/)
for l in open(OUTD / 'esuite-recheck/results.ndjson'):
    d = json.loads(l)
    for x in d.get('rows') or []:
        k = (x['number'], x['detail_id'])
        if x['detail_id'] in seen: continue
        b = base(x['address'])
        for cid, ttyp in tb.get(b[0] if b else None, []):
            t = targets[cid]
            dec.append({'decision_class': 'V1_street_type_spelling' if ttyp != b[1] else 'V2_unit_text_one_side', 'kind': 'decision_only', 'segment': t['segment'], 'property_cid': cid,
                        'pin': t['pin'], 'target_address': t['address'], 'source': 'esuite_recheck', 'permit_number': x['number'], 'request_identifier': f"{x['number']}|{x['detail_id']}",
                        'source_type': x['type'], 'source_status': x['status'], 'source_address': x['address'], 'request': {'method': 'GET', 'url': d['url']}, 'receipt_n': d.get('receipt_n')})

# ---- V3 point-only (CO layer + Wake layer points inside a non-condo gap parcel, address not naming it) ----
pts = []
for r in (json.loads(l) for l in open(TB / 'src/apex-co/receipts.ndjson')):
    for f_ in json.loads(gzip.open(TB / f"src/apex-co/{str(r['page']).zfill(5)}.json.gz").read())['features']:
        g = f_.get('geometry') or {}
        if g.get('x') is not None: pts.append(('apex_co', str(f_['attributes'].get('PermitNumb')), f_['attributes'].get('Service_Ad'), f_['attributes'].get('Type'), g['x'], g['y'], r['url']))
for l in gzip.open(TB / 'src/wake-county/rows.ndjson.gz', 'rt'):
    a = json.loads(l)['attributes']
    if a.get('X') is not None and (a.get('MAILING_CITY') or '').upper() in ('APEX', 'NEW HILL'): pts.append(('wake_layer', a.get('PERMIT_NUMBER'), a.get('MAILING_ADDRESS'), a.get('PERMIT_TYPE'), a['X'], a['Y'], None))
with open(W / 'v3-points.csv', 'w', newline='') as f:
    w = csv.writer(f); w.writerow(['i', 'x', 'y']); w.writerows((i, p[4], p[5]) for i, p in enumerate(pts))
nc = [c for c, t in targets.items() if t['segment'] != 'condo_unit_on_covered_pin']
(W / 'v3-targets.csv').write_text('property_cid\n' + '\n'.join(nc) + '\n')
sql = f"""load spatial; attach '{TD}/work/wake.duckdb' as d (read_only);
create temp table p as select i, ST_Point(x::double, y::double) g from read_csv('{W}/v3-points.csv', all_varchar=true);
create temp table t as select q.* from d.poly q join read_csv('{W}/v3-targets.csv', all_varchar=true) u using(property_cid);
copy (select p.i, t.property_cid from p join t on ST_Contains(t.g, p.g)) to '{W}/v3-pip.csv' (header);"""
subprocess.run(['duckdb', '-c', sql], check=True, capture_output=True, text=True)
for r in csv.DictReader(open(W / 'v3-pip.csv')):
    p = pts[int(r['i'])]; t = targets[r['property_cid']]
    dec.append({'decision_class': 'V3_point_only', 'kind': 'decision_only', 'segment': t['segment'], 'property_cid': t['property_cid'], 'pin': t['pin'],
                'target_address': t['address'], 'target_year_built': t['year_built'] or None, 'source': p[0], 'permit_number': p[1], 'source_type': p[3],
                'source_address': p[2], 'match': 'point inside the gap parcel; address does not name it', 'request': {'method': 'GET', 'url': p[6]} if p[6] else None})
with open(W / 'decision-candidates.ndjson', 'w') as f:
    for x in dec: f.write(json.dumps(x) + '\n')
s = {}
for cls in sorted({x['decision_class'] for x in dec}):
    xs = [x for x in dec if x['decision_class'] == cls]
    s[cls] = {'rows': len(xs), 'properties': len({x['property_cid'] for x in xs}), 'by_segment': dict(C.Counter(x['segment'] for x in {x['property_cid']: x for x in xs}.values()))}
ex = [json.loads(l) for l in open(OUTD / 'candidates.ndjson')]
s['normal_rule_candidates'] = {'rows': len(ex), 'properties': len({x['property_cid'] for x in ex}), 'by_kind_segment': dict(C.Counter(f"{x['kind']}|{x['segment']}" for x in {x['property_cid']: x for x in ex}.values()))}
json.dump(s, open(W / 'decision-summary.json', 'w'), indent=1); print(json.dumps(s, indent=1))
