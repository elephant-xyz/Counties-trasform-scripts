#!/usr/bin/env python3
"""Wake County EnerGov Self Service permits (street searches; energov/streets-run/permits.ndjson plus any browser-session
files in energov/browser-run/*.ndjson) -> candidates for the next build. Read-only on the inputs.
- One permit per CaseNumber (first seen). Dedupe: skip numbers already in the latest built permits tables (any source).
- Link: MainParcel (10-digit PIN) when it is a current published county parcel; otherwise address only under the
  strict rule (one property, or one condo PIN). The portal gives no point.
- Type/status mapping below; health, food, sampling and certification records are not property improvements (skipped).
- source_http_request: POST https://wakecountync-energovpub.tylerhost.net/apps/selfservice/api/energov/search/search,
  json = the search that returned it (Keyword = street, SearchModule 1, FilterModule 2, ExactMatch, PageSize 1000).
Usage: energov-build.py [--tables work/full-v5/tables]   -> energov/candidates.ndjson, energov/energov-report.json
"""
import csv, glob, json, re, subprocess, sys, collections as C
from pathlib import Path
TB = Path(__file__).resolve().parent.parent; E = TB / 'energov'; TD = TB.parent / 'track-d'
TABLES = sys.argv[sys.argv.index('--tables') + 1] if '--tables' in sys.argv else str(TB / 'work/full-v5/tables')
_src = (TD / 'scripts/addrkey.py').read_text().split('\ninp, col, outp')[0]; _ns = {}; exec(compile(_src, 'addrkey.py', 'exec'), _ns); addr_key = _ns['key']
URL = 'https://wakecountync-energovpub.tylerhost.net/apps/selfservice/api/energov/search/search'
TYPE = {
    'Residential - New One- and Two-Family Dwelling': ('ResidentialConstruction', 'New'), 'Residential Permit - New': ('ResidentialConstruction', 'New'),
    'Residential Alteration': ('ResidentialConstruction', 'Alteration'), 'Residential Permit - Existing': ('ResidentialConstruction', None),
    'Residential Addition': ('BuildingAddition', 'Addition'), 'Residential Accessory Building or Structure': ('ResidentialConstruction', None),
    'Residential Non-Building Structures': ('ResidentialConstruction', None), 'Residential Deck': ('ResidentialConstruction', None),
    'Residential Pool': ('PoolSpaInstallation', None), 'Residential HVAC or Water Heater Replacement': ('GeneralBuilding', 'Replacement'),
    'Residential or Farm Trade Permit. Electrical, Mechanical or Plumbing': ('GeneralBuilding', None),
    'Residential Trade Permit. Plumbing, Mechanical, or Electrical': ('GeneralBuilding', None),
    'Commercial Trade Permit. Electrical, Mechanical or Plumbing': ('CommercialConstruction', None),
    'Commercial New Building or Addition': ('CommercialConstruction', None), 'Commercial Structures other than Buildings': ('CommercialConstruction', None),
    'Manufactured Home - New or Replacement (Not Modular)': ('MobileHomeRV', None),
    'Permit for New Well': ('WellPermit', 'New'), 'Well Repair Permit': ('WellPermit', 'Repair'), 'Permit for Abandonment of a Well': ('WellPermit', 'Remove'),
    'Land Disturbance - Individual Lot or Group of Lots': ('SiteDevelopment', None),
    'Land Disturbance - Subdivision (Roads or Lots)': ('SiteDevelopment', None), 'Land Disturbance - Non-residential': ('SiteDevelopment', None),
    'Residential Permit - Addition': ('BuildingAddition', 'Addition'), 'Residential Permit - Expansion': ('BuildingAddition', 'Addition'),
    'Commercial Trade Permit. Plumbing, Mechanical, Electrical, or Refrigeration': ('CommercialConstruction', None),
    'Fire Services Trade - Fire Alarm': ('FireProtectionSystem', None), 'Public Pool Permit': ('PoolSpaInstallation', None),
}
SKIP = re.compile(r'(?i)food|sampling|sample|flood certification|temporary food|tattoo|pool operation|swimming pool operat|lodging|daycare|child care|mosquito|rabies|animal')
STATUS = {'Complete': 'Completed', 'Issued': 'Permitted', 'Approved': 'Planned', 'In Review': 'Planned', 'Submitted': 'Planned', 'Submitted - Online': 'Planned',
          'Application Incomplete': 'Planned', 'On Hold': 'OnHold', 'On Hold - Customer Action Required': 'OnHold', 'Stop Work Order': 'OnHold',
          'Withdrawn': 'Cancelled', 'Void': 'Cancelled', 'Denied': 'Cancelled', 'Revoked': 'Cancelled', 'Disapproved': 'Cancelled', 'Abandoned': 'Cancelled'}
d = lambda s: (s or '')[:10] if s and s[:4] > '1900' else None

existing = set(subprocess.run(['duckdb', '-noheader', '-list', '-c', f"select distinct permit_number from read_parquet('{TABLES}/property_improvement/*.parquet')"], capture_output=True, text=True, check=True).stdout.split('\n')) - {''}
parcels = set(json.loads(l)['parcel_identifier'] for l in open(TB / 'work/published/county-tables/parcel.ndjson'))
full, loose = C.defaultdict(list), C.defaultdict(list)
with open(TD / 'work/county_keys.csv', newline='') as f:
    for c in csv.DictReader(f):
        if c['k_full']: e = (c['pin'], c['property_cid'], c['zip'] or None); full[c['k_full']].append(e); loose[c['k_loose']].append(e)


def addr_match(street):
    kf, kl, _ = addr_key(street) if street else (None, None, None)
    if not kf or kf.split()[0].lstrip('0') == '': return None, 'no_usable_address'
    kf = ' '.join([kf.split()[0].lstrip('0')] + kf.split()[1:]); kl = ' '.join([kl.split()[0].lstrip('0')] + kl.split()[1:])
    cand = full.get(kf) or loose.get(kl)
    if not cand: return None, 'no_match'
    pins = {p for p, _, _ in cand}; props = {pc for _, pc, _ in cand}
    if len(pins) == 1: return next(iter(pins)), ('unique' if len(props) == 1 else 'one_pin_multi_property')
    return None, 'ambiguous_multi_pin'


files = [E / 'streets-run/permits.ndjson'] + sorted(Path(p) for p in glob.glob(str(E / 'browser-run/*.ndjson'))) + ([E / 'ec2-run/permits.ndjson'] if (E / 'ec2-run/permits.ndjson').exists() else [])  # EC2 overnight run (2026-11-27/28)
files += [f for f in (E / 'ec2-run2/streets-run/permits.ndjson', E / 'full-run/rows-with-query.ndjson') if f.exists()]  # v9: EC2 run 2 (28 Nov) + full search by permit-number prefix (energov-full.py)
seen, t, skipped_types, unmapped = {}, C.Counter(), C.Counter(), C.Counter(); out = []
for fp in files:
    for l in open(fp):
        r = json.loads(l); n = (r.get('CaseNumber') or '').strip()
        if not n or n in seen: t['duplicate_or_no_number'] += 1; continue
        seen[n] = 1
        ct = (r.get('CaseType') or '').strip()
        if n in existing: t['already_in_latest_build'] += 1; continue
        if SKIP.search(ct) or ('Wastewater' in ct and 'Repair' not in ct and 'Septic' not in ct and 'Abandon' not in ct and 'Accessory' not in ct and 'Residential' not in ct):
            skipped_types[ct] += 1; t['not_a_property_improvement'] += 1; continue
        typ, act = TYPE.get(ct, (None, None))
        if ct not in TYPE: unmapped[ct] += 1
        pin = (r.get('MainParcel') or '').strip(); method = 'pin_in_source'
        if not (re.fullmatch(r'\d{10}', pin) and pin in parcels):
            street = ' '.join(((r.get('AddressDisplay') or (r.get('Address') or {}).get('FullAddress') or '')).split())
            p2, cls = addr_match(street)
            if not p2 or p2 not in parcels: t[f'not_linked ({"retired PIN" if pin else "no PIN"}: address {cls})'] += 1; continue
            pin, method = p2, f'{"retired PIN" if pin else "no PIN"}; address only ({cls})'
        t['linked_by_pin' if method == 'pin_in_source' else 'linked_by_address'] += 1
        q = r.get('_query') or {'Keyword': r.get('street'), 'ExactMatch': True, 'SearchModule': 1, 'FilterModule': 2, 'PageSize': 1000}
        out.append({'number': n, 'pin': pin, 'method': method, 'type': typ, 'action': act, 'status': STATUS.get((r.get('CaseStatus') or '').strip()),
                    'applied': d(r.get('ApplyDate')), 'issued': d(r.get('IssueDate')), 'finaled': d(r.get('FinalDate')), 'case_type': ct,
                    'request': {'method': 'POST', 'url': URL, 'headers': {'content-type': 'application/json'}, 'json': q}})
with open(E / 'candidates.ndjson', 'w') as f:
    for x in out: f.write(json.dumps(x) + '\n')
rep = {'input_files': [str(p) for p in files], 'unique_permits': len(seen), 'candidates': len(out), 'tally': dict(t),
       'skipped_types': dict(skipped_types.most_common(25)), 'unmapped_types_written_without_type': dict(unmapped.most_common(25)),
       'candidates_by_type': dict(C.Counter(x['type'] for x in out).most_common())}
json.dump(rep, open(E / 'energov-report.json', 'w'), indent=1); print(json.dumps(rep, indent=1))
