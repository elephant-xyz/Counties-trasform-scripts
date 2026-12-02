#!/usr/bin/env python3
import os
"""Wake Forest gap v11: why each of the 2,508 buildings has no permit, and which HELD permits could still link.
Read-only on every input; no request is made; nothing is built.

Targets: track-e/gap-v11/wake-forest-no-permit.csv (v11; verified: none of the 2,508 property_cids has a permit in the v11 tables).
v11 state: work/built-v11.csv (permit_number, property_cid, src) exported from track-b/work/full-v11/tables (relationships).
Held sources scanned (every one we hold that can touch Wake Forest):
  E  eSuite Wake Forest search rows: harvest rows + D29 re-parse + extra (gap-v9/wake-forest)
  L  Wake County BuildingPermits layer (track-b/src/wake-county/rows.ndjson.gz): PIN, mailing address, X/Y
  P  Wake County EnerGov portal rows (the five energov-build.py inputs)
  RP Raleigh city portal pages (work/raleigh-portal-wf-rows.ndjson, sliced by raleigh-portal-slice.py)
  RT Raleigh permits layer (track-b/src/raleigh-trade/rows.ndjson.gz): pin + REID + address
  WS Wake WellSeptic septic + wells, AgWells, OpenSpaceWells (gap-v9/round2/county-inspected/sources): PIN_NUM
  TX archived Wake Tax "Permit Report" Raw_Data (2017-11/2019, 2020-06, 2022-01..2023-10; P18): REID + address
Rules (normal, approved): a PIN in source = target PIN (single-property PIN); b strict D9 (address + smallest polygon agree);
  c eSuite address-only (address names exactly one property); d34 unit-addressed (unit in the permit = the unit's own address).
Decision-only readings (not normal rules): d_stmisc (P22: GIS STMISC as the parcel's own unit), tx_reid (P17/P18 REID in an
  archived workbook), septic (P6/P11/P16: no septic improvement_type), type-excluded rows (build type filter).
"""
import csv, gzip, json, re, subprocess, sys, random, collections as C
from pathlib import Path
HERE = Path(__file__).resolve().parent; sys.path.insert(0, str(HERE))
from norm import norm, kfull, kloose
ROOT = Path(os.environ['WAKE_WORK_DIR']) / '.'; TB = ROOT / 'track-b'; TD = ROOT / 'track-d'; G9 = ROOT / 'track-e/gap-v9'
OUT = ROOT / 'track-e/gap-v11/wake-forest'; W = OUT / 'work'; CI = G9 / 'round2/county-inspected/sources'

_es = (TB / 'scripts/esuite-build.py').read_text(); _ns = {'re': re}
exec(_es[_es.index('SKIP = re.compile'):_es.index('STATUS = {')], _ns); esuite_type = _ns['type_of']
_eg = (TB / 'scripts/energov-build.py').read_text(); _ng = {'re': re}
exec(_eg[_eg.index('SKIP = re.compile'):_eg.index('STATUS = {')], _ng); EG_SKIP = _ng['SKIP']
def portal_skip(ct): return bool(EG_SKIP.search(ct) or ('Wastewater' in ct and 'Repair' not in ct and 'Septic' not in ct and 'Abandon' not in ct and 'Accessory' not in ct and 'Residential' not in ct))

published = set(json.loads(l)['parcel_identifier'] for l in open(TB / 'work/published/county-tables/parcel.ndjson'))
gis = {}
with open(TB / 'src/hub-parcels/parcels.csv', newline='', encoding='utf-8-sig') as f:
    for r in csv.DictReader(f): gis[r['PIN_NUM']] = {'stmisc': (r['STMISC'] or '').strip().upper() or None, 'city': r['CITY_DECODE'], 'yb': r['YEAR_BUILT'], 'old': r['OLD_PARCEL_NUMBER'], 'reid': r['REID']}
props = {}; by_pin = C.defaultdict(list); by_reid = C.defaultdict(list)
with open(TD / 'work/county_keys.csv', newline='') as f:
    for c in csv.DictReader(f):
        c['n'] = norm(c['ua']); props[c['property_cid']] = c; by_pin[c['pin']].append(c['property_cid']); by_reid[c['reid']].append(c['property_cid'])
for cid, c in props.items():
    u = c['n']['unit'] if c['n'] else None; src = 'own_address'
    if not u and len(by_pin[c['pin']]) == 1 and gis.get(c['pin'], {}).get('stmisc'): u = ' '.join(x.lstrip('0') or '0' for x in gis[c['pin']]['stmisc'].replace('-', ' ').split()); src = 'gis_stmisc'
    c['unit'] = u; c['unit_src'] = src if u else None
IF, IL = C.defaultdict(list), C.defaultdict(list)
for cid, c in props.items():
    if c['n'] and c['n']['num'] != '0': IF[kfull(c['n'])].append(cid); IL[kloose(c['n'])].append(cid)
targets = {t['property_cid']: t for t in csv.DictReader(open(ROOT / 'track-e/gap-v11/wake-forest-no-permit.csv', newline=''))}
tpins = C.defaultdict(list)
for t in targets.values(): tpins[t['pin']].append(t['property_cid'])
treid = {t['reid']: cid for cid, t in targets.items()}
for cid, t in targets.items():  # the gap CSV carries the PIN as 'reid' for single-property parcels: add the GIS account number (REID)
    gr = gis.get(t['pin'], {}).get('reid')
    if gr and len(by_pin[t['pin']]) == 1: treid.setdefault(gr, cid)
tkl = C.defaultdict(list)
for cid in targets:
    n = props[cid]['n']
    if n: tkl[kloose(n)].append(cid)

def compat(a, b): return all(not (a[k] and b[k] and a[k] != b[k]) for k in ('pre', 'stype', 'post'))
def addr_link(text, zip_=None):
    n = norm(text)
    if not n or n['num'] == '0' or not n['name']: return None, None, None, 'no_usable_address'
    def cands(n):
        cf = IF.get(kfull(n))
        if cf: return cf, 'full'
        return [x for x in IL.get(kloose(n), []) if compat(n, props[x]['n'])], 'loose_compatible'
    cand, how = cands(n)
    if not cand and not n['stype'] and len(n['words']) > 1 and len(n['words'][-1]) <= 4:
        n2 = dict(n, name=''.join(n['words'][:-1]), words=n['words'][:-1], unit=n['unit'] or n['words'][-1].lstrip('0') or '0'); c2, h2 = cands(n2)
        if c2: n, cand, how = n2, c2, h2 + '+trailing_unit'
    if not cand and n['stype'] == 'XING':  # Wake County writes Crossing as CRSG (not in the builds' suffix table); eSuite writes XING
        n3 = dict(n, name=n['name'] + 'CRSG', stype=None, words=n['words'] + ['CRSG']); c3, h3 = cands(n3)
        if c3: n, cand, how = n3, c3, h3 + '+CRSG=XING'
    if not cand: return None, None, None, 'no_match'
    if zip_ and any(props[x]['zip'] == zip_ for x in cand): cand = [x for x in cand if props[x]['zip'] == zip_]
    pins = {props[x]['pin'] for x in cand}
    unit = n['unit'] if n['unit'] and not n['multi'] else None
    if unit:
        um = [x for x in cand if props[x]['unit'] == unit]
        if len(um) == 1 and len(cand) > 1:
            x = um[0]; r = 'd34' if props[x]['unit_src'] == 'own_address' else 'd_stmisc'
            return r, x, props[x]['pin'], f'{how}; unit {unit} = {props[x]["unit_src"]} of 1 of {len(cand)} properties on {len(pins)} PIN(s)'
    if len(pins) == 1:
        pin = next(iter(pins))
        if len(cand) == 1: return 'c', cand[0], pin, f'{how}; unique property'
        return 'c', None, pin, f'{how}; one PIN, {len(cand)} properties' + ('; unit not matched' if unit else '; no unit' if not n['multi'] else '; multi-unit range')
    return None, None, None, f'ambiguous_multi_pin ({len(pins)} PINs)' + (f'; unit {unit} not unique' if unit else '')

built = C.defaultdict(set)
with open(W / 'built-v11.csv', newline='') as f:
    for r in csv.DictReader(f): built[(r['src'], r['permit_number'])].add(r['property_cid'])
built_props = set().union(*built.values())
def v11_state(src, num, pin):
    b = built.get((src, num), set())
    if not b: return 'not_in_v11', []
    same = sorted(x for x in b if props.get(x, {}).get('pin') == pin)
    return ('on_same_pin_other_property' if same else 'number_on_other_parcel_in_v11'), same

# held[target_cid] -> list of hits (every source, every rule outcome); cands -> candidate links
held = C.defaultdict(list); cands = []; tally = C.Counter()
def hit(cid, **k): held[cid].append(k)
def near(text):  # same house number + street name (loose key), any unit/direction: for the diagnosis only
    n = norm(text)
    return (tkl.get(kloose(n), []), n) if n else ([], None)
def note_near(src, num, typ, text, extra=None):
    cs, n = near(text)
    for cid in cs:
        conf = not compat(n, props[cid]['n'])
        hit(cid, src=src, num=num, type=typ, addr=text, how='same_number_street' + ('_conflicting_dir_or_type' if conf else ''), unit=n['unit'], **(extra or {}))

def emit(rule, cid, src, num, typ, status, addr, det, req, rc, extra=None):
    t = targets[cid]; st, same = v11_state(src, num, t['pin'])
    normal = rule in ('a', 'b', 'c', 'd34', 'a+d34', 'b+d34')
    if normal and 'CRSG=XING' in det: rule = rule + '_crsg'
    rs = ('normal_rule_suffix_fix' if rule.endswith('_crsg') else 'normal_rule') if normal else 'decision_only'
    rec = {'rule': rule, 'rule_status': rs, 'segment': t['segment'], 'property_cid': cid, 'pin': t['pin'], 'reid': t['reid'],
           'target_year_built': t['year_built'] or None, 'source': src, 'permit_number': num, 'source_type': typ, 'source_status': status, 'source_address': addr,
           'match': det, 'v11_state': st, 'v11_property_cids_same_pin': same, 'request': req, 'receipt': rc}
    if extra: rec.update(extra)
    cands.append(rec); hit(cid, src=src, num=num, type=typ, addr=addr, how='candidate:' + rule)

# ---- E: eSuite ----
URL = 'https://eutil.wakeforestnc.gov/eSuite.Permits/AdvancedSearchPage/AdvancedSearch.aspx'
es = [dict(json.loads(l), _f='rows') for l in open(TB / 'wakeforest/harvest/rows.ndjson')]
es += [dict(json.loads(l), _f='reparse') for l in open(G9 / 'wake-forest/permits-esuite-reparse.ndjson')]
es += [dict(json.loads(l), _f='extra') for l in open(G9 / 'wake-forest/permits-esuite-extra.ndjson')]
seen = set()
for r in es:
    key = (r['number'], r.get('detail_id'))
    if key in seen: continue
    seen.add(key); a = r['address']; z = (re.search(r'(\d{5})(?:-\d{4})?\s*$', a or '') or [None, None])[1]
    rule, cid, pin, det = addr_link(a, z); tally[('E', rule or det.split(' (')[0])] += 1
    mg = re.match(r'\s*(\d+)([A-Z])\s+(.*)$', (a or '').upper())
    if mg and not (cid and cid in targets):  # unit letter glued to the house number ('415B S BROOKS ST'): Garner P3-type reading, decision only
        r2, c2, p2, d2 = addr_link(f'{mg.group(1)} {mg.group(3).split(" WAKE FOREST")[0]} UNIT {mg.group(2)}', z)
        if r2 in ('d34', 'd_stmisc') and c2 in targets: rule, cid, pin, det = 'd_glued_unit', c2, p2, 'unit letter glued to the house number; ' + d2
    tm = esuite_type(r['type'] or '')
    if not cid or cid not in targets:
        if rule == 'c' and cid is None and pin in tpins:  # one PIN, several properties, permit names no unit: the condo/complex case
            for t in tpins[pin]: hit(t, src='esuite', num=r['number'], type=r['type'], addr=a, how='complex_address_no_unit_match: ' + det)
        else: note_near('esuite', r['number'], r['type'], a, {'why_not': det if not rule else 'linked_elsewhere:' + rule})
        continue
    if r['_f'] == 'rows': req = {'method': 'GET', 'url': URL, 'multiValueQueryString': {'permitNumber': [r['leaf']], 'permitType': ['-1'], 'serviceAddress': ['']}}; rc = {'harvest_rows': 'track-b/wakeforest/harvest/rows.ndjson', 'detail_id': r.get('detail_id'), 'receipts': 'track-b/wakeforest/harvest/receipts.ndjson'}
    else: req = r['request']; rc = r['receipt']
    if tm is None: hit(cid, src='esuite', num=r['number'], type=r['type'], addr=a, how='type_excluded:' + rule); continue
    emit(rule, cid, 'esuite_wf', r['number'], r['type'], r['status'], a, det, req, rc, {'detail_id': r.get('detail_id'), 'mapped_type': tm[0], 'from_file': r['_f']})

# ---- L: Wake County permit layer ----
need_pip, hold = [], []
for l in gzip.open(TB / 'src/wake-county/rows.ndjson.gz', 'rt'):
    x = json.loads(l); a = x['attributes']; num = (a.get('PERMIT_NUMBER') or '').strip(); pin = (a.get('PIN') or '').strip(); ad = a.get('MAILING_ADDRESS')
    if not num: continue
    req = {'method': 'GET', 'url': x['request_url']}; rc = {'layer_rows': 'track-b/src/wake-county/rows.ndjson.gz', 'OBJECTID': a['OBJECTID']}
    if pin in tpins and pin in published:
        rule, cid, p2, det = addr_link(ad, (a.get('MAILING_POSTAL_CODE') or '')[:5] or None)
        if rule == 'd34' and p2 == pin and cid in targets: emit('a+d34', cid, 'layer_or_arcgis', num, a.get('PERMIT_TYPE'), a.get('PERMIT_STATUS'), ad, 'PIN in source; ' + det, req, rc); continue
        for cid in tpins[pin]:
            if len(by_pin[pin]) == 1: emit('a', cid, 'layer_or_arcgis', num, a.get('PERMIT_TYPE'), a.get('PERMIT_STATUS'), ad, 'PIN in source = current parcel', req, rc)
            else: hit(cid, src='layer', num=num, type=a.get('PERMIT_TYPE'), addr=ad, how='pin_of_complex_no_unit_match')
        continue
    rule, cid, p2, det = addr_link(ad, (a.get('MAILING_POSTAL_CODE') or '')[:5] or None)
    if p2 and p2 in tpins and pin not in published and a.get('X') is not None:
        need_pip.append((str(a['OBJECTID']), a['X'], a['Y'])); hold.append((a, num, rule, cid, p2, det, req, rc))
    else: note_near('layer', num, a.get('PERMIT_TYPE'), ad, {'source_pin': pin, 'why_not': det if not rule else ('source_pin_is_other_current_parcel' if pin in published else 'no_point' if a.get('X') is None else 'linked_elsewhere')})
if need_pip:
    with open(W / 'layer-points.csv', 'w', newline='') as f: w = csv.writer(f); w.writerow(['k', 'x', 'y']); w.writerows(need_pip)
    sql = f"""load spatial; attach '{TD}/work/wake.duckdb' as d (read_only);
create temp table p as select k, ST_Point(x::double, y::double) g from read_csv('{W}/layer-points.csv', all_varchar=true);
copy (select k, list(property_cid order by a)[1] property_cid from (select p.k, q.property_cid, ST_Area(q.g) a from p join d.poly q on ST_Contains(q.g, p.g)) group by k) to '{W}/layer-pip.csv' (header);"""
    subprocess.run(['duckdb', '-c', sql], check=True, capture_output=True, text=True)
    pip = {r['k']: props.get(r['property_cid'], {}).get('pin') for r in csv.DictReader(open(W / 'layer-pip.csv'))}
    for a, num, rule, cid, p2, det, req, rc in hold:
        ppin = pip.get(str(a['OBJECTID']))
        tc = [cid] if cid else [c for c in tpins[p2] if len(by_pin[p2]) == 1]
        if ppin != p2:
            for c in tpins[p2]: hit(c, src='layer', num=num, type=a.get('PERMIT_TYPE'), addr=a.get('MAILING_ADDRESS'), how='strict_D9_rejected: ' + ('point_in_other_parcel' if ppin else 'point_outside_parcels'))
            continue
        for c in tc:
            if c in targets: emit('b' if rule == 'c' else 'b+d34' if rule == 'd34' else 'b+' + rule, c, 'layer_or_arcgis', num, a.get('PERMIT_TYPE'), a.get('PERMIT_STATUS'), a.get('MAILING_ADDRESS'), f'address+point agree ({det}; polygon smallest)', req, rc, {'source_pin': a.get('PIN')})

# ---- P: Wake County EnerGov portal (held rows) ----
E = TB / 'energov'; files = [E / 'streets-run/permits.ndjson'] + sorted(E.glob('browser-run/*.ndjson')) + [E / 'ec2-run/permits.ndjson', E / 'ec2-run2/streets-run/permits.ndjson', E / 'full-run/rows-with-query.ndjson', W / 'county-portal-full-wf-rows.ndjson']
FRC = {json.loads(l)['n']: json.loads(l) for l in open(E / 'full-run/client/receipts.ndjson')}
PURL = 'https://wakecountync-energovpub.tylerhost.net/apps/selfservice/api/energov/search/search'
seenp = set(); pfiles = []
for fp in files:
    if not fp.exists(): continue
    pfiles.append(str(fp.relative_to(ROOT)))
    for l in open(fp):
        r = json.loads(l); n = (r.get('CaseNumber') or '').strip()
        if not n or n in seenp: continue
        seenp.add(n); ct = (r.get('CaseType') or '').strip(); pin = (r.get('MainParcel') or '').strip()
        ad = r.get('Address') or {}; text = ' '.join((r.get('AddressDisplay') or ad.get('FullAddress') or '').split())
        if r.get('_page'):
            rr = FRC.get(int(r['_page'][:6]), {}); q = dict(rr.get('body') or {}, _receipt={k: rr.get(k) for k in ('fetched_at', 'status', 'bytes', 'sha256')}, _page='track-b/energov/full-run/client/pages/' + r['_page'])
        else: q = r.get('_query') or {'Keyword': r.get('street'), 'ExactMatch': True, 'SearchModule': 1, 'FilterModule': 2, 'PageSize': 1000}
        req = {'method': 'POST', 'url': PURL, 'headers': {'content-type': 'application/json'}, 'json': q}; rc = {'portal_rows': str(fp.relative_to(ROOT)), 'CaseId': r.get('CaseId')}
        hits = []
        if pin in tpins and pin in published:
            rule, cid, p2, det = addr_link(text, (ad.get('PostalCode') or '')[:5] or None)
            if rule == 'd34' and p2 == pin and cid in targets: hits = [('a+d34', cid, 'PIN in source; ' + det)]
            elif len(by_pin[pin]) == 1: hits = [('a', c, 'PIN in source = current parcel') for c in tpins[pin]]
            else:
                for c in tpins[pin]: hit(c, src='portal', num=n, type=ct, addr=text, how='pin_of_complex_no_unit_match')
        elif not (re.fullmatch(r'\d{10}', pin) and pin in published):
            rule, cid, p2, det = addr_link(text, (ad.get('PostalCode') or '')[:5] or None)
            if rule and cid in targets: hits = [(rule, cid, ('retired PIN; ' if pin else 'no PIN; ') + det)]
            else: note_near('portal', n, ct, text, {'source_pin': pin, 'why_not': det if not rule else 'linked_elsewhere'})
        else: note_near('portal', n, ct, text, {'source_pin': pin, 'why_not': 'source_pin_is_other_current_parcel'})
        for rule, cid, det in hits:
            if portal_skip(ct): hit(cid, src='portal', num=n, type=ct, addr=text, how='type_excluded:' + rule); continue
            emit(rule, cid, 'portal', n, ct, r.get('CaseStatus'), text, det, req, rc, {'source_pin': pin or None, 'applied': (r.get('ApplyDate') or '')[:10] or None, 'issued': (r.get('IssueDate') or '')[:10] or None})

# ---- RP: Raleigh city portal rows touching Wake Forest ----
rp = W / 'raleigh-portal-wf-rows.ndjson'; rp_n = 0
if rp.exists():
    for l in open(rp):
        r = json.loads(l); rp_n += 1; pin = r['MainParcel']
        if pin in tpins:
            for c in tpins[pin]: hit(c, src='raleigh_portal', num=r['CaseNumber'], type=r['CaseType'], addr=r['AddressDisplay'], how='pin_in_source' + ('' if len(by_pin[pin]) == 1 else '_complex'))
        note_near('raleigh_portal', r['CaseNumber'], r['CaseType'], r['AddressDisplay'], {'source_pin': pin})

# ---- RT: Raleigh permits layer ----
for l in gzip.open(TB / 'src/raleigh-trade/rows.ndjson.gz', 'rt'):
    a = json.loads(l)['attributes']; pin = (a.get('pin') or '').strip(); reid = (a.get('cntyacctnum') or '').strip(); txt = ' '.join((a.get('originaladdressfull') or '').split())
    tz = (a.get('originalzip') or '')[:5]
    if pin in tpins:
        for c in tpins[pin]: hit(c, src='raleigh_layer', num=a.get('permitnum'), type=a.get('permittype'), addr=txt, how='pin_in_source' + ('' if len(by_pin[pin]) == 1 else '_complex'))
    elif reid in treid: hit(treid[reid], src='raleigh_layer', num=a.get('permitnum'), type=a.get('permittype'), addr=txt, how='reid_in_source')
    elif tz == '27587' or 'WAKE FOREST' in txt.upper(): note_near('raleigh_layer', a.get('permitnum'), a.get('permittype'), txt, {'source_pin': pin})

# ---- WS: well / septic layers (PIN_NUM) ----
for name, kind in (('wake-wellseptic-septic', 'septic'), ('wake-wellseptic-wells', 'well'), ('wake-agwells', 'well'), ('wake-openspacewells', 'well')):
    fp = CI / name / 'features.ndjson'
    if not fp.exists(): continue
    for l in open(fp):
        a = json.loads(l)['attributes']; pin = (a.get('PIN_NUM') or '').strip(); num = a.get('PERMIT_NUMBER') or a.get('PERMITNUM')
        if pin not in tpins: continue
        for c in tpins[pin]:
            if kind == 'septic': hit(c, src=name, num=num, type='septic', addr=None, how='pin_in_source; septic (no lexicon septic type: P6/P11/P16)')
            elif len(by_pin[pin]) == 1:
                st, same = v11_state('portal', num or '', pin)
                emit('a', c, name, num, 'WellPermit', a.get('STATUS'), None, 'PIN in source = current parcel (well)', {'method': 'GET', 'url': f'see {fp.relative_to(ROOT)} receipts'}, {'features': str(fp.relative_to(ROOT)), 'OBJECTID': a.get('OBJECTID')})
            else: hit(c, src=name, num=num, type='well', addr=None, how='pin_of_complex')

# ---- TX: archived Tax Permit Report workbooks (P17/P18: decision only) ----
ES_BY = C.defaultdict(list)
for r in es: ES_BY[r['number']].append({'number': r['number'], 'detail_id': r.get('detail_id'), 'type': r['type'], 'address': r['address'], 'in_v11_on': sorted(built.get(('esuite_wf', r['number']), ()))[:3]})
def esn(num):  # Wake Forest numbers in the workbook are the eSuite number with a leading 0 ('02018-00000624' = eSuite '2018-00000624')
    m = re.fullmatch(r'0(\d{4})-(\d{8})', num)
    return ES_BY.get(f'{m.group(1)}-{m.group(2)}') if m else None
TXP = CI / 'wake-tax-permit-report-wayback/parsed'; tx_n = 0
for d in sorted(TXP.iterdir()) if TXP.exists() else []:
    fp = d / 'Raw_Data.csv'
    with open(fp, newline='', encoding='utf-8', errors='replace') as f:
        rows = list(csv.reader(f))
    hdr = rows[1]; ix = {h: i for i, h in enumerate(hdr)}
    for r in rows[2:]:
        if len(r) < len(hdr): continue
        reid = r[ix['PARCEL_NUM']].strip(); num = r[ix['PERMIT_NUMBER']].strip(); txt = r[ix['LOCATION_ADDRESS']].strip()
        if r[ix['CORP_LIMIT']].strip().upper() in ('WAK', 'WF') or r[ix['PLANNING_JURISDICTION']].strip().upper() == 'WF': tx_n += 1
        if reid in treid:
            c = treid[reid]
            emit('tx_reid', c, 'tax_permit_report_archive', num, f"{r[ix['PERMIT_TYPE']]} / {r[ix['CONSTRUCTION_TYPE']]}", r[ix['PERMIT_STATUS']], txt,
                 f'REID printed in the archived workbook = target account ({d.name}); address ' + ('agrees' if props[c]['n'] and norm(txt) and kloose(norm(txt)) == kloose(props[c]['n']) else 'differs'),
                 {'method': 'GET', 'url': 'see receipts.ndjson (Internet Archive copy)'}, {'workbook': str(fp.relative_to(ROOT)), 'receipts': str((CI / 'wake-tax-permit-report-wayback/receipts.ndjson').relative_to(ROOT))},
                 {'issue_serial': r[ix['PERMIT_ISSUE_DATE']], 'corp_limit': r[ix['CORP_LIMIT']], 'construction_cost': r[ix['CONSTRUCTION_COST']],
                 'esuite_same_number': esn(num)})
        else: note_near('tax_report_archive', num, r[ix['PERMIT_TYPE']], txt)

# ---- write candidates ----
with open(OUT / 'candidates.ndjson', 'w') as f:
    for x in cands: f.write(json.dumps(x) + '\n')

# ---- residual reasons for every target ----
def reason(cid):
    t = targets[cid]; seg = t['segment']; h = held.get(cid, []); c = props[cid]; yb = int(t['year_built']) if t['year_built'] else None
    hows = [x['how'] for x in h]
    if any(x.startswith('candidate:') for x in hows):
        rs = {x['how'].split(':')[1] for x in h if x['how'].startswith('candidate:')}
        if rs & {'a', 'b', 'c', 'd34', 'a+d34', 'b+d34'}: return 'candidate_normal_rule'
        if any(r.endswith('_crsg') for r in rs): return 'candidate_normal_rule_after_CRSG_suffix_fix'
        return 'candidate_decision_only:' + '/'.join(sorted(rs))
    if not c['n'] or c['n']['num'] == '0': return 'target_has_no_house_number'
    if any(x.startswith('type_excluded') for x in hows): return 'only_type_excluded_permits'
    if any(x.startswith('strict_D9_rejected') for x in hows): return 'strict_D9_rejected'
    if any('septic' in x for x in hows): return 'only_septic_permit'
    if any(x.startswith('complex_address_no_unit_match') or x.startswith('pin_of_complex') for x in hows):
        return 'complex_permits_name_no_unit_or_other_unit'
    if any(x == 'same_number_street' for x in hows):
        wn = {x.get('why_not', '') for x in h if x['how'] == 'same_number_street'}
        if any(w.startswith('ambiguous') for w in wn): return 'address_names_several_parcels'
        if any(w.startswith('source_pin_is_other') for w in wn): return 'permit_carries_other_current_pin'
        if seg == 'condo_unit_on_covered_pin' or c['unit']: return 'complex_permits_name_no_unit_or_other_unit'
        return 'same_address_other:' + '/'.join(sorted(wn))[:60]
    if any(x.endswith('_conflicting_dir_or_type') for x in hows): return 'only_rows_with_conflicting_direction_or_street_type'
    if seg == 'built_2000_plus':
        return 'no_held_row; built 2000-2008 (before eSuite 2009)' if yb and yb <= 2008 else 'no_held_row; built 2009+'
    if seg == 'built_before_2000': return 'no_held_row; built before 2000 (no permit since 2009 in eSuite)'
    return 'no_held_row'
R = {cid: reason(cid) for cid in targets}
by = C.Counter((targets[c]['segment'], r) for c, r in R.items())
ybs = C.Counter((targets[c]['segment'], (int(targets[c]['year_built']) // 5 * 5) if targets[c]['year_built'] else None) for c in targets)
with open(W / 'target-reasons.ndjson', 'w') as f:
    for cid, r in R.items():
        t = targets[cid]; f.write(json.dumps({'property_cid': cid, 'pin': t['pin'], 'segment': t['segment'], 'property_type': t['property_type'], 'year_built': t['year_built'], 'reason': r,
                                              'held': [{k: v for k, v in x.items() if k in ('src', 'num', 'type', 'how', 'why_not', 'unit')} for x in held.get(cid, [])][:12]}) + '\n')

# ---- sample: 50 per segment, every source checked ----
random.seed(20261129); sample = []
for seg in ('built_2000_plus', 'built_before_2000', 'condo_unit_on_covered_pin'):
    ids = sorted(c for c in targets if targets[c]['segment'] == seg); sample += random.sample(ids, 50)
SRCS = ['esuite', 'esuite_wf', 'layer', 'layer_or_arcgis', 'portal', 'raleigh_portal', 'raleigh_layer', 'wake-wellseptic-septic', 'wake-wellseptic-wells', 'wake-agwells', 'wake-openspacewells', 'tax_report_archive', 'tax_permit_report_archive']
with open(W / 'sample-150.csv', 'w', newline='') as f:
    w = csv.writer(f); w.writerow(['segment', 'pin', 'property_type', 'year_built', 'v11_pin_has_other_property_with_permit', 'reason'] + SRCS)
    for cid in sample:
        t = targets[cid]; h = held.get(cid, [])
        pin_other = any(p != cid and p in built_props for p in by_pin[t['pin']])
        row = [t['segment'], t['pin'], t['property_type'], t['year_built'], pin_other, R[cid]]
        for s in SRCS: row.append(';'.join(sorted({x['how'].split(':')[0] for x in h if x['src'] == s})) or '-')
        w.writerow(row)
summ = {'targets': len(targets), 'candidates': len(cands), 'candidate_properties': len({x['property_cid'] for x in cands}),
        'candidates_by': {'|'.join(map(str, k)): v for k, v in C.Counter((x['rule_status'], x['rule'], x['source'], x['segment'], x['v11_state']) for x in cands).most_common()},
        'candidate_properties_by_status': {s: len({x['property_cid'] for x in cands if x['rule_status'] == s}) for s in ('normal_rule', 'normal_rule_suffix_fix', 'decision_only')},
        'reasons': {f'{a}|{b}': v for (a, b), v in sorted(by.items())}, 'year_built_5y': {f'{a}|{b}': v for (a, b), v in sorted(ybs.items(), key=lambda x: (x[0][0], x[0][1] or 0))},
        'esuite_tally': {'|'.join(map(str, k)): v for k, v in tally.most_common()}, 'portal_files': pfiles, 'raleigh_portal_wf_rows': rp_n, 'tax_workbook_wf_rows': tx_n}
json.dump(summ, open(W / 'summary.json', 'w'), indent=1); print(json.dumps({k: v for k, v in summ.items() if k not in ('year_built_5y', 'esuite_tally')}, indent=1))
