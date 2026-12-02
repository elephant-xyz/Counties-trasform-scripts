#!/usr/bin/env python3
"""Held Holly Springs rows NOT in v11 that the approved rules would link to a gap property.
Rules: eSuite address-only (D24, address names exactly one property / one PIN); HS monthly address-only (same rule, one
address per permit in the cited file); county rows: PIN in source = gap PIN, else county-portal address rule.
Also recovers the 345 eSuite search rows the harvester dropped because the number cell was empty ("Pending Processing"
applications): number taken from the row's own type/number cell in the saved page (no new request).
Usage: python3 -I held-unlinked.py <wake-nc root>
"""
import csv, json, re, sys, gzip, html, glob, collections as C
from pathlib import Path
ROOT = Path(sys.argv[1]); TB = ROOT / 'track-b'; TE = ROOT / 'track-e'; OUT = TE / 'gap-v11/holly-springs'; W = OUT / 'work'
_src = (ROOT / 'track-d/scripts/addrkey.py').read_text().split('\ninp, col, outp')[0]; _ns = {}; exec(compile(_src, 'addrkey.py', 'exec'), _ns); addr_key = _ns['key']
def strip_city(a):
    a = ' '.join((a or '').upper().split()); z = None
    m = re.search(r',?\s*NC\s+(\d{5})(-?\d{4})?$', a)
    if m: z = m.group(1); a = a[:m.start()]
    a = re.sub(r'\s+\d{5}(\d{4})?$', '', a).rstrip(', ')
    a = re.sub(r',?\s*(HOLLY SPRINGS|FUQUAY[ -]VARINA|WAKE FOREST|APEX|RALEIGH|CARY|GARNER|KNIGHTDALE|WENDELL|ROLESVILLE|ZEBULON|MORRISVILLE|WILLOW SPRINGS?|NEW HILL|YOUNGSVILLE|DURHAM|ANGIER)$', '', a)
    return a.rstrip(', '), z
def nz(k): return ' '.join([k.split()[0].lstrip('0') or '0'] + k.split()[1:]) if k else k
full, loose = C.defaultdict(list), C.defaultdict(list)
with open(ROOT / 'track-d/work/county_keys.csv', newline='') as f:
    for c in csv.DictReader(f):
        if c['k_full']: e = (c['pin'], c['property_cid'], c['zip'] or None); full[nz(c['k_full'])].append(e); loose[nz(c['k_loose'])].append(e)
def match(a, z0=None):
    street, z = strip_city(a); z = z or z0
    kf, kl, unit = addr_key(street) if street else (None, None, None)
    if not kf or nz(kf).split()[0] == '0': return None, 'no_usable_address', set()
    kf, kl = nz(kf), nz(kl); cand = full.get(kf) or loose.get(kl)
    if not cand: return None, 'no_match', set()
    if z and any(e[2] == z for e in cand): cand = [e for e in cand if e[2] == z]
    pins = {p for p, _, _ in cand}; props = {pc for _, pc, _ in cand}
    if len(pins) == 1: return next(iter(pins)), ('unique' if len(props) == 1 else 'one_pin_multi_property'), props
    return None, 'ambiguous_multi_pin', props
gap = {g['property_cid']: g for g in csv.DictReader(open(TE / 'gap-v11/holly-springs-no-permit.csv'))}
gpin = C.defaultdict(list)
for g in gap.values(): gpin[g['pin']].append(g['property_cid'])
v11n, v11r = set(), set()
for r in csv.DictReader(open(W / 'v11-ids.csv')): v11n.add(r['permit_number']); v11r.add(r['request_identifier'])
ESKIP = re.compile(r'(?i)\bSIGN|TENT|CANOPY|EVENT|FOOD|RESTAURANT|MERCHANT|ANNEX|REZON|SUBD|PLAT|SITE PLAN|ZONING|CHICKEN|RESUBMITTAL|BLASTING|PYRO|'
                   r'STATE REGULATED|PRE-OCCUPANCY|CHANGE OF TENANT|TRAILER|FIRE IMPAIRMENT|EMERGENCY RESPONDER|WIRELESS|TOWER|FLOODPLAIN|FEMA|STORMWATER|CONSTRUCTION PLAN|DEVELOPMENT PERMIT|DRIVEWAY CUT|ENCROACH')
EXTRA_NOT_PI = re.compile(r'(?i)HOME OCCUPATION|LAYING HENS|SURETY|TEMPORARY USE|VERIFICATION LETTER')
HS_NO_TYPE = {'Sign', 'Temporary Use', 'Temporary/Stocking Certificate of Occupancy', 'UDO Permit Application (Building Permit Not Required)', 'Fire Prevention Permit',
              'Blow Off', 'Hydrant Meter Rental', 'ABC', 'Special Event', 'Change of Use/Occupancy', 'Surety', 'Small Cell Wireless Facility(s)'}
out, t = [], C.Counter()
def emit(rec, props_named, pin, cls):
    hit = [c for c in props_named if c in gap] if cls == 'unique' else ([c for c in gpin.get(pin, [])] if cls == 'one_pin_multi_property' else [])
    if not hit: return
    # one_pin_multi_property: rule links to the PIN, i.e. the complex record, not a unit -> not a gap fix (diagnostic only)
    rec.update({'match_class': cls, 'pin': pin, 'gap_property_cids': sorted(hit), 'segments': sorted({gap[c]['segment'] for c in hit})}); out.append(rec)

# 1) eSuite rows not in v11
for l in open(TE / 'gap-v9/holly-springs/esuite/harvest/rows.ndjson'):
    r = json.loads(l); rid = f"{r['number']}|{r.get('detail_id')}"
    if rid in v11r: continue
    tn = r.get('type') or ''
    if ESKIP.search(tn) or EXTRA_NOT_PI.search(tn): t['esuite_not_in_v11_type_excluded'] += 1; continue
    pin, cls, props = match(r['address'])
    t['esuite_not_in_v11_' + cls] += 1
    emit({'source': 'esuite_hs', 'permit_number': r['number'], 'request_identifier': rid, 'type': tn, 'status': r.get('status'), 'address': r['address'], 'leaf': r.get('leaf')}, props, pin, cls)
# 1b) numberless "Pending Processing" rows recovered from saved pages
seen = set()
for p in sorted(glob.glob(str(TE / 'gap-v9/holly-springs/esuite/harvest/pages/*.html.gz'))):
    s = gzip.open(p, 'rt', errors='replace').read(); tab = re.search(r'<table class="table-data">(.*?)</table>', s, re.S)
    if not tab: continue
    leaf = None
    for tr in re.findall(r'<tr class="(?:even|odd)">(.*?)</tr>', tab.group(1), re.S):
        tds = re.findall(r'<td>(.*?)</td>', tr, re.S)
        if len(tds) < 4: continue
        txt = lambda x: ' '.join(html.unescape(re.sub(r'<[^>]+>', ' ', x)).split())
        divs = [txt(d) for d in re.findall(r'<div style="visibility:visible">(.*?)</div>', tds[0], re.S)]
        if len(divs) > 1 and divs[1]: continue
        did = re.search(r'ContractorPermitDetails\.aspx\?id=(\d+)', tds[0]); cell = txt(tds[0]); m = re.search(r'(\d{4}-\d{8})', cell)
        key = (did.group(1) if did else None, txt(tds[3]))
        if key in seen: continue
        seen.add(key); num = m.group(1) if m else None
        tn = cell.split(num)[0].strip() if num else cell
        rid = f"{num}|{key[0]}"
        if rid in v11r: t['numberless_already_in_v11'] += 1; continue
        if ESKIP.search(tn) or EXTRA_NOT_PI.search(tn): t['numberless_type_excluded'] += 1; continue
        pin, cls, props = match(key[1]); t['numberless_' + cls] += 1
        emit({'source': 'esuite_hs_pending_application', 'permit_number': num, 'request_identifier': rid, 'type': tn, 'status': txt(tds[2]), 'address': key[1],
              'saved_page': str(Path(p).relative_to(TE)), 'note': 'row dropped by the harvester (empty number cell, "Pending Processing"); number read from the same cell'}, props, pin, cls)
# 2) monthly report rows not in v11 (one address per permit in the earliest file, as hs-older-build.py)
by = C.defaultdict(list)
for src, path in (('hs_monthly', TB / 'src/holly-springs/rows.ndjson'), ('hs_monthly', TB / 'holly-springs/parsed/rows.ndjson'), ('hs_monthly', TB / 'holly-springs-v9/parsed/rows.ndjson'), ('hs_solar', TB / 'src/holly-springs/solar-rows.ndjson')):
    for l in open(path):
        r = json.loads(l); n = str(r['row'].get('Permit Number') or '').strip()
        if n: by[n].append((src, r))
for n, rows in by.items():
    if n in v11n: continue
    app = str(rows[0][1]['row'].get('Permit Application Type') or '')
    if app in HS_NO_TYPE: t['monthly_not_in_v11_type_excluded'] += 1; continue
    fid = min(r['file_id'] for _, r in rows); locs = sorted({str(r['row'].get('Location') or '').strip() for _, r in rows if r['file_id'] == fid})
    if len(locs) > 1:
        t['monthly_not_in_v11_several_addresses'] += 1
        for a in locs:
            pin, cls, props = match(a)
            emit({'source': 'hs_monthly_multi_address', 'permit_number': n, 'type': app, 'address': a, 'file_id': fid, 'n_addresses': len(locs), 'not_proposed': 'several addresses on one permit (rule needs one address)'}, props, pin, cls)
        continue
    a = locs[0] if locs else ''
    if re.fullmatch(r'\d{10}', a): t['monthly_not_in_v11_pin_location'] += 1; pin, cls, props = (a, 'pin_in_source', set(gpin.get(a, []))) if a in gpin else (None, 'pin_not_gap', set())
    else: pin, cls, props = match(a)
    t['monthly_not_in_v11_' + cls] += 1
    emit({'source': rows[0][0], 'permit_number': n, 'type': app, 'address': a, 'file_id': fid}, props, pin, 'unique' if cls == 'pin_in_source' and len(props) == 1 else cls)
# 3) county rows (portal + layer) on gap PINs or gap addresses, not in v11
with gzip.open(TE / 'gap-v9/round2/county-inspected/work/held-county.ndjson.gz', 'rt') as f:
    for l in f:
        r = json.loads(l); n = str(r.get('number'))
        if n in v11n: continue
        if r.get('pin') in gpin:
            t['county_not_in_v11_pin_is_gap_pin'] += 1
            emit({'source': 'county_' + r['src'], 'permit_number': n, 'type': r.get('case_type'), 'address': r.get('addr'), 'source_pin': r['pin']}, set(gpin[r['pin']]) if len(gpin[r['pin']]) == 1 else set(), r['pin'], 'unique' if len(gpin[r['pin']]) == 1 else 'one_pin_multi_property')
            continue
        if r.get('pin'): continue
        a = (r.get('addr') or '') + (f" UNIT {r['unit']}" if r.get('unit') else '')
        pin, cls, props = match(a, r.get('zip'))
        if pin in gpin: t['county_not_in_v11_addr_' + cls] += 1; emit({'source': 'county_' + r['src'], 'permit_number': n, 'type': r.get('case_type'), 'address': a, 'zip': r.get('zip')}, props, pin, cls)
with open(W / 'held-unlinked-hits.ndjson', 'w') as f:
    for x in out: f.write(json.dumps(x) + '\n')
print(json.dumps(dict(sorted(t.items())), indent=1))
print('hits by source/class:', json.dumps(C.Counter(f"{x['source']}|{x['match_class']}" for x in out), indent=1))
print('gap props named (unique):', json.dumps(C.Counter(f"{x['source']}|{s}" for x in out if x['match_class'] == 'unique' for s in x['segments']), indent=1))
