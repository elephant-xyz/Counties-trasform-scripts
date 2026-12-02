#!/usr/bin/env python3
import os
"""Round 2, Wake Forest: link candidates for the 2,964 target buildings from permits ALREADY HELD, under existing rules only.
Read-only on every input. No request is made. Nothing is built or applied.

Inputs (held permits):
  eSuite (Town of Wake Forest): track-b/wakeforest/harvest/rows.ndjson + gap-v9/wake-forest/permits-esuite-{reparse,extra}.ndjson
  Wake County permit layer:      track-b/src/wake-county/rows.ndjson.gz (has PIN and X/Y)
  Wake County EnerGov portal:    the five energov-build.py input files (first row per CaseNumber, same order)
Parcel side: track-d/work/county_keys.csv (properties; condo units carry their own unit address), track-b/src/hub-parcels/parcels.csv
  (Wake GIS: STMISC = the parcel's own unit/lot number in its site address), track-d/work/wake.duckdb poly (parcel polygons).
Rules (existing, approved):
  a  PIN in the source equals a current published parcel (target PIN)                          [layer, portal]
  b  D9 strict: address match AND smallest containing parcel polygon give the same current PIN  [layer]
  c  address only, exactly one property or one condo PIN, after normalising address text        [eSuite; portal = energov-build rule]
  d  the permit's unit equals one unit's own address exactly (condo REID unit address, or the GIS
     parcel's own unit STMISC when several PINs share the street address)                      [all sources]
Normalisation (norm.py) only removes text noise: city/state/ZIP, leading zeros, unit words, '#', junk words; the loose key
fallback of the builds is kept but only where the directions and street types do NOT conflict (stricter than the builds).
Type filters: each build's own (esuite-build.py type_of/SKIP, energov-build.py SKIP); type-excluded hits are counted, not linked.
Output: round2/wake-forest/link-candidates.ndjson (+ work/link-summary.json, work/type-excluded.ndjson)
"""
import csv, gzip, json, re, subprocess, sys, collections as C
from pathlib import Path
HERE = Path(__file__).resolve().parent; sys.path.insert(0, str(HERE))
from norm import norm, kfull, kloose
ROOT = Path(os.environ['WAKE_WORK_DIR']) / '.'; TB = ROOT / 'track-b'; TD = ROOT / 'track-d'; G9 = ROOT / 'track-e/gap-v9'
R2 = G9 / 'round2/wake-forest'; W = R2 / 'work'; W.mkdir(parents=True, exist_ok=True)

# ---- build type rules, copied verbatim from the build scripts (exec of the source text, no side effects) ----
_es = (TB / 'scripts/esuite-build.py').read_text(); _ns = {'re': re}
exec(_es[_es.index('SKIP = re.compile'):_es.index('STATUS = {')], _ns); esuite_type = _ns['type_of']
_eg = (TB / 'scripts/energov-build.py').read_text(); _ng = {'re': re}
exec(_eg[_eg.index('SKIP = re.compile'):_eg.index('STATUS = {')], _ng); EG_SKIP = _ng['SKIP']
def portal_skip(ct): return bool(EG_SKIP.search(ct) or ('Wastewater' in ct and 'Repair' not in ct and 'Septic' not in ct and 'Abandon' not in ct and 'Accessory' not in ct and 'Residential' not in ct))

# ---- parcels / properties ----
published = set(json.loads(l)['parcel_identifier'] for l in open(TB / 'work/published/county-tables/parcel.ndjson'))
gis = {}
with open(TB / 'src/hub-parcels/parcels.csv', newline='', encoding='utf-8-sig') as f:
    for r in csv.DictReader(f): gis[r['PIN_NUM']] = {'stmisc': (r['STMISC'] or '').strip().upper() or None, 'city': r['CITY_DECODE'], 'site': r['SITE_ADDRESS']}
props = {}; by_pin = C.defaultdict(list)
with open(TD / 'work/county_keys.csv', newline='') as f:
    for c in csv.DictReader(f):
        n = norm(c['ua']); c['n'] = n; props[c['property_cid']] = c; by_pin[c['pin']].append(c['property_cid'])
for cid, c in props.items():  # unit of each property: its own address unit; else (single property on its PIN) the GIS parcel's STMISC
    u = c['n']['unit'] if c['n'] else None; src = 'own_address'
    if not u and len(by_pin[c['pin']]) == 1 and gis.get(c['pin'], {}).get('stmisc'): u = ' '.join(x.lstrip('0') or '0' for x in gis[c['pin']]['stmisc'].replace('-', ' ').split()); src = 'gis_stmisc'
    c['unit'] = u; c['unit_src'] = src if u else None
IF, IL = C.defaultdict(list), C.defaultdict(list)
for cid, c in props.items():
    if c['n'] and c['n']['num'] != '0': IF[kfull(c['n'])].append(cid); IL[kloose(c['n'])].append(cid)
targets = {t['property_cid']: t for t in csv.DictReader(open(G9 / 'wake-forest-no-permit.csv', newline=''))}
tpins = C.defaultdict(list)
for t in targets.values(): tpins[t['pin']].append(t['property_cid'])

def compat(a, b):  # loose fallback allowed only when direction / street type are equal or missing on one side (no conflict)
    return all(not (a[k] and b[k] and a[k] != b[k]) for k in ('pre', 'stype', 'post'))

def addr_link(text, zip_=None):
    """-> (rule, property_cid or None, pin or None, detail). rule c (unique / one condo PIN) or d (unit exact)."""
    n = norm(text)
    if not n or n['num'] == '0' or not n['name']: return None, None, None, 'no_usable_address'
    def cands(n):
        cf = IF.get(kfull(n));
        if cf: return cf, 'full'
        cl = [x for x in IL.get(kloose(n), []) if compat(n, props[x]['n'])]
        return cl, 'loose_compatible'
    cand, how = cands(n)
    if not cand and not n['stype'] and len(n['words']) > 1 and len(n['words'][-1]) <= 4:  # trailing unit token on a street with no type
        n2 = dict(n, name=''.join(n['words'][:-1]), words=n['words'][:-1], unit=n['unit'] or n['words'][-1].lstrip('0') or '0'); c2, h2 = cands(n2)
        if c2: n, cand, how = n2, c2, h2 + '+trailing_unit'
    if not cand: return None, None, None, 'no_match'
    if zip_ and any(props[x]['zip'] == zip_ for x in cand): cand = [x for x in cand if props[x]['zip'] == zip_]
    pins = {props[x]['pin'] for x in cand}
    unit = n['unit'] if n['unit'] and not n['multi'] else None
    if unit:
        um = [x for x in cand if props[x]['unit'] == unit]
        if len(um) == 1 and (len(cand) > 1):
            x = um[0]; return 'd', x, props[x]['pin'], f'{how}; unit {unit} = {props[x]["unit_src"]} of 1 of {len(cand)} properties on {len(pins)} PIN(s)'
    if len(pins) == 1:
        pin = next(iter(pins))
        if len(cand) == 1: return 'c', cand[0], pin, f'{how}; unique property'
        return 'c', None, pin, f'{how}; one condo PIN, {len(cand)} properties' + ('; unit not matched' if unit else '; no unit' if not n['multi'] else '; multi-unit range')
    return None, None, None, f'ambiguous_multi_pin ({len(pins)} PINs)' + (f'; unit {unit} not unique' if unit else '')

# ---- what is already built ----
built = C.defaultdict(set)
with open(W / 'built-permits.csv', newline='') as f:
    for r in csv.DictReader(f): built[(r['src'], r['permit_number'])].add(r['property_cid'])
def built_on(src, num): return sorted(built.get((src, num), ()))

out, excl, tally = [], [], C.Counter()
def emit(rule, cid, src, num, ptype, status, raw_addr, detail, request, receipt, extra=None):
    t = targets[cid]; b = built_on(src, num); same = [x for x in b if props.get(x, {}).get('pin') == t['pin']]
    # v9 dedupes one row per permit number: a v9 record on ANOTHER PIN with this number is a different row (towns file several
    # permits under one number, D29), not this permit; a v9 record on the SAME PIN is this permit on the PIN's representative property
    v9 = 'on_same_pin_representative' if same else ('number_used_by_other_row_elsewhere' if b else 'not_in_v9')
    rec = {'rule': rule, 'segment': t['segment'], 'property_cid': cid, 'pin': t['pin'], 'reid': t['reid'], 'target_year_built': t['year_built'] or None,
           'source': src, 'permit_number': num, 'source_type': ptype, 'source_status': status, 'source_address': raw_addr, 'match': detail,
           'v9_state': v9, 'v9_property_cids_same_pin': same, 'request': request, 'receipt': receipt}
    if extra: rec.update(extra)
    out.append(rec); tally[(src, rule, t['segment'])] += 1

# ---- 1. eSuite ----
URL = 'https://eutil.wakeforestnc.gov/eSuite.Permits/AdvancedSearchPage/AdvancedSearch.aspx'
es = [dict(json.loads(l), _f='rows') for l in open(TB / 'wakeforest/harvest/rows.ndjson')]
es += [dict(json.loads(l), _f='reparse') for l in open(G9 / 'wake-forest/permits-esuite-reparse.ndjson')]
es += [dict(json.loads(l), _f='extra') for l in open(G9 / 'wake-forest/permits-esuite-extra.ndjson')]
seen = set()
for r in es:
    key = (r['number'], r.get('detail_id'))
    if key in seen: continue
    seen.add(key)
    a = r['address']; z = (re.search(r'(\d{5})(?:-\d{4})?\s*$', a or '') or [None, None])[1]
    rule, cid, pin, det = addr_link(a, z)
    if not cid or cid not in targets: tally[('esuite', 'no_target', det.split(';')[0] if not rule else rule)] += 1; continue
    tm = esuite_type(r['type'] or '')
    if r['_f'] == 'rows': req = {'method': 'GET', 'url': URL, 'multiValueQueryString': {'permitNumber': [r['leaf']], 'permitType': ['-1'], 'serviceAddress': ['']}}; rc = {'harvest_rows': 'track-b/wakeforest/harvest/rows.ndjson', 'detail_id': r.get('detail_id'), 'receipts': 'track-b/wakeforest/harvest/receipts.ndjson'}
    else: req = r['request']; rc = r['receipt']
    if tm is None: excl.append({'source': 'esuite', 'permit_number': r['number'], 'type': r['type'], 'segment': targets[cid]['segment'], 'property_cid': cid, 'rule': rule}); tally[('esuite', 'type_excluded', targets[cid]['segment'])] += 1; continue
    emit(rule, cid, 'esuite_wf', r['number'], r['type'], r['status'], a, det, req, rc, {'detail_id': r.get('detail_id'), 'mapped_type': tm[0], 'from_file': r['_f']})

# ---- 2. Wake County permit layer ----
need_pip, layer_hold = [], []
for l in gzip.open(TB / 'src/wake-county/rows.ndjson.gz', 'rt'):
    x = json.loads(l); a = x['attributes']; num = (a.get('PERMIT_NUMBER') or '').strip(); pin = (a.get('PIN') or '').strip()
    if not num: continue
    req = {'method': 'GET', 'url': x['request_url']}; rc = {'layer_rows': 'track-b/src/wake-county/rows.ndjson.gz', 'OBJECTID': a['OBJECTID']}
    if pin in tpins and pin in published:  # rule a; the unit address may still choose a condo unit (rule d)
        rule, cid, p2, det = addr_link(a.get('MAILING_ADDRESS'), (a.get('MAILING_POSTAL_CODE') or '')[:5] or None)
        if rule == 'd' and p2 == pin and cid in targets: emit('a+d', cid, 'wake_layer', num, a.get('PERMIT_TYPE'), a.get('PERMIT_STATUS'), a.get('MAILING_ADDRESS'), 'PIN in source; ' + det, req, rc); continue
        for cid in tpins[pin]:
            if len(by_pin[pin]) == 1: emit('a', cid, 'wake_layer', num, a.get('PERMIT_TYPE'), a.get('PERMIT_STATUS'), a.get('MAILING_ADDRESS'), 'PIN in source = current parcel', req, rc)
        continue
    rule, cid, p2, det = addr_link(a.get('MAILING_ADDRESS'), (a.get('MAILING_POSTAL_CODE') or '')[:5] or None)
    if p2 and p2 in tpins and not (pin in published) and a.get('X') is not None:
        need_pip.append((str(a['OBJECTID']), a['X'], a['Y'])); layer_hold.append((a, num, rule, cid, p2, det, req, rc))
if need_pip:
    with open(W / 'layer-points.csv', 'w', newline='') as f: w = csv.writer(f); w.writerow(['k', 'x', 'y']); w.writerows(need_pip)
    sql = f"""load spatial; attach '{TD}/work/wake.duckdb' as d (read_only);
create temp table p as select k, ST_Point(x::double, y::double) g from read_csv('{W}/layer-points.csv', all_varchar=true);
copy (select k, list(property_cid order by a)[1] property_cid from (select p.k, q.property_cid, ST_Area(q.g) a from p join d.poly q on ST_Contains(q.g, p.g)) group by k) to '{W}/layer-pip.csv' (header);"""
    subprocess.run(['duckdb', '-c', sql], check=True, capture_output=True, text=True)
    pip = {r['k']: props.get(r['property_cid'], {}).get('pin') for r in csv.DictReader(open(W / 'layer-pip.csv'))}
    for a, num, rule, cid, p2, det, req, rc in layer_hold:
        ppin = pip.get(str(a['OBJECTID']))
        if ppin != p2: tally[('wake_layer', 'strict_rejected', 'point_pin_differs' if ppin else 'point_outside_parcels')] += 1; continue
        tcids = [cid] if cid else [c for c in tpins[p2] if len(by_pin[p2]) == 1]
        for c in tcids:
            if c in targets: emit('b' if rule == 'c' else 'b+d', c, 'wake_layer', num, a.get('PERMIT_TYPE'), a.get('PERMIT_STATUS'), a.get('MAILING_ADDRESS'), f'address+point agree ({det}; polygon smallest)', req, rc, {'source_pin': a.get('PIN')})

# ---- 3. Wake County EnerGov portal (held rows; no request) ----
E = TB / 'energov'; files = [E / 'streets-run/permits.ndjson'] + sorted(E.glob('browser-run/*.ndjson')) + [E / 'ec2-run/permits.ndjson', E / 'ec2-run2/streets-run/permits.ndjson', E / 'full-run/rows-with-query.ndjson']
PURL = 'https://wakecountync-energovpub.tylerhost.net/apps/selfservice/api/energov/search/search'
seenp = set()
for fp in files:
    if not fp.exists(): continue
    for l in open(fp):
        r = json.loads(l); n = (r.get('CaseNumber') or '').strip()
        if not n or n in seenp: continue
        seenp.add(n); ct = (r.get('CaseType') or '').strip(); pin = (r.get('MainParcel') or '').strip()
        ad = r.get('Address') or {}; text = ' '.join((r.get('AddressDisplay') or ad.get('FullAddress') or '').split())
        q = r.get('_query') or {'Keyword': r.get('street'), 'ExactMatch': True, 'SearchModule': 1, 'FilterModule': 2, 'PageSize': 1000}
        req = {'method': 'POST', 'url': PURL, 'headers': {'content-type': 'application/json'}, 'json': q}; rc = {'portal_rows': str(fp.relative_to(ROOT)), 'CaseId': r.get('CaseId')}
        hits = []
        if pin in tpins and pin in published:
            rule, cid, p2, det = addr_link(text, (ad.get('PostalCode') or '')[:5] or None)
            if rule == 'd' and p2 == pin and cid in targets: hits = [('a+d', cid, 'PIN in source; ' + det)]
            else: hits = [('a', c, 'PIN in source = current parcel') for c in tpins[pin] if len(by_pin[pin]) == 1]
        elif not (re.fullmatch(r'\d{10}', pin) and pin in published):
            rule, cid, p2, det = addr_link(text, (ad.get('PostalCode') or '')[:5] or None)
            if rule and cid in targets: hits = [(rule, cid, ('retired PIN; ' if pin else 'no PIN; ') + det)]
        if not hits: continue
        if portal_skip(ct):
            for h in hits: excl.append({'source': 'portal', 'permit_number': n, 'type': ct, 'segment': targets[h[1]]['segment'], 'property_cid': h[1], 'rule': h[0]}); tally[('portal', 'type_excluded', targets[h[1]]['segment'])] += 1
            continue
        for rule, cid, det in hits:
            emit(rule, cid, 'portal', n, ct, r.get('CaseStatus'), text, det, req, rc, {'source_pin': pin or None, 'applied': (r.get('ApplyDate') or '')[:10] or None, 'issued': (r.get('IssueDate') or '')[:10] or None})

with open(R2 / 'link-candidates.ndjson', 'w') as f:
    for x in out: f.write(json.dumps(x) + '\n')
with open(W / 'type-excluded.ndjson', 'w') as f:
    for x in excl: f.write(json.dumps(x) + '\n')
summ = {'candidate_links': len(out), 'by_v9_state': {'|'.join(k): v for k, v in C.Counter((x['source'], x['rule'], x['segment'], x['v9_state']) for x in out).most_common()}, 'by_source_rule_segment': {'|'.join(k): v for k, v in sorted(tally.items())}}
cov = C.defaultdict(set)
for x in out: cov[x['segment']].add(x['property_cid'])
summ['target_properties_covered'] = {k: len(v) for k, v in cov.items()}; summ['target_properties_covered_total'] = len(set().union(*cov.values())) if cov else 0
json.dump(summ, open(W / 'link-summary.json', 'w'), indent=1); print(json.dumps(summ, indent=1))
