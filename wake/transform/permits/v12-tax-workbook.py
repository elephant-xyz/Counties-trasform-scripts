#!/usr/bin/env python3
"""D37 (user, 2026-11-29): archived Wake County Tax Administration "Building Permit Data" workbooks (Internet Archive copies of
November 2019, June 2020, October 2023 — permits issued from 1/1/2017) are accepted as a secondary copy of town/county-issued
permits. Link rule: the account number (REID, PARCEL_NUM) the workbook prints is a current county account AND the workbook's
LOCATION_ADDRESS matches that account's address. Scope as accepted: properties with NO permit in v11 (the sized decision);
rows on already-covered properties are left for a later decision on de-duplication against the issuers' own copies.
Unit accounts (condo/townhouse REIDs on a shared PIN): the record goes on the PIN (as D34 practice) and a unit link copies it.
'RES/COM DESTROYED' rows are left out (a valuation event, not a work permit).
Output: v12/candidates-wake_tax_report.ndjson (premapped), v12/tax-units.ndjson (unit links), v12/tax-report.json
"""
import csv, json, re, datetime, collections as C
from urllib.parse import quote as _q
def lexurl(u):  # lexicon URL pattern: Wayback "id_/" + original host/path without scheme or port; other characters percent-encoded
    m = re.match(r'^https?://web\.archive\.org/web/(\d+)id_/(?:https?://)?(.*)$', u)
    if not m: return u
    ts, rest = m.groups(); host, _, path = rest.partition('/')
    return f"https://web.archive.org/web/{ts}id_/{host.split(':')[0]}{_q('/' + path, safe='/#._%-')}"
from pathlib import Path
TB = Path(__file__).resolve().parent.parent; TD = TB.parent / 'track-d'
SRC = TB.parent / 'track-e/gap-v9/round2/county-inspected/sources/wake-tax-permit-report-wayback'
OUT = TB / 'v12'
_src = (TD / 'scripts/addrkey.py').read_text().split('\ninp, col, outp')[0]; _ns = {}; exec(compile(_src, 'addrkey.py', 'exec'), _ns); addr_key = _ns['key']
URL = {}
for l in open(SRC / 'receipts.ndjson'):
    r = json.loads(l); m = re.search(r'raw/(November_2019|June_2020|October_2023)', r.get('file', ''))
    if m and r.get('status') == 200: URL[m.group(1)] = r['url']
ORDER = ['November_2019', 'June_2020', 'October_2023']  # later workbook wins for the same permit + account
by_reid = {}; by_pin = C.defaultdict(list); main_of_pin = {}
for c in csv.DictReader(open(TD / 'work/county_keys.csv', newline='')): by_reid.setdefault(c['reid'], c); by_pin[c['pin']].append(c)
# REID -> PIN from the county tax extract (round 2: track-e/gap-v9/round2/county-inspected/work/r2p.csv)
r2p = {r['reid']: r['pkey'] for r in csv.DictReader(open(TB.parent / 'track-e/gap-v9/round2/county-inspected/work/r2p.csv'))}
for l in open(TB / 'work/published/county-tables/parcel.ndjson'):
    x = json.loads(l); main_of_pin[x['parcel_identifier']] = x['property_cid']
for l in open(TB / 'v12/extra-parcels.ndjson'):
    x = json.loads(l); main_of_pin[x['pin']] = x['property_cid']
covered = set(json.loads(l)['property_cid'] for l in open(TB / 'work/full-v11/manifest.ndjson'))
TYPE = {'RES NEW': ('ResidentialConstruction', 'New'), 'RES ADDN': ('BuildingAddition', 'Addition'), 'RES REM': ('GeneralBuilding', 'Alteration'),
        'COM CHANGE': ('CommercialConstruction', None), 'COM/IND NEW': ('CommercialConstruction', 'New'), 'COM/IND ADDN': ('BuildingAddition', 'Addition')}
STAT = {'ACTIVE': 'Permitted', 'COMPLETE': 'Completed', 'VOID': 'Cancelled', 'HOLD': 'OnHold', 'HOLD/PENDING': 'OnHold'}
TOWN = {'ANG': 'Angier', 'APX': 'Apex', 'APE': 'Apex', 'CAR': 'Cary', 'FUQ': 'Fuquay-Varina', 'GAR': 'Garner', 'HOL': 'Holly Springs', 'KNI': 'Knightdale', 'MOR': 'Morrisville',
        'RAL': 'Raleigh', 'ROL': 'Rolesville', 'WAK': 'Wake Forest', 'WEN': 'Wendell', 'ZEB': 'Zebulon', 'DUR': 'Durham', '': 'Wake County'}
def xdate(s):
    try: return (datetime.date(1899, 12, 30) + datetime.timedelta(days=int(float(s)))).isoformat()
    except Exception: return None
def norm(k): return ' '.join([k.split()[0].lstrip('0')] + k.split()[1:]) if k else k
def same_addr(a, b):
    ka, kb = addr_key(' '.join((a or '').upper().split()))[1], addr_key(' '.join((b or '').upper().split()))[1]
    return bool(ka) and norm(ka) == norm(kb)
t = C.Counter(); rows = {}
for m in ORDER:
    data = list(csv.reader(open(SRC / f'parsed/{m}/Raw_Data.csv', encoding='utf-8-sig')))
    hi = next(i for i, r in enumerate(data) if 'PERMIT_TYPE' in r); h = data[hi]; ix = {k: h.index(k) for k in h}
    for r in data[hi + 1:]:
        if len(r) < len(h) or not r[ix['PERMIT_NUMBER']].strip(): continue
        t[f'rows_{m}'] += 1
        rows[(r[ix['PERMIT_NUMBER']].strip(), r[ix['PARCEL_NUM']].strip())] = (m, {k: r[i].strip() for k, i in ix.items()})
t['unique_permit_account_rows'] = len(rows)
out, units = [], C.defaultdict(lambda: {'numbers': set(), 'ids': set()}); per_town = C.Counter(); props = C.defaultdict(set)
for (num, reid), (m, r) in sorted(rows.items()):
    reid = reid.zfill(7); acc = by_reid.get(reid); how = 'reid_exact'
    if not acc:
        pk = r2p.get(reid)
        if not pk or pk not in by_pin: t['reid_not_a_current_account'] += 1; continue
        cands = by_pin[pk] if len(by_pin[pk]) == 1 else [c for c in by_pin[pk] if same_addr(r['LOCATION_ADDRESS'], c['ua'])]
        if len(cands) != 1: t['reid_pin_has_several_properties_address_not_unique'] += 1; continue
        acc = cands[0]; how = 'reid_to_pin'
    t['how_' + how] += 1
    if acc['property_cid'] in covered: t['property_already_has_a_permit_in_v11'] += 1; continue
    if not same_addr(r['LOCATION_ADDRESS'], acc['ua']): t['address_disagrees'] += 1; continue
    typ, act = TYPE.get(r['CONSTRUCTION_TYPE'], (None, None))
    if typ is None: t['left_out_type_' + r['CONSTRUCTION_TYPE']] += 1; continue
    pin = acc['pin']
    if pin not in main_of_pin: t['pin_not_a_parcel'] += 1; continue
    rid = f'{num}|{reid}'
    out.append({'number': num, 'id': rid, 'pin': pin, 'method': 'account number (REID) printed in the archived Wake Tax permit workbook; workbook address agrees (D37)',
                'type': typ, 'action': act, 'status': STAT.get(r['PERMIT_STATUS']), 'issued': xdate(r['PERMIT_ISSUE_DATE']), 'request': {'method': 'GET', 'url': lexurl(URL[m])},
                '_town': TOWN.get(r['CORP_LIMIT'], r['CORP_LIMIT'])})
    if main_of_pin[pin] != acc['property_cid']:
        u = units[acc['property_cid']]; u['numbers'].add(num); u['ids'].add(rid); u['pin'] = pin; u['reid'] = reid; u['town'] = TOWN.get(r['CORP_LIMIT'], r['CORP_LIMIT'])
    per_town[TOWN.get(r['CORP_LIMIT'], r['CORP_LIMIT'])] += 1; props[TOWN.get(r['CORP_LIMIT'], r['CORP_LIMIT'])].add(acc['property_cid'])
    t['linked'] += 1
with open(OUT / 'candidates-wake_tax_report.ndjson', 'w') as f:
    for x in out: f.write(json.dumps({k: v for k, v in x.items() if not k.startswith('_')}) + '\n')
with open(OUT / 'tax-units.ndjson', 'w') as f:
    for cid, u in units.items(): f.write(json.dumps({'unit_cid': cid, 'pin': u['pin'], 'reid': u['reid'], 'numbers': sorted(u['numbers']), 'ids': sorted(u['ids']), 'town': u['town']}) + '\n')
rep = {'counts': dict(t), 'permits_by_town': dict(per_town), 'properties_by_town': {k: len(v) for k, v in props.items()}, 'properties_total': sum(len(v) for v in props.values()), 'unit_properties': len(units), 'workbooks': URL}
json.dump(rep, open(OUT / 'tax-report.json', 'w'), indent=1); print(json.dumps(rep, indent=1))
