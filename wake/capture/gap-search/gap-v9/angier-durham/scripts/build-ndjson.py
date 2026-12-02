import os
"""Parse harvested Durham + Harnett permit rows into one-permit-per-line NDJSON with Wake target matches.
Match evidence per permit: point_in_target (issuer point inside a Wake target polygon) and address_match
(issuer address, or the address of the issuer parcel id via Durham address points, equals the Wake target address).
strict = both agree (D9). Durham BP rows with null geometry can only be address-matched (flagged).
Run: python3 -I build-ndjson.py  (reads ../raw, ../../angier-durham-no-permit.csv, wake.duckdb poly via duckdb CLI export)"""
import json, csv, re, subprocess, time, collections, pathlib
D = pathlib.Path(os.environ['WAKE_WORK_DIR'] + '/track-e/gap-v9/angier-durham')
E = D.parent.parent
def norm(a):
    a = (a or '').upper().split(',')[0]
    a = re.sub(r'\s+(ANGIER|WILLOW SPRING|DURHAM|MORRISVILLE|RALEIGH),?\s+NC.*$', '', a)
    return re.sub(r'\s+', ' ', a).strip()
def ms(v):
    if isinstance(v, (int, float)) and v > 10**11: return time.strftime('%Y-%m-%d', time.gmtime(v / 1000))
    return v
tg = {r['property_cid']: r for r in csv.DictReader(open(E / 'gap-v9/angier-durham-no-permit.csv'))}
byaddr = collections.defaultdict(list)
for r in tg.values(): byaddr[(r['town'], norm(r['address']))].append(r)
# points -> target polygon (duckdb spatial)
pts = []
def addpt(key, x, y):
    if x is not None and y is not None: pts.append((key, x, y))
recs = []
def load(path):
    for l in open(path):
        yield json.loads(l)
# Durham address points: PARCEL_ID -> address
pid_addr = {}
for r in load(D / 'raw/durham-Active_Addresses-0/records.ndjson'):
    a = r['attributes']; pid_addr.setdefault(str(a['PARCEL_ID']), norm(a['SITE_ADDRE']))
for r in load(D / 'raw/durham-Parcels-0/records.ndjson'):
    a = r['attributes']; pid_addr.setdefault(str(a['PARCEL_ID']), norm(a['SITE_ADDRE']))
src = []
# Durham BP + CO countywide (includes null-geometry rows)
for L, kind in (('12', 'durham_building_permit'), ('11', 'durham_certificate_of_occupancy')):
    for r in load(D / f'raw/durham-countywide-{L}/records.ndjson'):
        a = r['attributes']; g = r.get('geometry') or {}
        pid = str(a.get('PID') if L == '12' else a.get('PARCEL_ID'))
        addr = pid_addr.get(pid)
        if kind == 'durham_building_permit':
            rec = dict(source=kind, issuer='City-County of Durham Inspections', number=a.get('PermitNum'), type=a.get('BLDB_ACTIVITY_1') or a.get('BLDB_ACTIVITY'),
                       subtype=a.get('BLD_Type'), description=a.get('DESCRIPTION'), status=a.get('PmtStatus'), issue_date=ms(a.get('ISSUE_DATE')),
                       co_date=ms(a.get('CO_SIGNOFF_DATE')), cost=a.get('BLD_Cost'), issuer_parcel_id=pid, issuer_pin15=a.get('PIN15'))
        else:
            rec = dict(source=kind, issuer='City-County of Durham Inspections', number=a.get('PermitNum'), type='Certificate of Occupancy', status='CO issued',
                       co_date=ms(a.get('CO_Date')), issuer_parcel_id=pid)
        rec.update(address=addr, address_basis='durham_address_point_by_parcel_id' if addr else None, lon=g.get('x'), lat=g.get('y'),
                   request=r['request'], raw_file=f"raw/durham-countywide-{L}/raw/{r['raw_page']}", object_id=a.get('OBJECTID'))
        src.append((rec, 'DURHAM'))
# Durham active trade/building permit layers (Wake-edge envelope)
for L in ('13', '14', '15', '16', '10'):
    for r in load(D / f'raw/durham-Inspections-{L}/records.ndjson'):
        a = r['attributes']; g = r.get('geometry') or {}
        if L == '10':
            continue  # demolition row duplicates layer-12 schema; the one row is not on a target
        rec = dict(source='durham_active_permits_layer_' + L, issuer='City-County of Durham Inspections', number=a.get('Permit_ID'), type=a.get('P_Type'),
                   subtype=a.get('P_Activity'), description=a.get('P_Descript'), status=a.get('P_Status'), issuer_parcel_id=str(a.get('PID')),
                   issuer_pin15=a.get('PIN15'), address=norm(a.get('SiteAdd')), address_basis='issuer_site_address', lon=g.get('x'), lat=g.get('y'),
                   request=r['request'], raw_file=f"raw/durham-Inspections-{L}/raw/{r['raw_page']}", object_id=a.get('OBJECTID'))
        src.append((rec, 'DURHAM'))
# Harnett TRAKiT permits layer (Angier box + County='Wake')
seen = set()
for sub in ('harnett-permits-angier-box', 'harnett-permits-wake-county'):
    for r in load(D / f'raw/{sub}/records.ndjson'):
        a = r['attributes']; g = r.get('geometry') or {}
        if a['PERMIT_NO'] in seen: continue
        seen.add(a['PERMIT_NO'])
        rec = dict(source='harnett_trakit_permits_layer', issuer='Harnett County Central Permitting', number=a.get('PERMIT_NO'), type=a.get('PermitType'),
                   subtype=a.get('PermitSubType'), description=a.get('DESCRIPTION'), status=a.get('STATUS'), applied_date=ms(a.get('Applied_Date')),
                   issue_date=ms(a.get('Issued_Date')), finaled_date=ms(a.get('Finaled_Date')), issuer_parcel_id=a.get('PID') or a.get('PIN'),
                   county=a.get('County'), address=norm(a.get('FullAddress')), address_basis='issuer_site_address', lon=g.get('x'), lat=g.get('y'),
                   request=r['request'], raw_file=f"raw/{sub}/raw/{r['raw_page']}", object_id=a.get('OBJECTID'))
        src.append((rec, 'ANGIER'))
# point in polygon via duckdb
tmp = D / 'work/pts.csv'
with open(tmp, 'w', newline='') as f:
    w = csv.writer(f); w.writerow(['i', 'x', 'y'])
    for i, (rec, _) in enumerate(src):
        if rec['lon'] is not None and rec['lat'] is not None: w.writerow([i, rec['lon'], rec['lat']])
sql = f"""INSTALL spatial; LOAD spatial; ATTACH os.environ['WAKE_WORK_DIR'] + '/track-d/work/wake.duckdb' AS w (READ_ONLY);
CREATE TEMP TABLE tgt AS SELECT property_cid FROM read_csv_auto('{E}/gap-v9/angier-durham-no-permit.csv', all_varchar=true);
CREATE TEMP TABLE tp AS SELECT p.property_cid, p.g FROM w.poly p JOIN tgt USING(property_cid);
COPY (SELECT p.i, tp.property_cid FROM read_csv_auto('{tmp}') p JOIN tp ON ST_Contains(tp.g, ST_Point(p.x, p.y))) TO '{D}/work/pip.csv' (HEADER);"""
subprocess.run(['duckdb', '-c', sql], check=True)
pip = collections.defaultdict(set)
for r in csv.DictReader(open(D / 'work/pip.csv')): pip[int(r['i'])].add(r['property_cid'])
out = open(D / 'permits.ndjson', 'w'); n = collections.Counter()
# pass 1: strict CO links by permit number, so the BP row with the same number (same issuing series) inherits the parcel
co_strict = {}
for i, (rec, town) in enumerate(src):
    if rec['source'] == 'durham_certificate_of_occupancy':
        pc = pip.get(i, set()); ac = {r['property_cid'] for r in byaddr.get((town, rec['address']), [])} if rec.get('address') else set()
        st = pc & ac
        if len(st) == 1: co_strict[rec['number']] = next(iter(st))
# lot rule (Corners at Brier Creek only): Wake PROPDESC 'LO<n> The Corners @ Brier Creek North|Townhomes - South' <-> Durham
# permit DESCRIPTION 'Lot <n>; The Corners at Brier Creek'. Lot numbers are project-wide unique (North 1-55, South 56-179);
# validated 47/47 against strict CO / parcel-id links before use.
lotre = re.compile(r'^LO?T?\s*(\d+)\s+THE CORNERS @ BRIER CREEK (NORTH|TOWNHOMES - SOUTH)')
pin2cid = {r['pin']: k for k, r in tg.items()}
lot2cid = {}
for r in csv.DictReader(open(os.environ['WAKE_WORK_DIR'] + '/track-b/src/hub-parcels/parcels.csv', encoding='utf-8-sig')):
    m = lotre.match(r['PROPDESC'].upper())
    if m and r['PIN_NUM'] in pin2cid: lot2cid[int(m.group(1))] = pin2cid[r['PIN_NUM']]
def corners_lot(rec):
    d = (rec.get('description') or '').upper()
    if rec['source'] != 'durham_building_permit' or not ('CORNERS AT BRIER' in d or 'CORNERS @ BRIER' in d): return None
    m = re.search(r'LOT\s*#?\s*(\d+)', d); return lot2cid.get(int(m.group(1))) if m else None
for i, (rec, town) in enumerate(src):
    pcids = pip.get(i, set())
    acands = byaddr.get((town, rec['address'])) if rec.get('address') else None
    acids = {r['property_cid'] for r in acands} if acands else set()
    strict = pcids & acids
    if strict: cid, basis = sorted(strict)[0], 'strict_point_and_address'
    elif rec['source'] == 'durham_building_permit' and rec['number'] in co_strict and (not acids or co_strict[rec['number']] in acids):
        cid, basis = co_strict[rec['number']], 'same_number_as_strict_co' + ('_and_address' if acids else '')
    elif corners_lot(rec) and (not acids or corners_lot(rec) in acids):
        cid, basis = corners_lot(rec), 'subdivision_lot_number' + ('_and_address' if acids else '')
    elif acids and rec['lon'] is None and len(acids) == 1: cid, basis = next(iter(acids)), 'address_only_null_geometry'
    elif pcids and not acids: cid, basis = (sorted(pcids)[0] if len(pcids) == 1 else None), 'point_only'
    elif acids: cid, basis = (next(iter(acids)) if len(acids) == 1 else None), 'address_only_point_disagrees'
    else: cid, basis = None, None
    if cid is None and basis is None: continue  # not on a target: not written (we only harvest for the target list)
    t = tg.get(cid) if cid else None
    rec.update(matched_wake_pin=t['pin'] if t else None, matched_property_cid=cid, matched_town=t['town'] if t else town,
               matched_target_address=t['address'] if t else None, match_basis=basis, point_in_target=bool(pcids), address_match=bool(acids))
    out.write(json.dumps(rec) + '\n'); n[(rec['source'], basis)] += 1
for k, v in sorted(n.items()): print(k, v)
