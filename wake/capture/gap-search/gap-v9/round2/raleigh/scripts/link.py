#!/usr/bin/env python3
"""Round 2 (Raleigh gap, Wake NC 37183): link candidates under EXISTING rules only. Report-only: nothing is built or applied.
Rules
  a  PIN in the source is a current (published) parcel, and that PIN holds exactly one property (a gap property).
  b  D9 strict: no PIN / retired PIN in the source; address match (track-b raleigh-build.py addr_match: k_full, k_loose
     fallback, zip narrows, exactly one PIN) AND the smallest containing parcel polygon give the SAME current PIN, which
     holds exactly one property (a gap property).
  c  exact unit address: the permit is on a current PIN (by a or b) that holds several properties (condo/townhouse
     complex); the permit address (street key + unit) equals the own address of exactly one property on that same PIN,
     which is a gap property. c1 = unit designator matches; c2 = the unit has its own street number (no unit) and that
     street key belongs to exactly one property.
Inputs are read only. Output: link-candidates.ndjson + link-summary.json in the round-2 folder.
Usage: link.py [--energov <permits.ndjson>]"""
import csv, json, gzip, re, sys, os, subprocess, collections as C
from pathlib import Path
H = Path((os.environ['WAKE_WORK_DIR'] + '')); TB = H / 'track-b'; TD = H / 'track-d'
R2 = Path(__file__).resolve().parent.parent; R1 = H / 'track-e/gap-v9/raleigh'
EG = Path(sys.argv[sys.argv.index('--energov') + 1]) if '--energov' in sys.argv else TB / 'energov-raleigh/full-run/permits.ndjson'
_src = (TD / 'scripts/addrkey.py').read_text().split('\ninp, col, outp')[0]; _ns = {}; exec(compile(_src, 'addrkey.py', 'exec'), _ns); addr_key = _ns['key']
UNITW = {'UNIT', 'APT', 'STE', 'SUITE', 'BLDG', '#', 'LOT', 'SP', 'SPACE', 'RM', 'FL', 'NO'}

def unorm(u, strip_zero=True):
    if not u: return None
    t = [w for w in re.sub(r'[^A-Z0-9# ]', ' ', str(u).upper()).replace('#', ' # ').split() if w not in UNITW]
    s = ''.join(t)
    if not s: return None
    return re.sub(r'^0+(?=\d)', '', s) if strip_zero else s

parcels = set(json.loads(l)['parcel_identifier'] for l in open(TB / 'work/published/county-tables/parcel.ndjson'))
full, loose, cid2pin, pin2cids, unit_ix, cidrow = C.defaultdict(list), C.defaultdict(list), {}, C.defaultdict(set), C.defaultdict(set), {}
for c in csv.DictReader(open(TD / 'work/county_keys.csv', newline='')):
    cid2pin[c['property_cid']] = c['pin']; pin2cids[c['pin']].add(c['property_cid']); cidrow[c['property_cid']] = c
    if c['k_full']:
        e = (c['pin'], c['property_cid'], c['zip'] or None); full[c['k_full']].append(e); loose[c['k_loose']].append(e)
        unit_ix[(c['k_full'], unorm(c['unit']))].add(c['property_cid'])
T = {r['property_cid']: r for r in csv.DictReader(open(H / 'track-e/gap-v9/raleigh-no-permit.csv'))}

def addr_match(street, z):
    kf, kl, _ = addr_key(street) if street else (None, None, None)
    if not kf or kf.split()[0] == '0': return None, 'no_usable_address'
    cand = full.get(kf) or loose.get(kl)
    if not cand: return None, 'no_match'
    if z and any(e[2] == z for e in cand): cand = [e for e in cand if e[2] == z]
    pins = {p for p, _, _ in cand}; props = {pc for _, pc, _ in cand}
    if len(pins) == 1: return next(iter(pins)), ('unique' if len(props) == 1 else 'one_pin_multi_property')
    return None, 'ambiguous_multi_pin'

def s(v):
    if v is None: return None
    v = re.sub(r'\s+', ' ', str(v)).strip(); return v or None
def z5(v):
    v = s(v); return v[:5] if v and re.match(r'^\d{5}', v) and v[:5] != '00000' else None
def pin10(v):
    v = s(v); return v.zfill(10) if v and re.fullmatch(r'\d{9,10}', v) else (v if v else None)

# ---------------- pools ----------------
pool = []  # dict(source, number, rid, pin, street, unit, zip, x, y, prov, held)
def add(**k): pool.append(k)
# 1 Raleigh trade (geometry: round-2 fetch by OBJECTID for retired/malformed/no-geometry rows; track-d raleigh_geom.csv for no-PIN rows)
geo = {}
for r in csv.DictReader(open(TD / 'work/raleigh_geom.csv')):
    if r['x']: geo[r['oid']] = (float(r['x']), float(r['y']), 'track-d/work/raleigh_geom.csv (Track D fetch by OBJECTID, 2026-11-26)')
g2 = R2 / 'trade-geometry/records.ndjson'
if g2.exists():
    for l in open(g2):
        d = json.loads(l); gm = d.get('geometry') or {}
        if gm.get('x') is not None: geo[str(d['attributes']['OBJECTID'])] = (gm['x'], gm['y'], {'url': d['request_url'], 'method': 'POST', 'raw_file': d['raw_file']})
for l in gzip.open(TB / 'src/raleigh-trade/rows.ndjson.gz', 'rt'):
    d = json.loads(l); a = d['attributes']; cl = s(a.get('countylocation'))
    if cl and not re.match(r'^(WAKE|WAK|WC)$', cl, re.I): continue
    n = s(a.get('permitnum'))
    if not n: continue
    g = geo.get(str(a['OBJECTID']))
    add(source='raleigh_trade', number=n, rid=f"{n}|{s(a.get('permittype'))}", pin=pin10(a.get('pin')), street=s(a.get('originaladdress1')) or s(a.get('originaladdressfull')),
        unit=s(a.get('originaladdress2')), zip=z5(a.get('originalzip')), x=g[0] if g else None, y=g[1] if g else None,
        prov={'layer': 'https://services.arcgis.com/v400IkDOw1ad7Yad/arcgis/rest/services/Permits_Other_Than_Buildings/FeatureServer/0', 'objectid': a['OBJECTID'], 'request': d['request_url'], 'geometry': g[2] if g else None},
        issued=a.get('issueddate'), ptype=s(a.get('permittype')), held='track-b/src/raleigh-trade')
# 2 Raleigh building (team export of Building_Permits, all 185,261 rows incl. published)
for r in json.load(open(TB / 'raleigh-xlsx/rows.json')):
    n = s(r['Permit Number'])
    if not n: continue
    st = s(r['Original Address 1']); x = float(r['Longitude']) if r['Longitude'] else None; y = float(r['Latitude']) if r['Latitude'] else None
    add(source='raleigh_building', number=n, rid=n, pin=pin10(r['PIN #']), street=st, unit=None, zip=z5(r['Original Zip']), x=x, y=y,
        prov={'layer': 'https://services.arcgis.com/v400IkDOw1ad7Yad/arcgis/rest/services/Building_Permits/FeatureServer/0', 'objectid': r['OBJECTID'], 'export': 'track-b/raleigh-xlsx/raw/Building_Permits_-1765082198332487789.xlsx'},
        issued=r['Issued Date'], ptype=r['Permit Type Mapped'], held='track-b/raleigh-xlsx')
# 3 Wake County permit layer
for l in gzip.open(TB / 'src/wake-county/rows.ndjson.gz', 'rt'):
    d = json.loads(l); a = d['attributes']; n = s(a.get('PERMIT_NUMBER'))
    if not n: continue
    add(source='wake_county', number=n, rid=n, pin=pin10(a.get('PIN')), street=s(a.get('MAILING_ADDRESS')), unit=None, zip=z5(a.get('MAILING_POSTAL_CODE')),
        x=a.get('X'), y=a.get('Y'), prov={'layer': 'https://services1.arcgis.com/a7CWfuGP5ZnLYE7I/arcgis/rest/services/BuildingPermits/FeatureServer/0', 'objectid': a['OBJECTID'], 'request': d['request_url']},
        issued=a.get('ISSUE_DATE'), ptype=s(a.get('PERMIT_TYPE')), held='track-b/src/wake-county')
# 4 round-1 permits not held (layer deltas + inspection-only)
for l in open(R1 / 'permits.ndjson'):
    d = json.loads(l); st = s(d.get('address')); st = st.split(' Raleigh,')[0] if st else None
    add(source='round1_' + ('inspection_feed' if 'Inspection' in (d.get('source_layer') or '') or d.get('evidence') != 'permit record' else 'layer_delta'), number=d['permit_number'], rid=d['permit_number'],
        pin=pin10(d.get('pin')), street=st, unit=None, zip=None, x=d.get('lon'), y=d.get('lat'), prov={'request': d.get('request'), 'raw_file': 'track-e/gap-v9/raleigh/' + str(d.get('raw_file'))},
        issued=d.get('issued_date'), ptype=d.get('permit_type'), held='track-e/gap-v9/raleigh/permits.ndjson')
# 5 City of Raleigh EnerGov full search (main session's running pull; read only)
held_nums = set(p['number'] for p in pool)
egseen = set()
if EG.exists():
    for l in open(EG):
        try: d = json.loads(l)
        except Exception: continue
        n = s(d.get('CaseNumber'))
        if not n or n in egseen: continue
        egseen.add(n); A = d.get('Address') or {}
        st = s(' '.join(x for x in [A.get('AddressLine1'), A.get('PreDirection'), A.get('AddressLine2'), A.get('StreetTypeName'), A.get('PostDirection')] if x))
        add(source='raleigh_energov', number=n, rid=n, pin=pin10(d.get('MainParcel')), street=st, unit=s(A.get('UnitOrSuite')), zip=z5(A.get('PostalCode')), x=None, y=None,
            prov={'api': 'https://raleighnc-energovpub.tylerhost.net/apps/selfservice/api/energov/search/search', 'token': d.get('token'), 'case_id': d.get('CaseId'), 'file': str(EG)},
            issued=d.get('IssueDate') or d.get('ApplyDate'), ptype=s(d.get('CaseType')), held=('number already held' if n in held_nums else 'new (EnerGov only)'))
# 5b Wake County EnerGov portal full search (held, track-b/energov/full-run; read only) - rules a and c only (no point)
CP = TB / 'energov/full-run/rows-with-query.ndjson'; cpseen = set()
NOT_PI = set(json.load(open(TB / 'energov/energov-report-v9.json'))['skipped_types'])  # county build: not property improvements
if CP.exists():
    for l in open(CP):
        d = json.loads(l); n = s(d.get('CaseNumber'))
        if not n or n in cpseen: continue
        cpseen.add(n); A = d.get('Address') or {}
        if s(d.get('CaseType')) in NOT_PI or (d.get('CaseType') or '') in NOT_PI: continue
        st = s(' '.join(x for x in [A.get('AddressLine1'), A.get('PreDirection'), A.get('AddressLine2'), A.get('StreetTypeName'), A.get('PostDirection')] if x))
        add(source='wake_county_portal', number=n, rid=n, pin=pin10(d.get('MainParcel')), street=st, unit=s(A.get('UnitOrSuite')), zip=z5(A.get('PostalCode')), x=None, y=None,
            prov={'api': 'https://wakecountync-energovpub.tylerhost.net/apps/selfservice/api/energov/search/search', 'query': d.get('_query'), 'page': d.get('_page'), 'fetched_at': d.get('_fetched_at'), 'case_id': d.get('CaseId')},
            issued=d.get('IssueDate') or d.get('ApplyDate'), ptype=s(d.get('CaseType')), held='track-b/energov/full-run (county portal)')
# 6 Wake County septic / well permits (round-2 harvest)
for sub, numf in (('wake-septic', 'PERMIT_NUMBER'), ('wake-wells', 'PERMITNUM')):
    f = R2 / sub / 'records.ndjson'
    if not f.exists(): continue
    for l in open(f):
        d = json.loads(l); a = d['attributes']; n = s(a.get(numf)); gm = d.get('geometry') or {}
        if not n: continue
        add(source=sub.replace('-', '_'), number=n, rid=n, pin=pin10(a.get('PIN_NUM')), street=None, unit=None, zip=None, x=gm.get('x'), y=gm.get('y'),
            prov={'request': d['request_url'], 'raw_file': d['raw_file'], 'objectid': a.get('OBJECTID')}, issued=a.get('OPERATION_DATE'), ptype=sub,
            held='round2/' + sub + ('; number also in county portal rows' if n in cpseen else '; number not in county portal rows'))
print('pool', C.Counter(p['source'] for p in pool), file=sys.stderr)

# ---------------- smallest containing polygon for points that need rule b ----------------
need = [i for i, p in enumerate(pool) if not (p['pin'] in parcels) and p['x'] is not None and p['y'] is not None]
W = R2 / 'work'; W.mkdir(exist_ok=True)
with open(W / 'points.csv', 'w', newline='') as f:
    w = csv.writer(f); w.writerow(['i', 'x', 'y']); [w.writerow([i, pool[i]['x'], pool[i]['y']]) for i in need]
sql = f"""load spatial; attach '{TD}/work/wake.duckdb' as d (read_only);
create temp table p as select i::bigint i, ST_Point(x::double, y::double) g from read_csv('{W}/points.csv', all_varchar=true);
copy (select i, list(property_cid order by a)[1] property_cid, min(a) amin, list(a order by a) areas, list(property_cid order by a) cids
      from (select p.i, q.property_cid, ST_Area(q.g) a from p join d.poly q on ST_Contains(q.g, p.g)) group by i) to '{W}/pip.csv' (header);"""
if need: subprocess.run(['duckdb', '-c', sql], check=True)
pip = {}
if need:
    for r in csv.DictReader(open(W / 'pip.csv')):
        cids = re.findall(r'baguqee\w+', r['cids']); areas = [float(x) for x in re.findall(r'[-\d.eE+]+', r['areas'])]
        smallest = {cid2pin.get(c) for c, a in zip(cids, areas) if abs(a - areas[0]) <= 1e-12}
        pip[int(r['i'])] = (cid2pin.get(r['property_cid']), len(smallest) > 1)
print('points', len(need), 'in polygon', len(pip), file=sys.stderr)

# ---------------- same-permit check for EnerGov legacy numbers (A-B-TT-N) against the held layers ----------------
TT = {'MC': 'MECHANICAL', 'EL': 'ELECTRICAL', 'PL': 'PLUMBING', 'FP': 'FIRE PROTECTION'}
held_ix = C.defaultdict(list)
for p in pool:
    if p['source'] in ('raleigh_trade', 'raleigh_building'):
        kf = addr_key(p['street'])[0] if p['street'] else None
        held_ix[(p['source'], p['number'], p['ptype'] if p['source'] == 'raleigh_trade' else None)].append((p['rid'], p['pin'], kf))
def same_held(p, kf):
    m = re.match(r'^\d+-\d+-([A-Z]+)(?:-S)?-(\d+)$', p['number'] or '')
    keys = [('raleigh_building', p['number'], None)] + ([('raleigh_trade', m.group(2), TT.get(m.group(1)))] if m and m.group(1) in TT else []) + ([('raleigh_building', m.group(2), None)] if m and m.group(1) == 'BL' else [])
    for k in keys:
        for rid, pin, hk in held_ix.get(k, []):
            if hk and hk == kf: return {'held_as': f'{k[0]}:{rid}', 'held_pin': pin, 'held_pin_current': pin in parcels}
    return None
NONB = re.compile(r'RIGHT.?OF.?WAY|\bROW\b|ZONING|\bZONE\b|\bSIGN|FLOOD|STORM|LAND DISTURB|UTILIT|URBAN FOREST|TREE|WATERSHED|WATERCOURSE|STUB|DSENG|INFRA|ENCROACH|SIDEWALK|DRIVEWAY|GRADING|LAND DEVELOP|PUBLIC|ANNEX|SUBDIV|SITE', re.I)
def tclass(p):
    if p['source'] in ('wake_septic', 'wake_wells'): return 'septic/well'
    t = f"{p['ptype'] or ''} {p['number'] if p['source'] == 'raleigh_energov' else ''}"
    if p['source'] == 'raleigh_energov' and re.match(r'^(PU|SC|ROW|UF|ZONE|WCB|INFRA|LDG|FL|ENC|SCON|WSWP|PUINF|TF|PUMP)-', p['number']): return 'site/zoning/utility'
    if p['source'] == 'raleigh_energov' and re.match(r'^\d+-\d+-(SC|SI|RW|ZN|UF|ST|LD)', p['number']): return 'site/zoning/utility'
    return 'site/zoning/utility' if NONB.search(t) else 'building/trade'

# ---------------- rules ----------------
out = []; tally = C.Counter(); seen = set(); diag = C.Counter(); diag_props = C.defaultdict(set)
for i, p in enumerate(pool):
    cur = p['pin'] if p['pin'] in parcels else None; ev = {}
    if cur: lp, how = cur, 'a'; ev['source_pin'] = cur
    else:
        if p['x'] is None: tally[(p['source'], 'no current PIN, no point')] += 1; continue
        apin, acls = addr_match(p['street'], p['zip']); pp = pip.get(i); ppin, tie = (pp if pp else (None, False))
        if not (apin and ppin and apin == ppin and not tie):
            tally[(p['source'], 'b rejected')] += 1
            tp = {x for x in (ppin, apin) if x and any(c in T for c in pin2cids.get(x, ()))}
            if tp:
                why = 'tie' if tie and apin == ppin else ('address_point_conflict' if apin and ppin else (f'point_only (address {acls})' if ppin else 'address_only (no polygon)'))
                diag[why] += 1; diag_props[why].update(c for x in tp for c in pin2cids.get(x, ()) if c in T and len(pin2cids[x]) == 1)
            continue
        lp, how = apin, 'b'; ev.update({'source_pin': p['pin'], 'address_pin': apin, 'address_class': acls, 'polygon_pin': ppin, 'point': [p['x'], p['y']]})
    cids = pin2cids.get(lp, set())
    tgt, rule = None, None
    if len(cids) == 1:
        c = next(iter(cids))
        if c in T: tgt, rule = c, how
    elif any(c in T for c in cids):
        kf, _, u0 = addr_key(p['street']) if p['street'] else (None, None, None)
        u = p['unit'] or u0
        if kf:
            if u:
                m = unit_ix.get((kf, unorm(u))) or set()
                m = {c for c in m if cid2pin[c] == lp}
                if len(m) == 1 and next(iter(m)) in T:
                    tgt, rule = next(iter(m)), 'c1'; ev.update({'permit_unit': u, 'unit_exact': unorm(u, False) == unorm(cidrow[tgt]['unit'], False)})
            else:
                allk = {e[1] for e in full.get(kf, [])}
                if len(allk) == 1:
                    c = next(iter(allk))
                    if cid2pin[c] == lp and c in T and not cidrow[c]['unit']: tgt, rule = c, 'c2'
        if tgt: ev['pin_rule'] = how; ev['complex_pin_properties'] = len(cids)
    if not tgt: tally[(p['source'], f'{how} linked, not a gap property')] += 1; continue
    k = (p['source'], p['rid'], tgt)
    if k in seen: continue
    seen.add(k)
    t = T[tgt]
    if p['source'] == 'raleigh_energov':
        sh = same_held(p, addr_key(p['street'])[0] if p['street'] else None)
        if sh: ev['same_permit_held'] = sh
        if sh and sh['held_pin_current'] and sh['held_pin'] != lp:
            tally[(p['source'], 'rejected: same permit held on another current PIN (sources disagree)')] += 1; seen.discard(k); continue
    tally[(p['source'], 'candidate ' + rule)] += 1
    out.append({'type_class': tclass(p), 'permit_number': p['number'], 'request_identifier': p['rid'], 'source': p['source'], 'permit_type': p['ptype'], 'issued_raw': p['issued'],
                'gap_property_cid': tgt, 'gap_pin': t['pin'], 'gap_reid': t['reid'], 'segment': t['segment'], 'year_built': t['year_built'], 'property_type': t['property_type'],
                'rule': rule, 'evidence': {**ev, 'permit_street': p['street'], 'permit_zip': p['zip'], 'gap_address_key': cidrow[tgt]['k_full'], 'gap_unit': cidrow[tgt]['unit'] or None},
                'held': p['held'], 'provenance': p['prov']})
with open(R2 / 'link-candidates.ndjson', 'w') as f:
    for x in out: f.write(json.dumps(x) + '\n')
by = C.defaultdict(lambda: C.Counter()); props = C.defaultdict(set)
for x in out: by[x['rule']][x['segment']] += 1; props[x['rule']].add(x['gap_property_cid'])
allp = {x['gap_property_cid'] for x in out}
seg = C.Counter(T[c]['segment'] for c in allp)
tc = C.defaultdict(set)
for x in out: tc[x['type_class']].add(x['gap_property_cid'])
bt = tc['building/trade']
summ = {'properties_by_type_class': {k: len(v) for k, v in tc.items()}, 'building_trade_properties_by_segment': dict(C.Counter(T[c]['segment'] for c in bt)),
        'candidates_by_type_class_rule': {f'{a} | {b}': n for (a, b), n in C.Counter((x['type_class'], x['rule']) for x in out).most_common()},
        'energov_same_permit_held': dict(C.Counter(('held_pin_current' if x['evidence']['same_permit_held']['held_pin_current'] else 'held_pin_retired_or_none') for x in out if x['evidence'].get('same_permit_held'))),
        'pool': dict(C.Counter(p['source'] for p in pool)), 'energov_file': str(EG), 'energov_distinct_numbers': len(egseen),
        'candidates': len(out), 'candidates_by_rule_segment': {k: dict(v) for k, v in by.items()}, 'properties_by_rule': {k: len(v) for k, v in props.items()},
        'target_properties_covered': len(allp), 'covered_by_segment': dict(seg), 'by_source_rule': dict(C.Counter((x['source'], x['rule']) for x in out).most_common()),
        'tally': {f'{a} | {b}': n for (a, b), n in sorted(tally.items())}}
summ['b_rejects_touching_gap_pins'] = {k: {'permits': v, 'single_property_gap_properties': len(diag_props[k])} for k, v in diag.items()}
summ['b_rejects_any_gap_property'] = len(set().union(*diag_props.values()) - allp) if diag_props else 0
summ['by_source_rule'] = {f'{a} | {b}': n for (a, b), n in summ['by_source_rule'].items()}
json.dump(summ, open(R2 / 'link-summary.json', 'w'), indent=1); print(json.dumps(summ, indent=1))
