#!/usr/bin/env python3
"""D38 (user, 2026-11-29): street-suffix spellings accepted (P24 re-scoped + P20): county CRSG = eSuite/permit XING (Crossing),
and the legacy abbreviations LA = LN, LD = LNDG, PWY = PKWY. With that one normalisation the permit's address names exactly one
property (the normal address rule, unchanged otherwise). Rows come from the v11 gap agents, each re-tied to its saved source:
  Fuquay-Varina eSuite (Attend Crossing, P24)   track-e/gap-v11/fuquay-varina/decision-candidates-P24.ndjson + track-b/fuquay/harvest rows
  Wake Forest eSuite (CRSG, rule c_crsg)        track-e/gap-v11/wake-forest/candidates.ndjson
  Apex eSuite (V1_street_type_spelling)         track-e/gap-v11/apex/work/decision-candidates.ndjson
  County portal + county layer (LA/LD/PWY)      track-e/gap-v11/county-inspected/work/suffix-fix.ndjson
     portal rows are rebuilt from the saved full-search pages (energov/full-run/client) with energov-build.py's mapping;
     layer rows are skipped by v11 only for a retired PIN -> relink.
Outputs: v12/candidates-suffix-esuite_{fuquay,wakeforest,apex}.ndjson, v12/candidates-suffix-county_portal.ndjson,
v12/suffix-relink.json, v12/suffix-units.ndjson, v12/suffix-report.json
"""
import ast, csv, gzip, json, re, collections as C
from pathlib import Path
TB = Path(__file__).resolve().parent.parent; G = TB.parent / 'track-e/gap-v11'; OUT = TB / 'v12'
src = (TB / 'scripts/v10-candidates.py').read_text(); ns = {'re': re}; i = src.index('ESKIP = re.compile'); j = src.index('SITES = {', i); exec(src[i:j], ns)
etype, ESTAT = ns['etype'], ns['ESTAT']
eb = (TB / 'scripts/energov-build.py').read_text(); ns2 = {'re': re}; i = eb.index('TYPE = {'); j = eb.index('d = lambda s', i); exec(eb[i:j], ns2)
PTYPE, PSKIP, PSTAT = ns2['TYPE'], ns2['SKIP'], ns2['STATUS']
P = lambda v: v if isinstance(v, (dict, list)) or v is None else ast.literal_eval(v)
keys = {}; main_of_pin = {}
for c in csv.DictReader(open(TB.parent / 'track-d/work/county_keys.csv', newline='')): keys[c['property_cid']] = c
for l in open(TB / 'work/published/county-tables/parcel.ndjson'): x = json.loads(l); main_of_pin[x['parcel_identifier']] = x['property_cid']
METHOD = 'address names exactly one property after the street-suffix spelling fix (D38: CRSG=XING, LA=LN, LD=LNDG, PWY=PKWY)'
t = C.Counter(); units = C.defaultdict(lambda: {'numbers': set(), 'ids': set()}); out = C.defaultdict(list); props = C.defaultdict(set)
def emit(kind, cid, row, town):
    pin = row['pin']
    if pin not in main_of_pin: t[f'{kind}: pin not a parcel'] += 1; return
    out[kind].append(row); props[town].add(cid); t[f'{kind}: rows'] += 1
    if main_of_pin[pin] != cid:
        u = units[cid]; u['numbers'].add(row['number']); u['ids'].add(row['id']); u['pin'] = pin; u['reid'] = keys[cid]['reid']; u['town'] = town
def esuite_row(site, town, cid, pin, number, did, tn, st, req):
    typ, act = etype(tn)
    if typ is None: t[f'{site}: not an improvement type'] += 1; return None
    return {'number': number, 'id': f'{number}|{did}' if did else number, 'pin': pin, 'method': METHOD, 'type': typ, 'action': act,
            'status': ESTAT.get((st or '').strip().upper()), 'site': site, 'town': town, 'request': req}
# Fuquay-Varina (Attend Crossing)
fvh = {}
for l in open(TB / 'fuquay/harvest/rows.ndjson'):
    r = json.loads(l); fvh[(r['number'], r.get('detail_id'))] = r
FVURL = 'https://esuite.fuquay-varina.org/esuite.permits/AdvancedSearchPage/AdvancedSearch.aspx'
for l in open(G / 'fuquay-varina/decision-candidates-P24.ndjson'):
    r = json.loads(l); n, did = r['request_identifier'].split('|') if '|' in r['request_identifier'] else (r['number'], None)
    h = fvh.get((n, did))
    if not h: t['fuquay: harvest row not found'] += 1; continue
    req = {'method': 'GET', 'url': FVURL, 'multiValueQueryString': {'permitNumber': [h['leaf']], 'permitType': ['-1'], 'serviceAddress': ['']}}
    x = esuite_row('fuquay', 'Fuquay-Varina', r['property_cid'], r['gap_pin'], n, did, h['type'], h['status'], req)
    if x: emit('esuite_fuquay', r['property_cid'], x, 'Fuquay-Varina')
# Wake Forest (CRSG)
for l in open(G / 'wake-forest/candidates.ndjson'):
    r = json.loads(l)
    if r['rule'] != 'c_crsg': continue
    x = esuite_row('wakeforest', 'Wake Forest', r['property_cid'], r['pin'], r['permit_number'], r.get('detail_id'), r['source_type'], r['source_status'], P(r['request']))
    if x: emit('esuite_wakeforest', r['property_cid'], x, 'Wake Forest')
# Apex (CRSG)
for l in open(G / 'apex/work/decision-candidates.ndjson'):
    r = json.loads(l)
    if r.get('decision_class') != 'V1_street_type_spelling': continue
    n, did = r['request_identifier'].split('|') if '|' in r['request_identifier'] else (r['permit_number'], None)
    x = esuite_row('apex', 'Apex', r['property_cid'], r['pin'], n, did, r['source_type'], r['source_status'], P(r['request']))
    if x: emit('esuite_apex', r['property_cid'], x, 'Apex')
# County (LA/LD/PWY): layer -> relink; portal -> rows rebuilt from the saved full-search pages
sf = [json.loads(l) for l in open(G / 'county-inspected/work/suffix-fix.ndjson')]
relink = {'wake_county': {}}
for r in sf:
    if r['source'] == 'county_layer':
        relink['wake_county'][r['permit_number']] = {'pin': r['gap_pin'], 'method': 'retired PIN; ' + METHOD}; props[r['town'].title()].add(r['gap_property_cid']); t['county_layer: relinks'] += 1
        if main_of_pin.get(r['gap_pin']) != r['gap_property_cid']: t['county_layer: target is a unit (not linked)'] += 1
want = {r['permit_number']: r for r in sf if r['source'] == 'county_portal'}
F = TB / 'energov/full-run/client'; found = {}
for l in open(F / 'receipts.ndjson'):
    rc = json.loads(l)
    if rc['status'] != 200 or rc['path'] != '/api/energov/search/search' or len(found) == len(want): continue
    d = json.loads(gzip.decompress((F / 'pages' / f"{rc['n']:06d}.json.gz").read_bytes()))
    for e in ((d.get('Result') or {}).get('EntityResults') or []):
        n = (e.get('CaseNumber') or '').strip()
        if n in want and n not in found: found[n] = (e, rc['body'])
dd = lambda s: (s or '')[:10] if s and s[:4] > '1900' else None
URL = 'https://wakecountync-energovpub.tylerhost.net/apps/selfservice/api/energov/search/search'
for n, r in want.items():
    if n not in found: t['county_portal: not in saved pages'] += 1; continue
    e, body = found[n]; ct = (e.get('CaseType') or '').strip()
    if PSKIP.search(ct): t['county_portal: not an improvement type'] += 1; continue
    typ, act = PTYPE.get(ct, (None, None))
    q = {'Keyword': body.get('Keyword'), 'ExactMatch': False, 'SearchModule': 1, 'FilterModule': 2, 'PageNumber': body.get('PageNumber', 1), 'PageSize': 1000}
    x = {'number': n, 'id': n, 'pin': r['gap_pin'], 'method': ('retired PIN; ' if (e.get('MainParcel') or '').strip() else 'no PIN; ') + METHOD, 'type': typ, 'action': act,
         'status': PSTAT.get((e.get('CaseStatus') or '').strip()), 'applied': dd(e.get('ApplyDate')), 'issued': dd(e.get('IssueDate')), 'finaled': dd(e.get('FinalDate')),
         'request': {'method': 'POST', 'url': URL, 'headers': {'content-type': 'application/json'}, 'json': q}}
    emit('county_portal', r['gap_property_cid'], x, r['town'].title())
for kind, rows in out.items():
    ids = [x['id'] for x in rows]; assert len(ids) == len(set(ids)), kind
    with open(OUT / f'candidates-suffix-{kind}.ndjson', 'w') as f:
        for x in rows: f.write(json.dumps(x) + '\n')
json.dump(relink, open(OUT / 'suffix-relink.json', 'w'))
with open(OUT / 'suffix-units.ndjson', 'w') as f:
    for cid, u in units.items(): f.write(json.dumps({'unit_cid': cid, 'pin': u['pin'], 'reid': u['reid'], 'numbers': sorted(u['numbers']), 'ids': sorted(u['ids']), 'town': u['town']}) + '\n')
rep = {'counts': dict(t), 'properties_by_town': {k: len(v) for k, v in props.items()}, 'properties_total': sum(len(v) for v in props.values()), 'unit_properties': len(units)}
json.dump(rep, open(OUT / 'suffix-report.json', 'w'), indent=1); print(json.dumps(rep, indent=1))
