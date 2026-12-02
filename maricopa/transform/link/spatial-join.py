# Point-in-polygon join of permit coordinates (every permit row with coordinates: Mesa, Scottsdale, Gilbert, Tempe) to the
# Maricopa Assessor parcel polygons (repair/maricopa-az/source/prepared/geom.parquet, from Parcels.zip).
# Output: {"lat,lon": FolioKey} only where exactly one Secured-Master parcel contains the point and the coordinate
# is not shared by permits at more than 3 distinct addresses (geocoder defaults / centroids).
import sys, json, gzip, collections, re
import pyarrow.parquet as pq
from shapely import from_geojson, STRtree, points
import numpy as np
R = sys.argv[1]  # repair dir
out = sys.argv[2]
unj = collections.defaultdict(set)
for l in gzip.open(f'{R}/maricopa-az-permits-v3/join-only/unjoined.ndjson.gz', 'rt'):
    r = json.loads(l)
    if r['city'] in ('Mesa', 'Scottsdale', 'Gilbert', 'Tempe'):
        unj[r['city']].add(str(r['permit']).split('#')[0])
print({k: len(v) for k, v in unj.items()}, flush=True)
SRC = {'Mesa': ('mesa', 'permit_number', 'latitude', 'longitude', 'property_address'),
       'Scottsdale': ('scottsdale', 'PermitNumber', 'Latitude', 'Longitude', 'Address'),
       'Gilbert': ('gilbert', 'PermitNumber', 'Latitude', 'Longitude', 'AddressFull'),
       'Tempe': ('tempe', 'PermitNum', 'Latitude', 'Longitude', 'OriginalAddress1')}
coords = {}; addrs = collections.defaultdict(set); allcoord_addrs = collections.defaultdict(set)
for city, (d, nk, la, lo, ak) in SRC.items():
    for l in gzip.open(f'{R}/maricopa-az-permits-v3/source/{d}/rows.ndjson.gz', 'rt'):
        a = json.loads(l)['attributes']
        try: lat = float(a.get(la)); lon = float(a.get(lo))
        except (TypeError, ValueError): continue
        if not (32.5 < lat < 34.5 and -113.5 < lon < -111.0): continue
        k = f'{lat},{lon}'  # JS String(number) == Python repr for these floats
        allcoord_addrs[k].add(str(a.get(ak) or '').upper().strip())
        coords[k] = (lat, lon)
print('coords', len(coords), flush=True)
sec = set(pq.read_table(f'{R}/maricopa-az/source/prepared/secured.parquet', columns=['FolioKey']).column(0).to_pylist())
t = pq.read_table(f'{R}/maricopa-az/source/prepared/geom.parquet', columns=['APN', 'gj'])
apns = t.column('APN').to_pylist(); gj = t.column('gj').to_pylist(); del t
geoms = []; gapn = []
for a, g in zip(apns, gj):
    if a not in sec or g is None: continue
    try: geoms.append(from_geojson(g if isinstance(g, str) else json.dumps(g))); gapn.append(a)
    except Exception: pass
print('polys', len(geoms), flush=True)
tree = STRtree(geoms)
keys = list(coords); pts = points([(coords[k][1], coords[k][0]) for k in keys])
pi, gi = tree.query(pts, predicate='within')
hits = collections.defaultdict(set)
for p, g in zip(pi, gi): hits[keys[p]].add(gapn[g])
res = {}; stat = collections.Counter()
for k in keys:
    h = hits.get(k, set())
    if len(allcoord_addrs[k]) > 3: stat['shared_coordinate'] += 1; continue
    if len(h) == 1: res[k] = next(iter(h)); stat['one_parcel'] += 1
    elif not h: stat['no_parcel'] += 1
    else: stat['several_parcels'] += 1
print(dict(stat), flush=True)
json.dump(res, open(out, 'w'))
import hashlib, datetime
json.dump({'method': 'shapely STRtree point-within-polygon; exactly one Secured Master parcel; coordinate shared by <= 3 distinct addresses',
  'parcels': 'repair/maricopa-az/source/prepared/geom.parquet (Parcels.zip, sha256 ca554280ce36f3e8c462736c610c40182c4c89954273812d789861d03a9db35e)',
  'points_from': {c: f'source/{v[0]}/rows.ndjson.gz ({v[2]}, {v[3]})' for c, v in SRC.items()}, 'stats': dict(stat), 'coordinates': len(keys),
  'output_sha256': hashlib.sha256(open(out, 'rb').read()).hexdigest(), 'created_at': datetime.datetime.now(datetime.timezone.utc).isoformat()}, open(out.replace('.json', '.receipt.json'), 'w'), indent=1)
