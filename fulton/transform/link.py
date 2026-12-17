# Link Atlanta 2019-2021 permits to Fulton properties.
# Rule (same as v4): parcel number, else an exact address matching exactly one
# Fulton property in the City of Atlanta tax district (05*). The CSV has no parcel
# column, so every link is address-based. Owner fields are never read.
import csv, json, sys, re, math, datetime, collections, subprocess
W = sys.argv[1]; CSVP = sys.argv[2]

def duck(sql):
    out = subprocess.run(['duckdb', '-json', '-c', sql], capture_output=True, text=True, check=True).stdout
    return json.loads(out) if out.strip() else []

SUF = {'AVENUE':'AVE','STREET':'ST','ROAD':'RD','DRIVE':'DR','LANE':'LN','COURT':'CT','CIRCLE':'CIR','PLACE':'PL',
       'BOULEVARD':'BLVD','PARKWAY':'PKWY','TERRACE':'TER','TRAIL':'TRL','WAY':'WAY','HIGHWAY':'HWY','POINT':'PT',
       'SQUARE':'SQ','RIDGE':'RDG','RUN':'RUN','PATH':'PATH','WALK':'WALK','ROW':'ROW','CROSSING':'XING','COVE':'CV',
       'PLAZA':'PLZ','LOOP':'LOOP','PIKE':'PIKE','ALLEY':'ALY','BEND':'BND','BLUFF':'BLF','CREEK':'CRK','CREST':'CRST',
       'GLEN':'GLN','GREEN':'GRN','GROVE':'GRV','HEIGHTS':'HTS','HILL':'HL','HILLS':'HLS','HOLLOW':'HOLW','LANDING':'LNDG',
       'MANOR':'MNR','MEADOW':'MDW','MEADOWS':'MDWS','OVERLOOK':'OVLK','PARK':'PARK','PASS':'PASS','POINTE':'PTE',
       'SPRINGS':'SPGS','SPRING':'SPG','TRACE':'TRCE','VALLEY':'VLY','VIEW':'VW','VISTA':'VIS','WOODS':'WDS','CHASE':'CHASE',
       'COMMONS':'CMNS','CONNECTOR':'CONN','EXTENSION':'EXT','EXPRESSWAY':'EXPY','FREEWAY':'FWY','GATEWAY':'GTWY',
       'HARBOR':'HBR','ISLAND':'IS','JUNCTION':'JCT','KNOLL':'KNL','KNOLLS':'KNLS','LAKE':'LK','LAKES':'LKS','MILL':'ML',
       'MILLS':'MLS','ORCHARD':'ORCH','OVAL':'OVAL','PASSAGE':'PSGE','PINES':'PNES','PLAINS':'PLNS','PRAIRIE':'PR',
       'RIVER':'RIV','SHOALS':'SHLS','SHORE':'SHR','SHORES':'SHRS','STATION':'STA','TRAFFICWAY':'TRFY','TURNPIKE':'TPKE',
       'VILLAGE':'VLG','VILLE':'VL','WALKWAY':'WALK','WELLS':'WLS','ESTATES':'EST','FIELD':'FLD','FIELDS':'FLDS','FOREST':'FRST',
       'FORK':'FRK','GARDENS':'GDNS','GARDEN':'GDN','CAUSEWAY':'CSWY','CENTER':'CTR','CLIFF':'CLF','CORNER':'COR','DALE':'DL',
       'DAM':'DM','DIVIDE':'DV','ESTATE':'EST','FALLS':'FLS','FERRY':'FRY','FORD':'FRD','HAVEN':'HVN','INLET':'INLT',
       'MOUNT':'MT','MOUNTAIN':'MTN','NECK':'NCK','PORT':'PRT','RANCH':'RNCH','REST':'RST','ROUTE':'RTE','SPUR':'SPUR',
       'STREAM':'STRM','SUMMIT':'SMT','TRACK':'TRAK','UNION':'UN','VIADUCT':'VIA'}
DIRS = {'NORTH':'N','SOUTH':'S','EAST':'E','WEST':'W','NORTHEAST':'NE','NORTHWEST':'NW','SOUTHEAST':'SE','SOUTHWEST':'SW'}

def norm(s):
    s = (s or '').upper().replace('.', ' ').replace(',', ' ')
    s = re.sub(r'\s+', ' ', s).strip()
    toks = [DIRS.get(t, SUF.get(t, t)) for t in s.split(' ')]
    return ' '.join(toks)

def unitnorm(u):
    u = (u or '').upper().replace('#', ' ')
    u = re.sub(r'^(UNIT|APT|STE|SUITE)\b', '', u.strip())
    return re.sub(r'\s+', '', u)

# ---------- Fulton reference data ----------
parcel2prop = {r['parcel_identifier']: r['property_cid'] for r in duck(f"select parcel_identifier, property_cid from '{W}/ct/parcel.parquet'")}
taxdist = {}
base_idx = collections.defaultdict(set)   # base key -> property cids (Atlanta district)
unit_idx = collections.defaultdict(set)   # base#unit -> property cids
for line in open(f'{W}/gis/taxparcels.jsonl'):
    a = json.loads(line)
    taxdist[a['ParcelID']] = a.get('TaxDist') or ''
    if not (a.get('TaxDist') or '').startswith('05'): continue
    pc = parcel2prop.get(a['ParcelID'])
    if not pc: continue
    num = (a.get('AddrNumber') or '').strip()
    if not num or num == '0': continue
    base = norm(' '.join(x for x in [num, a.get('AddrPreDir'), a.get('AddrStreet'), a.get('AddrSuffix'), a.get('AddrPosDir')] if x))
    base_idx[base].add(pc)
    u = unitnorm(a.get('AddrUnit'))
    if u: unit_idx[base + '#' + u].add(pc)

pts_by_parcel = collections.defaultdict(list)
grid = collections.defaultdict(list)
for line in open(f'{W}/gis/addrpoints.jsonl'):
    a = json.loads(line)
    x, y = a.get('_x'), a.get('_y')
    if x is not None and y is not None:
        grid[(round(x, 2), round(y, 2))].append((x, y))
        if a.get('ParcelID'): pts_by_parcel[a['ParcelID']].append((x, y))
    if a.get('City') != 'Atlanta' or (a.get('Status') or 'Active') != 'Active': continue
    pid = a.get('ParcelID'); pc = parcel2prop.get(pid)
    if not pc or not taxdist.get(pid, '').startswith('05'): continue
    num = str(a.get('StNumber') or '').strip()
    if not num or num == '0' or not a.get('Label'): continue
    base = norm(a['Label'])  # Label carries the Atlanta quadrant (NW/NE/SE/SW); PostDir is empty
    base_idx[base].add(pc)
prop2parcel = {v: k for k, v in parcel2prop.items()}
import bisect
parcels_sorted = sorted(parcel2prop)
ATL_IDP = json.load(open(f'{W}/work/atl_id_parcels.json'))

def dist_m(x1, y1, x2, y2):
    kx = 111320 * math.cos(math.radians((y1 + y2) / 2)); return math.hypot((x1 - x2) * kx, (y1 - y2) * 110540)

# county polygons for reporting only
cty = json.load(open(f'{W}/gis/counties.json'))
polys = {f['attributes']['NAME']: f['geometry']['rings'] for f in cty['features']}
def inside(x, y, rings):
    c = False
    for r in rings:
        j = len(r) - 1
        for i in range(len(r)):
            xi, yi = r[i]; xj, yj = r[j]
            if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi: c = not c
            j = i
    return c
def county_of(x, y):
    for n, r in polys.items():
        if inside(x, y, r): return n
    return 'other'

# ---------- v4 de-duplication set ----------
v4map = collections.defaultdict(set)
for r in duck(f"select permit_number, property_cid from '{W}/v4t/pi.parquet' where permit_number is not null"):
    v4map[r['permit_number']].add(r['property_cid'])
v4ids = set(v4map)

def pdate(s):
    s = (s or '').strip()
    if not s: return None
    if re.fullmatch(r'\d{5}', s):  # Excel serial
        return (datetime.date(1899, 12, 30) + datetime.timedelta(days=int(s))).isoformat()
    m = re.fullmatch(r'(\d{1,2})/(\d{1,2})/(\d{4})', s)
    if m: return datetime.date(int(m[3]), int(m[1]), int(m[2])).isoformat()
    raise ValueError(s)

stats = collections.Counter(); out = []; unl = []; dis = []
with open(CSVP, newline='', encoding='utf-8-sig') as f:
    for r in csv.DictReader(f):
        opened = pdate(r['DATE OPENED'])
        yr = int(opened[:4])
        if yr < 2019: stats['out_of_scope_year'] += 1; continue
        rid = r['RECORD ID'].strip()
        dup = rid in v4ids
        addr = (r['ADDR FULL LINE#'] or '').strip()
        parts = [p.strip() for p in addr.split(',')]
        base = norm(parts[0]) if parts and parts[0] else ''
        unit = unitnorm(parts[1]) if len(parts) > 2 and parts[1].startswith('#') else ''
        lat = float(r['latitude']) if r['latitude'] else None; lon = float(r['longitude']) if r['longitude'] else None
        rec = dict(rid=rid, year=yr, opened=opened, status=r['RECORD STATUS'], status_date=pdate(r['RECORD STATUS DATE']), rtype=r['RECORD TYPE'])
        cands = set(); how = None
        if unit and (base + '#' + unit) in unit_idx:
            cands = unit_idx[base + '#' + unit]; how = 'address_unit_exact'
        elif base in base_idx:
            cands = base_idx[base]; how = 'address_exact'
        reason = None
        if not base: reason = 'no_address'
        elif not cands: reason = 'no_fulton_address_match'
        elif len(cands) > 1: reason = 'ambiguous_address'
        else:
            pc = next(iter(cands)); pid = prop2parcel[pc]
        if reason and not dup:
            # retry: the parcel number the city's own open permit layers give for this record ID
            hits = set()
            for p in ATL_IDP.get(rid, []):
                pp = re.sub(r'\s+', ' ', p.strip().upper()); got = parcel2prop.get(pp); h = 'parcel_exact'
                if not got and len(pp) >= 13:
                    m = [q for q in parcels_sorted[bisect.bisect_left(parcels_sorted, pp):bisect.bisect_left(parcels_sorted, pp) + 2] if q.startswith(pp)]
                    if len(m) == 1: got = parcel2prop[m[0]]; h = 'parcel_prefix'
                if got: hits.add((got, h))
            if len({g for g, _ in hits}) == 1:
                pc, how = next(iter(hits)); pid = prop2parcel[pc]; stats['retry_from_' + reason] += 1; reason = None
        where = county_of(lon, lat) if lat is not None else 'unknown'
        if dup:
            stats[f'dup_in_v4_{yr}'] += 1
            if not reason:
                ok = pc in v4map[rid]; stats['dupcheck_' + ('agree' if ok else 'DISAGREE')] += 1
                if not ok: dis.append((rid, addr, pid, sorted(prop2parcel.get(c,'?') for c in v4map[rid])))
            else: stats['dupcheck_unlinked_here_' + reason] += 1
            continue
        if reason:
            stats[f'unlinked_{reason}'] += 1; stats[f'unlinked_{reason}_{where}'] += 1
            unl.append(dict(rid=rid, year=yr, reason=reason, county_by_coords=where))
            continue
        rec.update(property_cid=pc, parcel_id=pid, link=how, county_by_coords=where)
        stats[f'linked_{how}'] += 1; stats[f'linked_{yr}'] += 1
        out.append(rec)

json.dump(out, open(f'{W}/work/linked.json', 'w'))
json.dump(unl, open(f'{W}/work/unlinked.json', 'w'))
for k in sorted(stats): print(k, stats[k])
print('linked', len(out), 'unlinked', len(unl), 'distinct properties', len({o['property_cid'] for o in out}))
json.dump(dis, open(f'{W}/work/dupcheck_disagree.json','w'))
