#!/usr/bin/env python3
"""Raleigh gap after v11 (Wake NC 37183). Report-only, read-only on every input; no requests.
1. Pool every Raleigh-relevant permit we hold: Raleigh trade + building layers, Wake County permit layer, round-1 deltas and
   inspection-feed permits, the City EnerGov portal pages (full run, 1,464,995 numbers), the county EnerGov pages, Wake septic/wells.
2. Existing rules only:  a  PIN in source = current parcel with one property (a gap property)
                         b  D9 strict: source PIN absent/retired; address match and smallest containing polygon give the same PIN
                         c1 D34 unit designator: permit on a multi-property PIN (by a/b) names exactly one unit on that PIN
                         c2 D34 own street address: unit has its own street number that belongs to exactly one property countywide
   (the v11 Raleigh-portal address rule -- address names exactly one property -- is also checked as 'v11addr', for completeness)
3. Sample 50 gap properties per segment and record every held row that touches each one (PIN, exact/loose address, point in
   its polygon), for the reason breakdown.
Outputs (work/ and ../): candidates.ndjson, work/sample-diagnostics.ndjson, work/summary.json"""
import csv, json, gzip, re, sys, os, random, subprocess, collections as C
from pathlib import Path
H = Path((os.environ['WAKE_WORK_DIR'] + '')); TB = H / 'track-b'; TD = H / 'track-d'
OUT = Path(__file__).resolve().parent.parent; W = OUT / 'work'; R2 = H / 'track-e/gap-v9/round2/raleigh'; R1 = H / 'track-e/gap-v9/raleigh'
_src = (TD / 'scripts/addrkey.py').read_text().split('\ninp, col, outp')[0]; _ns = {}; exec(compile(_src, 'addrkey.py', 'exec'), _ns); addr_key = _ns['key']
UNITW = {'UNIT', 'APT', 'STE', 'SUITE', 'BLDG', '#', 'LOT', 'SP', 'SPACE', 'RM', 'FL', 'NO'}
def unorm(u, strip_zero=True):
    if not u: return None
    t = [w for w in re.sub(r'[^A-Z0-9# ]', ' ', str(u).upper()).replace('#', ' # ').split() if w not in UNITW]
    s = ''.join(t)
    if not s: return None
    return re.sub(r'^0+(?=\d)', '', s) if strip_zero else s
def s_(v):
    if v is None: return None
    v = re.sub(r'\s+', ' ', str(v)).strip(); return v or None
def z5(v):
    v = s_(v); return v[:5] if v and re.match(r'^\d{5}', v) and v[:5] != '00000' else None
def pin10(v):
    v = s_(v); return v.zfill(10) if v and re.fullmatch(r'\d{9,10}', v) else (v if v else None)
log = lambda *a: print(*a, file=sys.stderr, flush=True)

parcels = set(json.loads(l)['parcel_identifier'] for l in open(TB / 'work/published/county-tables/parcel.ndjson'))
full, loose, cid2pin, pin2cids, unit_ix, cidrow = C.defaultdict(list), C.defaultdict(list), {}, C.defaultdict(set), C.defaultdict(set), {}
for c in csv.DictReader(open(TD / 'work/county_keys.csv', newline='')):
    cid2pin[c['property_cid']] = c['pin']; pin2cids[c['pin']].add(c['property_cid']); cidrow[c['property_cid']] = c
    if c['k_full']:
        e = (c['pin'], c['property_cid'], c['zip'] or None); full[c['k_full']].append(e); loose[c['k_loose']].append(e)
        unit_ix[(c['k_full'], unorm(c['unit']))].add(c['property_cid'])
T = {r['property_cid']: r for r in csv.DictReader(open(H / 'track-e/gap-v11/raleigh-no-permit.csv'))}
log('gap', len(T))

def addr_match(street, z):
    kf, kl, _ = addr_key(street) if street else (None, None, None)
    if not kf or kf.split()[0].lstrip('0') == '': return None, 'no_usable_address'
    kf = ' '.join([kf.split()[0].lstrip('0')] + kf.split()[1:]); kl = ' '.join([kl.split()[0].lstrip('0')] + kl.split()[1:])
    cand = full.get(kf) or loose.get(kl)
    if not cand: return None, 'no_match'
    if z and any(e[2] == z for e in cand): cand = [e for e in cand if e[2] == z]
    pins = {p for p, _, _ in cand}; props = {pc for _, pc, _ in cand}
    if len(pins) == 1: return next(iter(pins)), ('unique' if len(props) == 1 else 'one_pin_multi_property')
    return None, 'ambiguous_multi_pin'

# ---------------- v11 state ----------------
T11 = TB / 'work/full-v11/tables/property_improvement/*.parquet'
def q(sql): return subprocess.run(['duckdb', '-csv', '-noheader', '-c', sql], capture_output=True, text=True, check=True).stdout.splitlines()
v11_by_pin = C.defaultdict(set); v11_nums = set()
v11_rids = set(); v11_rid_by_pin = C.defaultdict(set)
for line in csv.reader(q(f"select property_cid, permit_number, request_identifier from read_parquet('{T11}')")):
    pc, n, rid = line; v11_nums.add(n); v11_by_pin[cid2pin.get(pc)].add(n); v11_rids.add(rid); v11_rid_by_pin[cid2pin.get(pc)].add(rid)
v11_cids = set(x.strip('"') for x in q(f"select distinct property_cid from read_parquet('{T11}')"))
assert not (set(T) & v11_cids), 'gap property has a v11 permit'
log('v11 permits', len(v11_nums))

# ---------------- pool: tuples (src, number, rid, pin, street, unit, zip, x, y, ptype, issued, prov) ----------------
pool = []
geo = {}
for r in csv.DictReader(open(TD / 'work/raleigh_geom.csv')):
    if r['x']: geo[r['oid']] = (float(r['x']), float(r['y']), 'track-d/work/raleigh_geom.csv')
for l in open(R2 / 'trade-geometry/records.ndjson'):
    d = json.loads(l); gm = d.get('geometry') or {}
    if gm.get('x') is not None: geo[str(d['attributes']['OBJECTID'])] = (gm['x'], gm['y'], 'track-e/gap-v9/round2/raleigh/trade-geometry/' + str(d.get('raw_file')))
LT = 'https://services.arcgis.com/v400IkDOw1ad7Yad/arcgis/rest/services/Permits_Other_Than_Buildings/FeatureServer/0'
for l in gzip.open(TB / 'src/raleigh-trade/rows.ndjson.gz', 'rt'):
    d = json.loads(l); a = d['attributes']; cl = s_(a.get('countylocation'))
    if cl and not re.match(r'^(WAKE|WAK|WC)$', cl, re.I): continue
    n = s_(a.get('permitnum'))
    if not n: continue
    g = geo.get(str(a['OBJECTID']))
    pool.append(('raleigh_trade', n, f"{n}|{s_(a.get('permittype'))}", pin10(a.get('pin')), s_(a.get('originaladdress1')) or s_(a.get('originaladdressfull')), s_(a.get('originaladdress2')),
                 z5(a.get('originalzip')), g[0] if g else None, g[1] if g else None, s_(a.get('permittype')), a.get('issueddate'),
                 {'layer': LT, 'objectid': a['OBJECTID'], 'request': d.get('request_url'), 'geometry': g[2] if g else None}))
LB = 'https://services.arcgis.com/v400IkDOw1ad7Yad/arcgis/rest/services/Building_Permits/FeatureServer/0'
for r in json.load(open(TB / 'raleigh-xlsx/rows.json')):
    n = s_(r['Permit Number'])
    if not n: continue
    pool.append(('raleigh_building', n, n, pin10(r['PIN #']), s_(r['Original Address 1']), None, z5(r['Original Zip']),
                 float(r['Longitude']) if r['Longitude'] else None, float(r['Latitude']) if r['Latitude'] else None, r['Permit Type Mapped'], r['Issued Date'],
                 {'layer': LB, 'objectid': r['OBJECTID'], 'export': 'track-b/raleigh-xlsx/raw/Building_Permits_-1765082198332487789.xlsx'}))
for l in gzip.open(TB / 'src/wake-county/rows.ndjson.gz', 'rt'):
    d = json.loads(l); a = d['attributes']; n = s_(a.get('PERMIT_NUMBER'))
    if not n: continue
    pool.append(('wake_county', n, n, pin10(a.get('PIN')), s_(a.get('MAILING_ADDRESS')), None, z5(a.get('MAILING_POSTAL_CODE')), a.get('X'), a.get('Y'), s_(a.get('PERMIT_TYPE')), a.get('ISSUE_DATE'),
                 {'layer': 'https://services1.arcgis.com/a7CWfuGP5ZnLYE7I/arcgis/rest/services/BuildingPermits/FeatureServer/0', 'objectid': a['OBJECTID'], 'request': d.get('request_url')}))
for l in open(R1 / 'permits.ndjson'):
    d = json.loads(l); st = s_(d.get('address')); st = st.split(' Raleigh,')[0] if st else None
    src = 'round1_' + ('inspection_feed' if 'Inspection' in (d.get('source_layer') or '') or d.get('evidence') != 'permit record' else 'layer_delta')
    pool.append((src, d['permit_number'], d['permit_number'], pin10(d.get('pin')), st, None, None, d.get('lon'), d.get('lat'), d.get('permit_type'), d.get('issued_date'),
                 {'request': d.get('request'), 'raw_file': 'track-e/gap-v9/raleigh/' + str(d.get('raw_file'))}))
NOT_PI = set(json.load(open(TB / 'energov/energov-report-v9.json'))['skipped_types'])
for src, f in (('raleigh_portal', W / 'raleigh-portal.ndjson.gz'), ('county_portal', W / 'county-portal.ndjson.gz')):
    for l in gzip.open(f, 'rt'):
        d = json.loads(l)
        if src == 'county_portal' and (s_(d['type']) in NOT_PI or (d['type'] or '') in NOT_PI): continue
        st = s_(' '.join(x for x in [d['a1'], d['pre'], d['a2'], d['sfx'], d['post']] if x))
        pool.append((src, d['n'], d['n'], pin10(d['pin']), st, s_(d['unit']), z5(d['zip']), None, None, s_(d['type']), d['issue'] or d['apply'],
                     {'api': d['api'], 'body': d['q'], 'page': d['page'], 'case_id': d['case_id'], 'disp': d['disp'], 'status': d['st']}))
for sub, numf in (('wake-septic', 'PERMIT_NUMBER'), ('wake-wells', 'PERMITNUM')):
    for l in open(R2 / sub / 'records.ndjson'):
        d = json.loads(l); a = d['attributes']; n = s_(a.get(numf)); gm = d.get('geometry') or {}
        if not n: continue
        pool.append((sub.replace('-', '_'), n, n, pin10(a.get('PIN_NUM')), None, None, None, gm.get('x'), gm.get('y'), sub, a.get('OPERATION_DATE'),
                     {'request': d['request_url'], 'raw_file': d['raw_file'], 'objectid': a.get('OBJECTID')}))
log('pool', C.Counter(p[0] for p in pool))

# ---------------- type class (v11 portal typing + round-2 class) ----------------
RSKIP = re.compile(r'(?i)SIGN PERMIT|ZONING|STORMWATER|URBAN FORESTRY|TREE |TEMPORARY STREET|FLOODPLAIN|FEMA|ABC |HOME BASED|VERIFICATION|WATERCOURSE|ASSESS FIRE|FOOD|SPECIAL EVENT|NOISE|ALCOHOL|BUSINESS|SUBDIVISION|SITE PLAN|PLAN REVIEW|ANNEXATION|REZONING|VARIANCE')
NONB = re.compile(r'RIGHT.?OF.?WAY|\bROW\b|ZONING|\bZONE\b|\bSIGN|FLOOD|STORM|LAND DISTURB|UTILIT|URBAN FOREST|TREE|WATERSHED|WATERCOURSE|STUB|DSENG|INFRA|ENCROACH|SIDEWALK|DRIVEWAY|GRADING|LAND DEVELOP|PUBLIC|ANNEX|SUBDIV|SITE', re.I)
def tclass(p):
    src, n, pt = p[0], p[1], p[9] or ''
    if src in ('wake_septic', 'wake_wells'): return 'septic/well'
    if src == 'raleigh_portal':
        if RSKIP.search(pt): return 'not_improvement(v11 typing)'
        if re.match(r'^(PU|SC|ROW|UF|ZONE|WCB|INFRA|LDG|FL|ENC|SCON|WSWP|PUINF|TF|PUMP)-', n) or re.match(r'^\d+-\d+-(SC|SI|RW|ZN|UF|ST|LD)', n): return 'site/zoning/utility'
    return 'site/zoning/utility' if NONB.search(pt) else 'building/trade'

# ---------------- polygons ----------------
need = [i for i, p in enumerate(pool) if p[3] not in parcels and p[7] is not None and p[8] is not None]
with open(W / 'points.csv', 'w', newline='') as f:
    w = csv.writer(f); w.writerow(['i', 'x', 'y']); [w.writerow([i, pool[i][7], pool[i][8]]) for i in need]
if not (W / 'pip.csv').exists() or '--repip' in sys.argv:
    sql = f"""load spatial; attach '{TD}/work/wake.duckdb' as d (read_only);
create temp table p as select i::bigint i, ST_Point(x::double, y::double) g from read_csv('{W}/points.csv', all_varchar=true);
copy (select i, list(property_cid order by a)[1] property_cid, min(a) amin, list(a order by a) areas, list(property_cid order by a) cids
      from (select p.i, q.property_cid, ST_Area(q.g) a from p join d.poly q on ST_Contains(q.g, p.g)) group by i) to '{W}/pip.csv' (header);"""
    subprocess.run(['duckdb', '-c', sql], check=True)
pip = {}
for r in csv.DictReader(open(W / 'pip.csv')):
    cids = re.findall(r'baguqee\w+', r['cids']); areas = [float(x) for x in re.findall(r'[-\d.eE+]+', r['areas'])]
    smallest = {cid2pin.get(c) for c, a in zip(cids, areas) if abs(a - areas[0]) <= 1e-12}
    pip[int(r['i'])] = (cid2pin.get(r['property_cid']), len(smallest) > 1, r['property_cid'])
log('points', len(need), 'in polygon', len(pip))

# same permit held in the layers (portal legacy numbers A-B-TT-N and 6-digit groups)
TT = {'MC': 'MECHANICAL', 'EL': 'ELECTRICAL', 'PL': 'PLUMBING', 'FP': 'FIRE PROTECTION'}
held_ix = C.defaultdict(list)
for p in pool:
    if p[0] in ('raleigh_trade', 'raleigh_building'):
        held_ix[(p[0], p[1], p[9] if p[0] == 'raleigh_trade' else None)].append((p[2], p[3], addr_key(p[4])[0] if p[4] else None))
def same_held(p, kf):
    m = re.match(r'^\d+-\d+-([A-Z]+)(?:-S)?-(\d+)$', p[1] or '')
    keys = [('raleigh_building', p[1], None)] + ([('raleigh_trade', m.group(2), TT.get(m.group(1)))] if m and m.group(1) in TT else []) + ([('raleigh_building', m.group(2), None)] if m and m.group(1) == 'BL' else [])
    for k in keys:
        for rid, pin, hk in held_ix.get(k, []):
            if hk and hk == kf: return {'held_as': f'{k[0]}:{rid}', 'held_pin': pin, 'held_pin_current': pin in parcels, 'held_number': k[1]}
    return None

# ---------------- rules ----------------
def link(i, p):
    """-> (pin, how, ev) or (None, reason, ev)"""
    ev = {}
    if p[3] in parcels: return p[3], 'a', {'source_pin': p[3]}
    if p[7] is None:
        if p[0] in ('raleigh_portal', 'county_portal'):
            apin, acls = addr_match(p[4], p[6]); ev = {'address_pin': apin, 'address_class': acls, 'source_pin': p[3]}
            return (apin, 'v11addr', ev) if apin and apin in parcels else (None, 'no_point;address_' + acls, ev)
        return None, 'no_current_pin_no_point', ev
    apin, acls = addr_match(p[4], p[6]); pp = pip.get(i); ppin, tie = (pp[0], pp[1]) if pp else (None, False)
    ev = {'source_pin': p[3], 'address_pin': apin, 'address_class': acls, 'polygon_pin': ppin, 'point': [p[7], p[8]]}
    if apin and ppin and apin == ppin and not tie: return apin, 'b', ev
    why = 'tie' if tie and apin == ppin else ('address_point_conflict' if apin and ppin else (f'point_only(address_{acls})' if ppin else 'address_only(no_polygon)'))
    return None, 'b_reject:' + why, ev

def target(p, lp, how):
    cids = pin2cids.get(lp, set())
    if len(cids) == 1:
        c = next(iter(cids)); return (c, how, {}) if c in T else (None, None, {})
    if not any(c in T for c in cids): return None, None, {}
    kf, _, u0 = addr_key(p[4]) if p[4] else (None, None, None); u = p[5] or u0; ev = {}
    if kf:
        kf = ' '.join([kf.split()[0].lstrip('0') or '0'] + kf.split()[1:])
        if u:
            m = {c for c in unit_ix.get((kf, unorm(u))) or set() if cid2pin[c] == lp}
            if len(m) == 1 and next(iter(m)) in T:
                c = next(iter(m)); return c, 'c1', {'permit_unit': u, 'unit_exact': unorm(u, False) == unorm(cidrow[c]['unit'], False), 'pin_rule': how, 'complex_pin_properties': len(cids)}
        else:
            allk = {e[1] for e in full.get(kf, [])}
            if len(allk) == 1:
                c = next(iter(allk))
                if cid2pin[c] == lp and c in T and not cidrow[c]['unit']: return c, 'c2', {'pin_rule': how, 'complex_pin_properties': len(cids)}
    return None, None, {}

out = []; seen = set(); tally = C.Counter(); reject_props = C.defaultdict(set)
links_by_i = {}
for i, p in enumerate(pool):
    lp, how, ev = link(i, p)
    links_by_i[i] = (lp, how)
    if not lp:
        tally[(p[0], how.split(';')[0].split(':')[0])] += 1
        for x in (ev.get('address_pin'), ev.get('polygon_pin')):
            if x and len(pin2cids.get(x, ())) == 1 and next(iter(pin2cids[x])) in T: reject_props[how].add(next(iter(pin2cids[x])))
        continue
    tgt, rule, ev2 = target(p, lp, how)
    if not tgt and p[4]:
        # c3 / xpin: the permit's own address names exactly one gap property countywide, but that property is on another PIN
        kf, _, u0 = addr_key(p[4]); u = p[5] or u0
        if kf:
            kf = ' '.join([kf.split()[0].lstrip('0') or '0'] + kf.split()[1:])
            if u:
                m = unit_ix.get((kf, unorm(u))) or set()
                if len(m) == 1 and next(iter(m)) in T and cid2pin[next(iter(m))] != lp:
                    tgt = next(iter(m)); rule = 'c3'; ev2 = {'permit_unit': u, 'unit_exact': unorm(u, False) == unorm(cidrow[tgt]['unit'], False), 'pin_rule': how, 'permit_placed_on_pin': lp,
                          'unit_pin_properties': len(pin2cids[cid2pin[tgt]]), 'placed_pin_properties': len(pin2cids.get(lp, ()))}
            else:
                allk = {e[1] for e in full.get(kf, [])}
                if len(allk) == 1:
                    c = next(iter(allk))
                    if c in T and cid2pin[c] != lp and not cidrow[c]['unit']:
                        tgt = c; rule = 'xpin'; ev2 = {'pin_rule': how, 'permit_placed_on_pin': lp, 'own_pin_properties': len(pin2cids[cid2pin[c]]), 'placed_pin_properties': len(pin2cids.get(lp, ()))}
    if not tgt: continue
    k = (p[0], p[2], tgt)
    if k in seen: continue
    seen.add(k); ev.update(ev2)
    t = T[tgt]; tc = tclass(p)
    sh = same_held(p, addr_key(p[4])[0] if p[4] else None) if p[0] == 'raleigh_portal' else None
    if sh: ev['same_permit_held'] = sh
    flags = []
    if sh and sh['held_pin_current'] and sh['held_pin'] != lp: flags.append('same_permit_held_on_other_current_pin')
    in_v11 = p[1] in v11_nums or (sh and sh['held_number'] in v11_by_pin.get(lp, ()))
    on_pin_v11 = p[1] in v11_by_pin.get(lp, ()) or bool(sh and sh['held_number'] in v11_by_pin.get(lp, ()))
    if p[0] == 'raleigh_trade':  # trade numbers repeat across permit types: compare number|type
        in_v11 = p[2] in v11_rids; on_pin_v11 = p[2] in v11_rid_by_pin.get(lp, ())
    if rule in ('a', 'b', 'v11addr') and in_v11 and not on_pin_v11: flags.append('number_in_v11_on_other_pin')
    if rule == 'c1' and ev.get('unit_exact') is False: flags.append('unit_leading_zero')
    out.append({'type_class': tc, 'permit_number': p[1], 'request_identifier': p[2], 'source': p[0], 'permit_type': p[9], 'issued_raw': p[10],
                'gap_property_cid': tgt, 'gap_pin': t['pin'], 'gap_reid': t['reid'], 'segment': t['segment'], 'year_built': t['year_built'], 'property_type': t['property_type'],
                'rule': rule, 'in_v11': bool(in_v11), 'on_complex_pin_in_v11': on_pin_v11, 'flags': flags,
                'evidence': {**ev, 'permit_street': p[4], 'permit_unit': p[5], 'permit_zip': p[6], 'gap_address_key': cidrow[tgt]['k_full'], 'gap_unit': cidrow[tgt]['unit'] or None},
                'provenance': p[11]})
log('raw candidates', len(out))

# ---------------- sample diagnostics ----------------
rnd = random.Random(20261129); bys = C.defaultdict(list)
for c, r in T.items(): bys[r['segment']].append(c)
sample = {}
for sg, L in sorted(bys.items()):
    L = sorted(L); pick = rnd.sample(L, min(50, len(L)))
    for c in pick: sample[c] = sg
SAMPLE_IDS = set(sample)
if os.environ.get('ALL'): sample = {c: r['segment'] for c, r in T.items()}
sk_full = C.defaultdict(set); sk_loose = C.defaultdict(set); spin = C.defaultdict(set); sk_num_street = C.defaultdict(set)
for c in sample:
    r = cidrow[c]
    if r['k_full']: sk_full[r['k_full']].add(c); sk_loose[r['k_loose']].add(c)
    spin[r['pin']].add(c)
# polygons of sampled properties: find pool points inside (bbox prefilter)
with open(W / 'sample.csv', 'w') as f: f.write('property_cid\n' + '\n'.join(sample) + '\n')
pts_all = W / 'points-all.csv'
with open(pts_all, 'w', newline='') as f:
    w = csv.writer(f); w.writerow(['i', 'x', 'y']); [w.writerow([i, p[7], p[8]]) for i, p in enumerate(pool) if p[7] is not None and p[8] is not None]
sql = f"""load spatial; attach '{TD}/work/wake.duckdb' as d (read_only);
create temp table s as select q.property_cid, q.g, ST_XMin(q.g) x0, ST_XMax(q.g) x1, ST_YMin(q.g) y0, ST_YMax(q.g) y1 from d.poly q join read_csv('{W}/sample.csv', all_varchar=true) u using(property_cid);
create temp table p as select i::bigint i, x::double x, y::double y from read_csv('{pts_all}', all_varchar=true);
copy (select s.property_cid, p.i from s join p on p.x between s.x0 and s.x1 and p.y between s.y0 and s.y1 where ST_Contains(s.g, ST_Point(p.x, p.y))) to '{W}/sample-pip.csv' (header);
copy (select property_cid from s) to '{W}/sample-has-poly.csv' (header);"""
subprocess.run(['duckdb', '-c', sql], check=True)
inpoly = C.defaultdict(set)
for r in csv.DictReader(open(W / 'sample-pip.csv')): inpoly[int(r['i'])].add(r['property_cid'])
haspoly = set(r['property_cid'] for r in csv.DictReader(open(W / 'sample-has-poly.csv')))
cand_by = C.defaultdict(list)
for x in out: cand_by[x['gap_property_cid']].append(x)
diag = {c: {'touch': []} for c in sample}
for i, p in enumerate(pool):
    hits = set()
    how = []
    if p[3] in spin: hits |= spin[p[3]]; how.append('pin')
    if p[4]:
        kf, kl, u0 = addr_key(p[4])
        if kf:
            kf = ' '.join([kf.split()[0].lstrip('0') or '0'] + kf.split()[1:]); kl = ' '.join([kl.split()[0].lstrip('0') or '0'] + kl.split()[1:])
            if kf in sk_full: hits |= sk_full[kf]; how.append('addr_full')
            elif kl in sk_loose: hits |= sk_loose[kl]; how.append('addr_loose')
    if i in inpoly: hits |= inpoly[i]; how.append('point_in_polygon')
    if not hits: continue
    lp, lhow = links_by_i[i]
    for c in hits:
        if how == ['pin']:
            diag[c]['pin_only'] = diag[c].get('pin_only', 0) + 1
            if diag[c]['pin_only'] > 50: continue
        diag[c]['touch'].append({'source': p[0], 'number': p[1], 'type': p[9], 'class': tclass(p), 'issued': p[10], 'src_pin': p[3], 'src_pin_current': p[3] in parcels,
                                 'street': p[4], 'unit': p[5], 'has_point': p[7] is not None, 'how': how, 'linked_pin': lp, 'link_rule': lhow,
                                 'in_v11': (p[2] in v11_rids) if p[0] == 'raleigh_trade' else (p[1] in v11_nums), 'on_gap_pin_v11': p[1] in v11_by_pin.get(cid2pin[c], ())})
with open(W / ('all-diagnostics.ndjson' if os.environ.get('ALL') else 'sample-diagnostics.ndjson'), 'w') as f:
    for c, sg in sample.items():
        r = cidrow[c]; t = T[c]
        f.write(json.dumps({'property_cid': c, 'segment': sg, 'in_sample': c in SAMPLE_IDS, 'pin': r['pin'], 'reid': r['reid'], 'k_full': r['k_full'], 'unit': r['unit'], 'zip': r['zip'], 'property_type': t['property_type'],
                            'year_built': t['year_built'], 'pin_properties': len(pin2cids[r['pin']]), 'pin_v11_permits': len(v11_by_pin.get(r['pin'], ())),
                            'has_polygon': c in haspoly, 'candidates': [{k: x[k] for k in ('permit_number', 'source', 'rule', 'type_class', 'flags', 'in_v11')} for x in cand_by.get(c, [])],
                            'pin_only_touches': diag[c].get('pin_only', 0), 'touch': diag[c]['touch']}) + '\n')
with open(OUT / 'candidates-all-raw.ndjson', 'w') as f:
    for x in out: f.write(json.dumps(x) + '\n')
summ = {'gap': len(T), 'pool': dict(C.Counter(p[0] for p in pool)), 'raw_candidates': len(out),
        'raw_by_rule_class': {f'{a}|{b}': n for (a, b), n in C.Counter((x['rule'], x['type_class']) for x in out).most_common()},
        'tally_unlinked': {f'{a}|{b}': n for (a, b), n in sorted(tally.items())},
        'reject_single_gap_props': {k: len(v) for k, v in reject_props.items()}, 'sample': dict(C.Counter(sample.values()))}
json.dump(summ, open(W / 'summary.json', 'w'), indent=1); print(json.dumps(summ, indent=1))
