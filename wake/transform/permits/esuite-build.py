#!/usr/bin/env python3
"""Town eSuite harvests (Apex, Fuquay-Varina, Wake Forest; <site>/harvest/rows.ndjson) -> candidates for the next build.
Search rows only: number, type, status, address (no dates or fees in the search results).
- One permit per number; dedupe against every permit number in the latest built tables (Apex certificates of
  occupancy share the building-permit numbers, so those stay as published).
- Type by keyword on the town's permit-type name; signs, tents, events, plats, food and other non-building records skipped.
- Link by ADDRESS ONLY under the strict rule (one property, or one condo PIN); no PIN or point in the search results.
- source_http_request: GET <site search URL>?permitNumber=<the slice token>&permitType=-1&serviceAddress= (the search that
  listed it; the leaf token is stored with each row).
Usage: esuite-build.py [--tables work/full-v5/tables] -> esuite/candidates.ndjson, esuite/esuite-report.json
"""
import csv, json, re, subprocess, sys, collections as C
from pathlib import Path
TB = Path(__file__).resolve().parent.parent; TD = TB.parent / 'track-d'; OUT = TB / 'esuite'; OUT.mkdir(exist_ok=True)
TABLES = sys.argv[sys.argv.index('--tables') + 1] if '--tables' in sys.argv else str(TB / 'work/full-v5/tables')
SITES = {'apex': ('Apex', 'https://secure.apexnc.org/eSuite.Permits/AdvancedSearchPage/AdvancedSearch.aspx'),
         'fuquay': ('Fuquay-Varina', 'https://esuite.fuquay-varina.org/esuite.permits/AdvancedSearchPage/AdvancedSearch.aspx'),
         'wakeforest': ('Wake Forest', 'https://eutil.wakeforestnc.gov/eSuite.Permits/AdvancedSearchPage/AdvancedSearch.aspx')}
_src = (TD / 'scripts/addrkey.py').read_text().split('\ninp, col, outp')[0]; _ns = {}; exec(compile(_src, 'addrkey.py', 'exec'), _ns); addr_key = _ns['key']
SKIP = re.compile(r'(?i)\bSIGN|TENT|CANOPY|EVENT|FOOD|RESTAURANT|MERCHANT|ANNEX|BOA |REZON|SUBD|PLAT|SITE PLAN|ZONING|CHICKEN|RESUBMITTAL|HISTORY|'
                  r'BLASTING|PYRO|FHS|STATE REGULATED|PRE-OCCUPANCY|CHANGE OF TENANT|CONSTRUCTION SITE TRAILER|CONSTRUCTION TRAILER|FIRE IMPAIRMENT|'
                  r'EMERGENCY RESPONDER|SMALL WIRELESS|COLLOCATE TOWER|SPECIAL EVENT|FLOODPLAIN|FEMA|STORMWATER|CONSTRUCTION PLAN|DEVELOPMENT PERMIT')


def type_of(t):
    u = t.upper()
    if SKIP.search(u): return None
    res = bool(re.match(r'^(R[ -]|RESIDENTIAL|ERESIDENTIAL|E CRF RESIDENTIAL|CRF RESIDENTIAL|NEW SINGLE|DWELLING|GARAGES|CARPORT|BUILDING TRADE DECKS|ADDITIONS AND REMODELS|MOBILE HOME|RESIDENTIAL SWIMMING)', u))
    fam = 'ResidentialConstruction' if res else 'CommercialConstruction' if re.match(r'^(NR-|COMM|ECOMMERCIAL|E CRF COMMERCIAL|HOTELS)', u) else 'GeneralBuilding'
    if 'DEMOLITION' in u: return ('Demolition', 'Remove')
    if 'SOLAR' in u or '/PV' in u: return ('Solar', None)
    if 'EV PARKING' in u: return ('Electrical', None)
    if 'MECHANICAL' in u or 'REFRIGERATION' in u or 'HOOD' in u: return ('MechanicalHVAC', None)
    if 'ELECTRIC' in u or 'SITE LIGHTING' in u: return ('Electrical', None)
    if 'IRRIGATION' in u or 'BACKFLOW' in u: return ('LandscapeIrrigation', None)
    if 'PLUMB' in u: return ('Plumbing', None)
    if 'FIRE' in u or 'ALARM' in u or 'SPRINKLER' in u or 'SUPPRESSION' in u: return ('FireProtectionSystem', None)
    if 'POOL' in u or 'HOT TUB' in u: return ('PoolSpaInstallation', None)
    if 'MOBILE HOME' in u or 'MOBILE UNIT' in u or 'MODULAR' in u: return ('MobileHomeRV', None)
    if re.search(r'WATER|SEWER|UTILIT', u): return ('UtilitiesConnection', None)
    if re.search(r'LAND DISTURB|GRADING|EROSION|RETAINING WALL', u): return ('SiteDevelopment', None)
    if 'TANK' in u: return ('GeneralBuilding', None)
    if re.search(r'SINGLE FAMILY|NEW BLDG|NEW BUILDING|NEW COMMERCIAL|TOWNHOME|DUPLEX|MULTI.?FAMILY|DWELLING|APARTMENTS|HOTELS|NEW SINGLE', u): return (fam, 'New')
    if 'ADDITION' in u and ('RENOVAT' in u or 'REMODEL' in u or 'ALT' in u): return (fam, None)
    if 'ADDITION' in u: return ('BuildingAddition', 'Addition')
    if re.search(r'ALTERATION|RENOVAT|REMODEL|REHAB|FIT-UP|CONVERSION|FIRE RESTORATION', u): return (fam, 'Alteration')
    if re.search(r'ACCESSORY|DECKS|PORCHES|GARAGES|CARPORT|BUILDING|BUILDIING|STRUCTURE|CRF|COMMERCIAL|CHURCH|OFFICE|STORES|SCHOOL|HOSPITAL|INDUSTRIAL|AMUSE|OTHER|R-BUILDING', u): return (fam, None)
    return ('GeneralBuilding', None)


STATUS = {'Permit Completed': 'Completed', 'Permit Issued': 'Permitted', 'Pending Payment': 'Planned', 'Pending Review': 'Planned', 'Permit Created': 'Planned',
          'Pending Processing': 'Planned', 'Permit Void': 'Cancelled', 'Permit Cancelled': 'Cancelled', 'Permit Withdrawn': 'Cancelled'}
# Dedupe is per issuing town: the three eSuite towns share the YYYY-NNNNNNNN numbering, so a number is only "the same permit"
# within one town (its own eSuite records, and for Apex also the published Apex certificates of occupancy).
def _nums(where): return set(subprocess.run(['duckdb', '-noheader', '-list', '-c', f"select distinct permit_number from read_parquet('{TABLES}/property_improvement/*.parquet') where {where}"], capture_output=True, text=True, check=True).stdout.split('\n')) - {''}
EXISTING = {'apex': _nums("source_http_request like '%apexnc%' or source_http_request like '%CO_Layer%'"),
            'fuquay': _nums("source_http_request like '%fuquay-varina%'"), 'wakeforest': _nums("source_http_request like '%wakeforestnc%'")}
parcels = set(json.loads(l)['parcel_identifier'] for l in open(TB / 'work/published/county-tables/parcel.ndjson'))
full, loose = C.defaultdict(list), C.defaultdict(list)
with open(TD / 'work/county_keys.csv', newline='') as f:
    for c in csv.DictReader(f):
        if c['k_full']: e = (c['pin'], c['property_cid'], c['zip'] or None); full[c['k_full']].append(e); loose[c['k_loose']].append(e)
TOWNS = ['FUQUAY VARINA', 'FUQUAY-VARINA', 'HOLLY SPRINGS', 'NEW HILL', 'WAKE FOREST', 'APEX', 'CARY', 'RALEIGH', 'WILLOW SPRING', 'WILLOW SPRINGS', 'ANGIER', 'YOUNGSVILLE', 'ROLESVILLE', 'KNIGHTDALE', 'WENDELL', 'ZEBULON', 'DURHAM', 'GARNER', 'HOLLY SPRING']


def split(a):
    a = ' '.join((a or '').upper().split()); z = None
    m = re.search(r',?\s*NC\s+(\d{5})(?:-\d{4})?$', a)
    if m: z = m.group(1); a = a[:m.start()].rstrip(', ')
    for t in sorted(TOWNS, key=len, reverse=True):
        if a.endswith(' ' + t): a = a[: -len(t)].rstrip(', '); break
    return a or None, z


def match(street, z):
    kf, kl, _ = addr_key(street) if street else (None, None, None)
    if not kf or kf.split()[0] == '0': return None, 'no_usable_address'
    cand = full.get(kf) or loose.get(kl)
    if not cand: return None, 'no_match'
    if z and any(e[2] == z for e in cand): cand = [e for e in cand if e[2] == z]
    pins = {p for p, _, _ in cand}; props = {pc for _, pc, _ in cand}
    if len(pins) == 1: return next(iter(pins)), ('unique' if len(props) == 1 else 'one_pin_multi_property')
    return None, 'ambiguous_multi_pin'


rep, out = {}, []
for site, (town, url) in SITES.items():
    t, skipped, seen = C.Counter(), C.Counter(), set()
    for l in open(TB / site / 'harvest/rows.ndjson'):
        r = json.loads(l); n = (r['number'] or '').strip()
        if not n or n in seen: continue
        seen.add(n); t['permits'] += 1
        if n in EXISTING[site]: t['already_in_latest_build'] += 1; continue
        tm = type_of(r['type'] or '')
        if tm is None: skipped[r['type']] += 1; t['not_a_property_improvement'] += 1; continue
        pin, cls = match(*split(r['address']))
        if not pin or pin not in parcels: t[f'not_linked (address {cls})'] += 1; continue
        t['linked'] += 1
        out.append({'site': site, 'town': town, 'number': n, 'pin': pin, 'method': f'address only ({cls})', 'type': tm[0], 'action': tm[1], 'status': STATUS.get(r['status']),
                    'source_type': r['type'], 'source_status': r['status'],
                    'request': {'method': 'GET', 'url': url, 'multiValueQueryString': {'permitNumber': [r['leaf']], 'permitType': ['-1'], 'serviceAddress': ['']}}})
    cand = t['permits'] - t['already_in_latest_build'] - t['not_a_property_improvement']
    rep[town] = {**t, 'address_match_rate_pct': round(100 * t['linked'] / cand, 1) if cand else None, 'skipped_types': dict(skipped.most_common(12))}
with open(OUT / 'candidates.ndjson', 'w') as f:
    for x in out: f.write(json.dumps(x) + '\n')
rep['_types'] = dict(C.Counter(x['type'] for x in out).most_common())
json.dump(rep, open(OUT / 'esuite-report.json', 'w'), indent=1); print(json.dumps(rep, indent=1))
