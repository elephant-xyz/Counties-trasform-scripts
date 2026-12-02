#!/usr/bin/env python3
import os
"""Round 2 Cary: collect every location variant of every Cary permit we hold (read-only over saved files).
Output work/variants.ndjson: one line per (permit, distinct variant) with the source file/snapshot that carried it.
Variant = (pin, addr1, addr2, zip5, lat, lon). No network."""
import csv, glob, gzip, io, json, re, sys, collections as C
from pathlib import Path
W = Path(os.environ['WAKE_WORK_DIR']); TE = W / 'track-e'; OUT = TE / 'gap-v9/round2/cary/work'
csv.field_size_limit(10**9)

def opentext(p):
    b = open(p, 'rb').read(2); f = gzip.open(p, 'rb') if b == b'\x1f\x8b' else open(p, 'rb')
    return io.TextIOWrapper(f, encoding='utf-8-sig', errors='replace', newline='')

V = C.defaultdict(dict)  # permit -> {variant tuple: [sources]}
def add(n, pin, a1, a2, z, lat, lon, src):
    n = (n or '').strip()
    if not n: return
    def s(x): return '' if x is None else str(x).strip()
    pin = s(pin); pin = re.sub(r'\.0+$', '', pin)
    lat, lon = s(lat), s(lon)
    v = (pin, s(a1).upper(), s(a2).upper(), s(z)[:5], lat, lon)
    V[n].setdefault(v, []).append(src)

def norm(r): return {(k or '').strip().lstrip('﻿').lower().replace(' ', '').replace('_', ''): v for k, v in r.items()}

# A. permit-applications Internet Archive snapshots (; delimited)
for p in sorted(glob.glob(str(TE / 'cary-permit-applications-wayback/raw/*'))) + sorted(glob.glob(str(TE / 'cary-solar-permit-applications-wayback/raw/*'))):
    ts = re.search(r'(\d{14})', p).group(1); tag = ('apps' if '/cary-permit-applications' in p else 'solar') + f'_wayback:{ts}:{Path(p).name}'
    f = opentext(p); head = f.readline(); delim = ';' if head.count(';') > head.count(',') else ','; f.seek(0)
    k = 0
    for r in csv.DictReader(f, delimiter=delim):
        r = norm(r); add(r.get('permitnum'), r.get('pin'), r.get('originaladdress1'), r.get('originaladdress2'), r.get('originalzip'), r.get('latitude'), r.get('longitude'), tag); k += 1
    print(tag, k, file=sys.stderr)
# B. live manual export (user)
for p in glob.glob(str(TE / 'cary-permit-applications/manual/*.csv')):
    tag = f'apps_manual:{Path(p).name}'; k = 0
    for r in csv.DictReader(opentext(p)):
        r = norm(r); add(r.get('permitnumber') or r.get('permitnum'), r.get('pin'), r.get('originaladdress1'), r.get('originaladdress2'), r.get('originalzip'), r.get('latitude'), r.get('longitude'), tag); k += 1
    print(tag, k, file=sys.stderr)
# C. permit-inspections snapshots (v9 set + round-1 set) and manual export: no PIN column
insp = sorted(glob.glob(str(TE / 'cary-permit-inspections-wayback/raw/*'))) + sorted(glob.glob(str(TE / 'gap-v9/cary/wayback-inspections/raw/*')))
for p in insp:
    ts = re.search(r'(\d{14})', p).group(1); tag = f'insp_wayback:{ts}:{Path(p).name}'
    if '20241215195340' in p: continue  # byte-identical to 20241204051904 (Wayback served the same capture)
    f = opentext(p); head = f.readline(); delim = ';' if head.count(';') > head.count(',') else ','; f.seek(0); k = 0; seen = set()
    for r in csv.DictReader(f, delimiter=delim):
        r = norm(r); n = (r.get('permitnum') or '').strip(); key = (n, r.get('originaladdress1'), r.get('latitude'), r.get('longitude'))
        if key in seen: continue
        seen.add(key); add(n, None, r.get('originaladdress1'), None, None, r.get('latitude'), r.get('longitude'), tag); k += 1
    print(tag, k, file=sys.stderr)
for p in glob.glob(str(TE / 'cary-permit-inspections/manual/*.csv')):
    tag = f'insp_manual:{Path(p).name}'; seen = set(); k = 0
    for r in csv.DictReader(opentext(p)):
        r = norm(r); n = (r.get('permitnumber') or '').strip(); key = (n, r.get('originaladdress1'))
        if key in seen: continue
        seen.add(key); add(n, None, r.get('originaladdress1'), None, None, None, None, tag); k += 1
    print(tag, k, file=sys.stderr)
# D. Cary ArcGIS hosted layers pulled earlier (track-e/cary-arcgis)
F = {'Improvement_Permits_01012019_to_04302025': ('PERMITNUMBER', None, 'LOCATION', 'LATITUDE', 'LONGITUDE', None),
     'New_Residential_Permits_All': ('PermitNumber', None, 'Address', 'Lat', 'Long', None),
     'Permits_DTC_Areas_Since_2019': ('PermitNumber', 'PIN', 'Location', 'Latitude', 'Longitude', None),
     'Pool_Permits_Issued_01222025': ('PermiTnUMBER', None, 'Location', 'Latitude', 'Longitude', None),
     'new_sfd_permits_10_26_23': ('F_Permit_Number', 'PIN', 'Original_Address_1', 'Latitude', 'Longitude', 'Original_Zip')}
for d, (fn, fp, fa, fy, fx, fz) in F.items():
    tag = f'arcgis:{d}'; k = 0
    for l in open(TE / 'cary-arcgis' / d / 'records.ndjson'):
        a = json.loads(l)['attributes']
        a2 = a.get('Original_Address_2') if d.startswith('new_sfd') else None
        add(a.get(fn), a.get(fp) if fp else None, a.get(fa), a2, a.get(fz) if fz else None, a.get(fy), a.get(fx), tag); k += 1
    print(tag, k, file=sys.stderr)
# E. round-2 pulls of Cary hosted layers (raw/arcgis): 2019toCURRENT ("Open Data Portal 2019-2023") and downtown 2019-2024
R2 = TE / 'gap-v9/round2/cary/raw/arcgis/raw'
for pat, fn, fa, fy, fx in (('2019toCURRENT-*', 'Permit_Number', 'Address', 'Lat', 'Long'), ('downtown-*', 'PermitNumber', 'Location', 'Latitude', 'Longitude')):
    k = 0
    for fp in sorted(glob.glob(str(R2 / pat))):
        d = json.load(open(fp)); tag = f'arcgis_r2:{Path(fp).name}'
        for ft in d.get('features', []):
            a = ft['attributes']; add(a.get(fn), None, a.get(fa), None, None, a.get(fy), a.get(fx), tag); k += 1
    print('arcgis_r2', pat, k, file=sys.stderr)
with open(OUT / 'variants.ndjson', 'w') as f:
    for n, vs in V.items():
        for v, srcs in vs.items():
            f.write(json.dumps({'permit': n, 'pin': v[0], 'addr1': v[1], 'addr2': v[2], 'zip': v[3], 'lat': v[4], 'lon': v[5], 'sources': sorted(set(srcs))}) + '\n')
print('permits', len(V), 'variants', sum(len(x) for x in V.values()), file=sys.stderr)
