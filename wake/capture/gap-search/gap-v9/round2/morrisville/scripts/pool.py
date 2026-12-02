#!/usr/bin/env python3
import os
"""Round 2 Morrisville: build a pool of HELD permit rows that could touch a target property (no network).
Sources (read-only): Morrisville tom_permit_data (user live export + Mar 2025 archive), Wake County Building Permits layer
(team export rows.json), Wake County EnerGov portal rows (all harvested files), Cary permit-applications (live export +
archive) and permit-inspections (live export + archive), Wake County WellSeptic layer rows fetched in round 2.
A row enters the pool when its PIN, address key or point could touch a target. Output: work/pool.ndjson
"""
import csv, json, re, glob, sys, collections as C
from pathlib import Path
R2 = Path(__file__).resolve().parent.parent; W = Path(os.environ['WAKE_WORK_DIR']); TE = W / 'track-e'; TB = W / 'track-b'; TD = W / 'track-d'
(R2 / 'work').mkdir(exist_ok=True)
_src = (TD / 'scripts/addrkey.py').read_text().split('\ninp, col, outp')[0]; _ns = {}; exec(compile(_src, 'addrkey.py', 'exec'), _ns); addr_key = _ns['key']
T = {r['property_cid']: r for r in csv.DictReader(open(TE / 'gap-v9/morrisville-no-permit.csv'))}
tpins = {r['pin'] for r in T.values()}
tkf, tkl = set(), set()
for c in csv.DictReader(open(TD / 'work/county_keys.csv', newline='')):
    if c['property_cid'] in T and c['k_full']: tkf.add(c['k_full']); tkl.add(c['k_loose'])
BBOX = (-78.92, 35.77, -78.74, 35.90)  # generous Morrisville envelope
def inbox(x, y):
    try: x, y = float(x), float(y)
    except (TypeError, ValueError): return False
    return BBOX[0] <= x <= BBOX[2] and BBOX[1] <= y <= BBOX[3]
def pin10(p):
    p = re.sub(r'\D', '', str(p or ''))
    return p.zfill(10) if 8 <= len(p) <= 10 else (p or None)
out = open(R2 / 'work/pool.ndjson', 'w'); t = C.Counter()
def emit(src, num, pin, street, unit, zipc, x, y, ptype, ref):
    kf, kl, ku = addr_key(street) if street else (None, None, None)
    pin = pin10(pin); pt = inbox(x, y)
    if not (pin in tpins or kf in tkf or kl in tkl or pt or src.startswith('morrisville')): return
    t[src] += 1
    out.write(json.dumps({'source': src, 'number': num, 'pin_src': pin, 'street': street, 'unit': unit or ku, 'zip': (zipc or '')[:5] or None,
                          'x': x if pt else None, 'y': y if pt else None, 'ptype': ptype, 'ref': ref}) + '\n')

# 1 Morrisville live export (wins) + archive
live = set()
for r in csv.DictReader(open(TE / 'morrisville-tom-permit-data/manual/tom_permit_data.csv', encoding='utf-8-sig')):
    r = {k.lstrip('﻿'): v for k, v in r.items()}; n = r['PERMIT NUMBER'].strip(); live.add(n)
    emit('morrisville_live_export', n, r['PARCEL NUMBER'], (r['ADDRESS'] or '').split(',')[0], r['UNIT'].strip() or None, r['ZIPCODE'],
         r['LONGITUDE'] or None, r['LATITUDE'] or None, f"{r['PERMIT TYPE']} | {r['PERMIT WORKCLASS']}", 'track-e/morrisville-tom-permit-data/manual/tom_permit_data.csv')
for l in open(TE / 'morrisville-tom-permit-data-wayback/records.ndjson'):
    r = json.loads(l); n = r['permit_number'].strip()
    if n in live: continue
    parts = [p.strip() for p in r['address'].split(',')]
    emit('morrisville_archive', n, r['parcel_number'], parts[0], (parts[1] if len(parts) > 1 else '') or None, None, None, None,
         f"{r['permit_type']} | {r['work_class']}", r['source_request']['url'])
# 2 Wake County layer (team export)
for a in json.load(open(TB / 'wake-county-xlsx/rows.json')):
    emit('wake_county_layer', (a['PERMIT_NUMBER'] or '').strip(), a.get('PIN'), a.get('MAILING_ADDRESS'), None, str(a.get('MAILING_POSTAL_CODE') or ''),
         a.get('X'), a.get('Y'), f"{a.get('PERMIT_TYPE')} | {a.get('WORK_CLASS')}", 'track-b/wake-county-xlsx/rows.json')
# 3 Wake County EnerGov portal rows (no point)
E = TB / 'energov'; files = [E / 'streets-run/permits.ndjson'] + sorted(Path(p) for p in glob.glob(str(E / 'browser-run/*.ndjson')))
files += [f for f in (E / 'ec2-run/permits.ndjson', E / 'ec2-run2/streets-run/permits.ndjson', E / 'full-run/rows-with-query.ndjson') if f.exists()]
seen = set()
for fp in files:
    for l in open(fp):
        r = json.loads(l); n = (r.get('CaseNumber') or '').strip()
        if not n or n in seen: continue
        seen.add(n); a = r.get('Address') or {}
        street = ' '.join((r.get('AddressDisplay') or a.get('FullAddress') or '').split())
        emit('wake_county_portal', n, r.get('MainParcel'), street, (a.get('UnitOrSuite') or '').strip() or None, a.get('PostalCode'), None, None,
             r.get('CaseType'), str(fp.relative_to(W)))
# 4 Cary permit-applications live + archive, inspections live + archive
def cary_rows(path, enc='utf-8-sig'):
    for r in csv.DictReader(open(path, encoding=enc)):
        yield {k.strip().lstrip('﻿').lower().replace(' ', ''): v for k, v in r.items()}
seen = set()
for r in cary_rows(TE / 'cary-permit-applications/manual/permit-applications.csv'):
    n = (r.get('permitnumber') or '').strip(); seen.add(n)
    emit('cary_live_export', n, r.get('pin'), r.get('originaladdress1'), (r.get('originaladdress2') or '').strip() or None, r.get('originalzip'),
         r.get('longitude'), r.get('latitude'), r.get('permittypedesc'), 'track-e/cary-permit-applications/manual/permit-applications.csv')
for l in open(TE / 'cary-permit-applications-wayback/records.ndjson'):
    r = json.loads(l); n = r['permit_number'].strip()
    if n in seen: continue
    emit('cary_archive', n, r.get('pin'), r.get('originaladdress1'), (r.get('originaladdress2') or '').strip() or None, r.get('originalzip'),
         r.get('longitude'), r.get('latitude'), r.get('permittypedesc'), r['source_request']['url'])
ins = TE / 'cary-permit-inspections/manual/permit-inspections.csv'
seen_i = set()
if ins.exists():
    for r in cary_rows(ins):
        n = (r.get('permitnum') or r.get('permitnumber') or '').strip()
        if not n or n in seen or n in seen_i: continue
        seen_i.add(n)
        emit('cary_inspections_live', n, r.get('pin'), r.get('originaladdress1') or r.get('address'), None, r.get('originalzip'),
             r.get('longitude'), r.get('latitude'), r.get('permittype') or r.get('inspectiontype'), str(ins.relative_to(W)))
for l in open(TE / 'cary-permit-inspections-wayback/records.ndjson'):
    r = json.loads(l); n = (r.get('permit_number') or r.get('permitnum') or '').strip()
    if not n or n in seen or n in seen_i: continue
    seen_i.add(n)
    emit('cary_inspections_archive', n, r.get('pin'), r.get('originaladdress1'), None, r.get('originalzip'), r.get('longitude'), r.get('latitude'),
         r.get('permittype'), (r.get('source_request') or {}).get('url'))
# 5 Wake County WellSeptic (round 2 fetch)
for f in sorted(glob.glob(str(R2 / 'raw/wellseptic/l*-p*.json'))):
    lyr = 'septic' if '/l0-' in f else 'well'
    for ft in json.load(open(f))['features']:
        a = ft['attributes']; n = (a.get('PERMIT_NUMBER') or a.get('PERMITNUM') or '').strip()
        emit(f'wake_county_{lyr}_layer', n, a.get('PIN_NUM'), None, None, None, None, None, f'{lyr} permit', str(Path(f).relative_to(W)))
out.close(); print(json.dumps(t, indent=1))
