#!/usr/bin/env python3
"""HCAD Parcels.gdb -> parcels.ndjson.gz: one line per feature {fid, hcad_num, polygons: [outer rings as [[lon, lat], ...]]}
in EPSG:4326 (from EPSG:2278); holes and Z dropped, as the published Harris conversion did. Plus parcels.summary.json."""
import sys, json, gzip, hashlib
import pyogrio, shapely, pyproj
gdb, zip_path, out = sys.argv[1], sys.argv[2], sys.argv[3]
tr = pyproj.Transformer.from_crs('EPSG:2278', 'EPSG:4326', always_xy=True)
meta, fids, geoms, fields = pyogrio.raw.read(gdb, columns=['HCAD_NUM_1'], return_fids=True)
nums = fields[0]
rows = no_num = rings = 0
with gzip.open(f'{out}/parcels.ndjson.gz', 'wt', compresslevel=6) as f:
    for fid, wkb, num in zip(fids, geoms, nums):
        rows += 1
        polys = []
        if wkb is not None:
            g = shapely.force_2d(shapely.from_wkb(wkb))
            for p in getattr(g, 'geoms', [g]):
                if p.is_empty: continue
                xs, ys = zip(*p.exterior.coords)
                lon, lat = tr.transform(xs, ys)
                polys.append([[round(a, 9), round(b, 9)] for a, b in zip(lon, lat)])
        rings += len(polys)
        n = (num or '').strip()
        if not n: no_num += 1
        f.write(json.dumps({'fid': int(fid), 'hcad_num': n, 'polygons': polys}, separators=(',', ':')) + '\n')
sha = hashlib.sha256(open(zip_path, 'rb').read()).hexdigest()
s = {'source': 'Parcels.zip', 'source_sha256': sha, 'layer': 'Parcels', 'crs_in': 'EPSG:2278', 'crs_out': 'EPSG:4326',
     'features': rows, 'without_hcad_num': no_num, 'outer_rings': rings, 'gdal': pyogrio.__gdal_version_string__, 'proj': pyproj.proj_version_str}
json.dump(s, open(f'{out}/parcels.summary.json', 'w'), indent=2); print(json.dumps(s))
