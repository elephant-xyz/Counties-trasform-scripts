#!/usr/bin/env python3
"""v12: Fuquay-Varina eSuite rows (legacy trade harvest to date + the earlier FV sources) not yet in v11 — copy of
v11-candidates.py (eSuite section only; other towns unchanged since v11). Dedupe against the v11 tables.
Original docstring: v10 candidates (premapped format for transform.mjs --premapped) from the 11-28/29 collections. Original rules only.
Sources:
  raleigh_portal  City of Raleigh EnerGov Self Service full search (energov-raleigh/full-run/rows-with-query.ndjson; pull to date)
                  link: MainParcel = current parcel, else address names exactly one property / one condo PIN (county-portal rule)
                  dedupe: permit number already in v9 (any source); and Raleigh layer equivalents — a 6-digit group of the portal
                  number equal to a v9 Raleigh permit number on the same PIN (the layers publish the bare sequence)
  esuite_hs       Holly Springs eSuite 2009–2021 search rows (D24)            link: eSuite address rule
  esuite_apex     Apex eSuite 1998–2006 by the property's own address (D27)  link: the searched property's PIN
  esuite_fuquay   Fuquay-Varina eSuite HISTORY + legacy trade types + recovered rows (D29)   link: eSuite address rule
  esuite_wakeforest  Wake Forest recovered rows (D29)                        link: eSuite address rule
  durham          City-County of Durham permits / COs on Wake parcels: strict point+address, same number as a strict CO,
                  D30 lot rule (whole lots and lot+address); weak, point-only, address-only and Harnett rows left out
eSuite rows carry no dates; request_identifier = number|detail_id (towns reuse numbers across types, D29).
Usage: v10-candidates.py -> v10/candidates-<src>.ndjson, v10/v10-candidates-report.json
"""
import csv, json, re, subprocess, collections as C
from pathlib import Path
from urllib.parse import urlsplit, parse_qsl
TB = Path(__file__).resolve().parent.parent; TD = TB.parent / 'track-d'; G = TB.parent / 'track-e/gap-v9'; OUT = TB / 'v12'; OUT.mkdir(exist_ok=True)
T9 = TB / 'work/full-v11/tables/property_improvement/*.parquet'
_src = (TD / 'scripts/addrkey.py').read_text().split('\ninp, col, outp')[0]; _ns = {}; exec(compile(_src, 'addrkey.py', 'exec'), _ns); addr_key = _ns['key']
parcels = set(json.loads(l)['parcel_identifier'] for l in open(TB / 'work/published/county-tables/parcel.ndjson'))
full, loose = C.defaultdict(list), C.defaultdict(list)
with open(TD / 'work/county_keys.csv', newline='') as f:
    for c in csv.DictReader(f):
        if c['k_full']: e = (c['pin'], c['property_cid'], c['zip'] or None); full[c['k_full']].append(e); loose[c['k_loose']].append(e)


def q(sql): return subprocess.run(['duckdb', '-csv', '-noheader', '-c', sql], capture_output=True, text=True, check=True).stdout.splitlines()
v10ids = set(x.strip('"') for x in q(f"select distinct request_identifier from read_parquet('{T9}')"))
v9nums = set(x.strip('"') for x in q(f"select distinct permit_number from read_parquet('{T9}')"))
v9ral = C.defaultdict(set)  # pin -> Raleigh layer permit numbers
man = {}
for l in open(TB / 'work/full-v11/manifest.ndjson'): m = json.loads(l); man[m['property_cid']] = m['pin']
for line in q(f"select property_cid, permit_number from read_parquet('{T9}') where source_http_request like '%v400IkDOw1ad7Yad%' or source_http_request like '%bdfad82b15344d37beb28d7f90b6c4be%'"):
    pc, n = line.split(',', 1); v9ral[man.get(pc)].add(n.strip('"'))


def strip_city(a):
    a = ' '.join((a or '').upper().split()); z = None
    m = re.search(r',?\s*NC\s+(\d{5})(-?\d{4})?$', a)
    if m: z = m.group(1); a = a[:m.start()]
    a = re.sub(r'\s+\d{5}(\d{4})?$', '', a).rstrip(', ')
    a = re.sub(r',?\s*(HOLLY SPRINGS|FUQUAY[ -]VARINA|WAKE FOREST|APEX|RALEIGH|CARY|GARNER|KNIGHTDALE|WENDELL|ROLESVILLE|ZEBULON|MORRISVILLE|WILLOW SPRINGS?|NEW HILL|YOUNGSVILLE|DURHAM|ANGIER)$', '', a)
    return a.rstrip(', '), z


def addr_match(street, z=None):
    kf, kl, _ = addr_key(street) if street else (None, None, None)
    if not kf or kf.split()[0].lstrip('0') == '': return None, 'no_usable_address'
    kf = ' '.join([kf.split()[0].lstrip('0')] + kf.split()[1:]); kl = ' '.join([kl.split()[0].lstrip('0')] + kl.split()[1:])
    cand = full.get(kf) or loose.get(kl)
    if not cand: return None, 'no_match'
    if z and any(e[2] == z for e in cand): cand = [e for e in cand if e[2] == z]
    pins = {p for p, _, _ in cand}; props = {pc for _, pc, _ in cand}
    if len(pins) == 1: return next(iter(pins)), ('unique' if len(props) == 1 else 'one_pin_multi_property')
    return None, 'ambiguous_multi_pin'


def getreq(url, extra=None):
    u = urlsplit(url); mv = {}
    for k, v in parse_qsl(u.query, keep_blank_values=True): mv.setdefault(k, []).append(v)
    r = {'method': 'GET', 'url': f'{u.scheme}://{u.netloc}{u.path}'}
    if mv: r['multiValueQueryString'] = mv
    return r


rep = {}
rep = {}
# ---------------- eSuite towns ----------------
ESKIP = re.compile(r'(?i)\bSIGN|TENT|CANOPY|EVENT|FOOD|RESTAURANT|MERCHANT|ANNEX|REZON|SUBD|PLAT|SITE PLAN|ZONING|CHICKEN|RESUBMITTAL|BLASTING|PYRO|'
                   r'STATE REGULATED|PRE-OCCUPANCY|CHANGE OF TENANT|TRAILER|FIRE IMPAIRMENT|EMERGENCY RESPONDER|WIRELESS|TOWER|FLOODPLAIN|FEMA|STORMWATER|CONSTRUCTION PLAN|DEVELOPMENT PERMIT|DRIVEWAY CUT|ENCROACH')
def etype(tn):
    u = (tn or '').upper()
    if re.match(r'^(BB|MF) - HISTORY', u): return ('ResidentialConstruction', None) if u.startswith('MF') else ('GeneralBuilding', None)  # FV legacy building permits
    if ESKIP.search(u): return None, None
    if 'DEMOLITION' in u: return 'Demolition', 'Remove'
    if 'SOLAR' in u or '/PV' in u: return 'Solar', None
    if 'MECHANICAL' in u or 'HVAC' in u or 'REFRIGERATION' in u: return 'MechanicalHVAC', None
    if 'ELECTRIC' in u: return 'Electrical', None
    if 'IRRIGATION' in u or 'BACKFLOW' in u: return 'LandscapeIrrigation', None
    if 'PLUMB' in u: return 'Plumbing', None
    if 'FIRE' in u or 'ALARM' in u or 'SPRINKLER' in u: return 'FireProtectionSystem', None
    if 'POOL' in u or 'HOT TUB' in u: return 'PoolSpaInstallation', None
    if 'MOBILE HOME' in u or 'MODULAR' in u: return 'MobileHomeRV', None
    if re.search(r'WATER|SEWER|UTILIT', u): return 'UtilitiesConnection', None
    if 'FENCE' in u: return 'Fencing', None
    if 'ROOF' in u: return 'Roofing', None
    if 'ADDITION' in u: return 'BuildingAddition', 'Addition'
    if re.search(r'NEW HOME|NEW SINGLE|SINGLE FAMILY|TOWNHOME|TOWNHOUSE|DUPLEX|RESIDENTIAL NEW|NEW BLDG|MULTI FAMILY|MULTI-FAMILY', u): return 'ResidentialConstruction', 'New'
    if re.search(r'COMMERCIAL|NON-RES|NR ', u): return 'CommercialConstruction', None
    if re.search(r'ALTERATION|REMODEL|RENOVAT', u): return 'GeneralBuilding', 'Alteration'
    if re.search(r'RESIDENTIAL|DECK|PORCH|GARAGE|ACCESSORY', u): return 'ResidentialConstruction', None
    return 'GeneralBuilding', None
ESTAT = {'PERMIT COMPLETED': 'Completed', 'PERMIT ISSUED': 'Permitted', 'PENDING PAYMENT': 'Planned', 'PENDING REVIEW': 'Planned', 'PERMIT CREATED': 'Planned',
         'PERMIT VOID': 'Cancelled', 'VOID': 'Cancelled', 'PERMIT EXPIRED': None, 'EXPIRED': None, 'CANCELLED': 'Cancelled'}
SITES = {'hs': ('Holly Springs', 'https://esuite.hollyspringsnc.us/eSuite.Permits/AdvancedSearchPage/AdvancedSearch.aspx'),
         'apex': ('Apex', None), 'fuquay': ('Fuquay-Varina', None), 'wakeforest': ('Wake Forest', None)}


def erows():
    for f in ('fuquay-varina/parsed/esuite-dropped-duplicates.ndjson',):
        for l in open(G / f):
            r = json.loads(l); yield 'fuquay', r['permit_number'], r.get('detail_id'), r.get('permit_type'), r.get('status'), r.get('address'), None, r['request']['url']
    for l in open(G / 'fuquay-varina/legacy-harvest/rows.ndjson'):
        r = json.loads(l); yield 'fuquay', r['number'], r.get('detail_id'), r.get('type'), r.get('status'), r.get('address'), None, r['request_url']


t = C.defaultdict(C.Counter); seen = set(); out = C.defaultdict(list)
for site, n, did, tn, st, addr, pin, url in erows():
    n = (n or '').strip(); k = (site, n, did or tn)
    if not n or k in seen: t[site]['duplicate_row'] += 1; continue
    seen.add(k)
    typ, act = etype(tn)
    if typ is None: t[site]['not_a_property_improvement'] += 1; continue
    method = 'eSuite search by the property\'s own address' if pin else None
    if not pin:
        street, z = strip_city(addr); pin, cls = addr_match(street, z)
        if not pin or pin not in parcels: t[site]['not_linked_' + cls] += 1; continue
        method = f'address only ({cls})'
    elif pin not in parcels: t[site]['pin_not_current'] += 1; continue
    if (f'{n}|{did}' if did else n) in v10ids: t[site]['already_in_v10'] += 1; continue
    out[site].append({'number': n, 'id': f'{n}|{did}' if did else n, 'pin': pin, 'method': method, 'type': typ, 'action': act,
                      'status': ESTAT.get((st or '').strip().upper()), 'site': site, 'town': SITES[site][0], 'request': getreq(url)})
    t[site]['linked'] += 1
for site, rows in out.items():
    with open(OUT / f'candidates-esuite_{site}.ndjson', 'w') as f:
        for x in rows: f.write(json.dumps(x) + '\n')
rep['esuite'] = {s: {'candidates': len(out[s]), **t[s]} for s in SITES if s == 'fuquay'}
json.dump(rep, open(OUT / 'v12-candidates-report.json', 'w'), indent=1); print(json.dumps(rep, indent=1))
