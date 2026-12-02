#!/usr/bin/env python3
import os
"""Read-only, offline (no requests). For every county-inspected gap property in the v11 build
(track-e/gap-v11/county-inspected-no-permit.csv, 2,767 rows) collect every piece of evidence in every held source:
  - PIN hits: rows whose source PIN equals the gap PIN (county EnerGov portal saved rows, county BuildingPermits layer,
    City of Raleigh portal saved rows, Raleigh trade layer, Wake WellSeptic septic / wells, AgWells, OpenSpaceWells);
  - REID hits: Wake Tax Permit Report archive workbooks (PARCEL_NUM = REID), Raleigh trade cntyacctnum;
  - address hits: rows whose normalised full address key equals the gap property's key (county portal, layer, Raleigh
    portal, Raleigh trade, Garner SmartGov, eSuite Apex / Fuquay-Varina / Wake Forest / Holly Springs, FV legacy);
  - near-address hits: same house number + first street word, different key (spelling variants);
  - round-2 retired-PIN (REID) trace candidates still in the gap (P15) with their tier.
For each hit: is the permit number attached in v11 (to which property), is it a non-improvement type.
Writes work/evidence.ndjson (one line per gap property; no addresses beyond what the input CSV already has)."""
import csv, gzip, json, re, collections as C
from pathlib import Path
W = Path(os.environ['WAKE_WORK_DIR']) / '.'; O = W / 'track-e/gap-v11/county-inspected'; WK = O / 'work'
R2 = W / 'track-e/gap-v9/round2/county-inspected'; TB = W / 'track-b'; TD = W / 'track-d'
_src = (TD / 'scripts/addrkey.py').read_text().split('\ninp, col, outp')[0]; _ns = {}; exec(compile(_src, 'addrkey.py', 'exec'), _ns); addr_key = _ns['key']
SKIP = re.compile(r'(?i)food|sampling|sample|flood certification|temporary food|tattoo|pool operation|swimming pool operat|lodging|daycare|child care|mosquito|rabies|animal|pushcart|institution permit|blasting|pyrotechnic|public pool|pool permit')
def not_pi(ct):
    ct = ct or ''
    return bool(SKIP.search(ct) or ('Wastewater' in ct and 'Repair' not in ct and 'Septic' not in ct and 'Abandon' not in ct and 'Accessory' not in ct and 'Residential' not in ct))

def norm_key(a):
    if not a: return None, None
    a = a.upper()
    a = a.split(',')[0]
    a = re.sub(r'\s+(NC\s*)?\d{5}(-\d{4})?\s*$', '', a.strip()); a = re.sub(r'\s+NC\s*$', '', a)
    # a city only at the very end (street names such as ZEBULON RD / WENDELL BLVD keep their suffix last)
    a = re.sub(r'\s+(RALEIGH|GARNER|APEX|CARY|FUQUAY[ -]VARINA|WAKE FOREST|HOLLY SPRINGS|KNIGHTDALE|WENDELL|ZEBULON|ROLESVILLE|MORRISVILLE|WILLOW SPRINGS?|NEW HILL|YOUNGSVILLE|CLAYTON|DURHAM|ANGIER)\s*$', '', a)
    kf, kl, u = addr_key(a)
    if not kf: return None, None
    t = kf.split(); t[0] = t[0].lstrip('0')
    if not t[0]: return None, None
    return ' '.join(t), u
def near_key(k):
    if not k: return None
    t = [x for x in k.split() if x not in ('N', 'S', 'E', 'W', 'OLD')]
    return (t[0], t[1]) if len(t) > 1 else None

T = {r['property_cid']: r for r in csv.DictReader(open(W / 'track-e/gap-v11/county-inspected-no-permit.csv'))}
tpins = C.defaultdict(set); treids = C.defaultdict(set)
for c, r in T.items(): tpins[r['pin']].add(c); treids[r['reid']].add(c)
ck = {}; pin_cids = C.defaultdict(set); kf_cids = C.defaultdict(set)
for c in csv.DictReader(open(TD / 'work/county_keys.csv', newline='')):
    ck[c['property_cid']] = c; pin_cids[c['pin']].add(c['property_cid'])
    if c['k_full']:
        t = c['k_full'].split(); t[0] = t[0].lstrip('0'); kf_cids[' '.join(t)].add(c['property_cid'])
tkey = {}; tnear = C.defaultdict(set); tkf = C.defaultdict(set)
for c, r in T.items():
    k = ck.get(c, {}).get('k_full')
    if k:
        t = k.split(); t[0] = t[0].lstrip('0'); k = ' '.join(t)
    else:
        k, _ = norm_key(r['address'])
    tkey[c] = k
    if k: tkf[k].add(c); nk = near_key(k); tnear[nk].add(c) if nk else None
hub = {}
with open(TB / 'src/hub-parcels/parcels.csv', newline='', encoding='utf-8-sig') as f:
    for r in csv.DictReader(f):
        if r['PIN_NUM'] in tpins:
            hub[r['PIN_NUM']] = {k: (r[k] or '').strip() for k in ('CITY_DECODE', 'PLANNING_JURISDICTION', 'YEAR_BUILT', 'DEED_DATE', 'TYPE_USE_DECODE', 'LAND_CLASS_DECODE', 'TOTSTRUCTS', 'TOTUNITS', 'OLD_PARCEL_NUMBER', 'DEED_ACRES')}
# v11 attachments
att = C.defaultdict(set)
for r in csv.DictReader(open(WK / 'v11-pairs.csv')): att[r['permit_number']].add(r['property_cid'])
for l in open(TB / 'v11/unit-links.ndjson'):
    u = json.loads(l)
    for n in u['numbers']: att[n].add(u['unit_cid'])
cov_pins = set()  # PINs with at least one property covered in v11
for n, cs in att.items():
    for c in cs:
        p = ck.get(c, {}).get('pin')
        if p: cov_pins.add(p)

ev = {c: {'pin_hits': [], 'reid_hits': [], 'addr_hits': [], 'near_hits': [], 'inventory': []} for c in T}
seen = set()
def hit(src, n, ct, pin, addr, extra=None):
    """record a row against gap properties by PIN, address and near-address"""
    k, u = norm_key(addr)
    rec = {'src': src, 'number': n, 'type': ct, 'pin': pin or None, 'attached': len(att.get(n, ())) if n else 0,
           'not_pi': not_pi(ct)}
    if extra: rec.update(extra)
    targets = set()
    if pin and pin in tpins:
        for c in tpins[pin]:
            key = (c, src, n, 'pin')
            if key not in seen:
                seen.add(key); r = dict(rec); r['attached_here'] = c in att.get(n, ()); r['unit'] = u; ev[c]['pin_hits'].append(r)
    if k and k in tkf:
        for c in tkf[k]:
            key = (c, src, n, 'addr')
            if key not in seen:
                seen.add(key); r = dict(rec); r['attached_here'] = c in att.get(n, ())
                r['addr_props'] = len(kf_cids.get(k, ())); r['addr_pins'] = len({ck[x]['pin'] for x in kf_cids.get(k, ())})
                r['src_pin_is_current'] = bool(pin and pin in pin_cids); r['src_pin_is_gap'] = bool(pin and pin == T[c]['pin']); r['unit'] = u
                ev[c]['addr_hits'].append(r)
    elif k:
        nk = near_key(k)
        if nk in tnear:
            for c in tnear[nk]:
                key = (c, src, n, 'near')
                if key not in seen and len(ev[c]['near_hits']) < 30:
                    seen.add(key); r = dict(rec); r['key'] = k; r['gap_key'] = tkey[c]
                    r['src_pin_is_current'] = bool(pin and pin in pin_cids); ev[c]['near_hits'].append(r)

# 1. county portal (saved pages, compact extract incl. city) + county layer + held runs
for l in gzip.open(R2 / 'work/held-county.ndjson.gz', 'rt'):
    x = json.loads(l)
    extra = {'zip': x.get('zip') or None, 'issued': (x.get('issued') or x.get('applied') or '')[:10] if isinstance(x.get('issued') or x.get('applied'), str) else x.get('issued')}
    hit('county_portal' if x['src'] == 'portal' else 'county_layer', x['number'], x['case_type'], x['pin'], x['addr'], extra)
cp = W / 'track-e/gap-v11/raleigh/work/county-portal.ndjson.gz'
if cp.exists():
    for l in gzip.open(cp, 'rt'):
        x = json.loads(l)
        hit('county_portal', x['n'], x.get('type'), (x.get('pin') or '').strip(), x.get('full') or x.get('disp'), {'zip': (x.get('zip') or '')[:5] or None, 'city': x.get('city'), 'issued': (x.get('issue') or x.get('apply') or '')[:10]})
# 2. Raleigh city portal
rp = W / 'track-e/gap-v11/raleigh/work/raleigh-portal.ndjson.gz'
for l in gzip.open(rp, 'rt'):
    x = json.loads(l)
    hit('raleigh_portal', x['n'], x.get('type'), (x.get('pin') or '').strip(), x.get('full') or x.get('disp'), {'zip': (x.get('zip') or '')[:5] or None, 'issued': (x.get('issue') or x.get('apply') or '')[:10]})
# 3. Raleigh trade layer (PIN + county account number)
for l in gzip.open(TB / 'src/raleigh-trade/rows.ndjson.gz', 'rt'):
    a = json.loads(l)['attributes']; n = str(a.get('permitnum') or '').strip(); reid = str(a.get('cntyacctnum') or '').strip()
    hit('raleigh_trade', n, a.get('worktype') or a.get('workclass') or a.get('proposeduse'), str(a.get('pin') or '').strip(), a.get('originaladdressfull'))
    if reid and reid.zfill(7) in treids:
        for c in treids[reid.zfill(7)]:
            ev[c]['reid_hits'].append({'src': 'raleigh_trade', 'number': n, 'attached': len(att.get(n, ())), 'pin': str(a.get('pin') or '')})
# 4. town sources (address only): Garner SmartGov, eSuite, FV legacy
for l in open(TB / 'garner/rows.ndjson'):
    x = json.loads(l); hit('garner_smartgov', x['number'], x.get('case_type'), None, (x.get('addr') or [''])[0])
for site, f in [('esuite_apex', TB / 'apex/harvest/rows.ndjson'), ('esuite_fuquay', TB / 'fuquay/harvest/rows.ndjson'),
                ('esuite_wakeforest', TB / 'wakeforest/harvest/rows.ndjson'), ('esuite_fuquay_legacy', W / 'track-e/gap-v9/fuquay-varina/legacy-harvest/rows.ndjson')]:
    if f.exists():
        for l in open(f):
            x = json.loads(l); hit(site, x['number'], x.get('type'), None, x.get('address'))
for f in (W / 'track-e/gap-v9/holly-springs/esuite/harvest').glob('*rows*.ndjson'):
    for l in open(f):
        x = json.loads(l); hit('esuite_hs', x.get('number'), x.get('type'), None, x.get('address'))
# 5. round-2 public layers (WellSeptic, AgWells, OpenSpaceWells): PIN hits with / without a permit number
for name, f, numf in [('wellseptic_septic', 'wake-wellseptic-septic', 'PERMIT_NUMBER'), ('wellseptic_wells', 'wake-wellseptic-wells', 'PERMITNUM'),
                      ('agwells', 'wake-agwells', 'PERMITNUM'), ('openspacewells', 'wake-openspacewells', 'PERMITNUM')]:
    for l in open(R2 / 'sources' / f / 'features.ndjson'):
        a = json.loads(l)['attributes']; p = (a.get('PIN_NUM') or '').strip(); n = (a.get(numf) or '').strip() if isinstance(a.get(numf), str) else a.get(numf)
        if p in tpins:
            for c in tpins[p]:
                if n: ev[c]['pin_hits'].append({'src': name, 'number': n, 'type': name, 'pin': p, 'attached': len(att.get(n, ())), 'attached_here': c in att.get(n, ()), 'not_pi': False,
                                                'date': a.get('OPERATION_DATE')})
                else: ev[c]['inventory'].append(name)
# 6. Tax Permit Report archive workbooks (PARCEL_NUM = REID)
for mon in ('November_2019', 'June_2020', 'October_2023'):
    f = R2 / 'sources/wake-tax-permit-report-wayback/parsed' / mon / 'Raw_Data.csv'
    rows = list(csv.reader(open(f, newline='', encoding='utf-8', errors='replace')))
    hdr = next(i for i, r in enumerate(rows) if r and r[0] == 'PARCEL_NUM'); H = rows[hdr]
    for r in rows[hdr + 1:]:
        d = dict(zip(H, r)); reid = (d.get('PARCEL_NUM') or '').strip().zfill(7)
        if reid in treids:
            for c in treids[reid]:
                n = (d.get('PERMIT_NUMBER') or '').strip()
                ev[c]['reid_hits'].append({'src': f'tax_permit_report_{mon}', 'number': n, 'type': d.get('CONSTRUCTION_TYPE'), 'attached': len(att.get(n, ())),
                                           'corp': d.get('CORP_LIMIT'), 'pj': d.get('PLANNING_JURISDICTION')})
# 7. round-2 P15 candidates (retired-PIN REID trace) and T0 rows still in gap
p15 = C.defaultdict(list)
for l in open(R2 / 'link-candidates.ndjson'):
    o = json.loads(l)
    if o['gap_property_cid'] in T: p15[o['gap_property_cid']].append({'number': o['permit_number'], 'source': o['source'], 'rule': o['rule'], 'tier': (o.get('tier') or '')[:2],
                                                                        'attached_v11': len(att.get(o['permit_number'], ()))})
with open(WK / 'evidence.ndjson', 'w') as f:
    for c, r in T.items():
        e = ev[c]; pin = r['pin']
        others = pin_cids.get(pin, set()) - {c}
        f.write(json.dumps({'property_cid': c, 'pin': pin, 'reid': r['reid'], 'town': r['town'], 'segment': r['segment'], 'year_built': r['year_built'],
                            'property_type': r['property_type'], 'key': tkey[c], 'hub': hub.get(pin), 'pin_props': len(others) + 1,
                            'pin_covered_v11': pin in cov_pins, 'round2': p15.get(c, []), **e}) + '\n')
print('written', len(T))
