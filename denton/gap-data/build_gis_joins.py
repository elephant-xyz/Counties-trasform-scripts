#!/usr/bin/env python3
"""Parcel polygons (DCAD Parcels_Certified_2026, EPSG:2276 -> WGS84) and point-in-polygon joins:
FEMA NFHL flood zone / FIRM panel / NFIP community, city zoning layers, Denton County OSSF (septic) permit points.
Output (gap-data/tables): parcel_polygon.parquet, parcel_flood.parquet, parcel_zoning.parquet, parcel_ossf.parquet
Rerun: gap-data/.venv/bin/python -I gap-data/bin/build_gis_joins.py gap-data"""
import sys, os, json, glob, urllib.parse, datetime
import numpy as np, shapely, pyogrio, duckdb
from pyproj import Transformer
G = sys.argv[1]; T = f"{G}/tables"
man = {json.loads(l)["relpath"]: json.loads(l) for l in open(f"{G}/dcad/manifest.jsonl")}
gdbm = next(v for k, v in man.items() if k.endswith("nightly_geodatabase.gdb.zip"))
gdb = f"/vsizip/{G}/dcad/raw/gis/WebMap_Update_OLD/nightly_geodatabase.gdb.zip/nightly_geodatabase.gdb"
meta, fids, geoms, fields = pyogrio.raw.read(gdb, layer="Parcels_Certified_2026", columns=["prop_id"])
pids = [str(int(float(x))) if x is not None and str(x).strip() not in ('', 'nan') else None for x in fields[0]]
tr = Transformer.from_crs("EPSG:2276", "EPSG:4326", always_xy=True)
g = shapely.from_wkb(geoms)
g = shapely.transform(g, lambda xy: np.column_stack(tr.transform(xy[:, 0], xy[:, 1])))
g = shapely.make_valid(g)
rp = shapely.point_on_surface(g)
def outer_ring(geom):
    if geom is None or geom.is_empty: return None, 0
    polys = [p for p in getattr(geom, "geoms", [geom]) if p.geom_type == "Polygon"]
    if not polys:
        polys = [p for gg in getattr(geom, "geoms", []) for p in getattr(gg, "geoms", [gg]) if p.geom_type == "Polygon"]
    if not polys: return None, 0
    big = max(polys, key=lambda p: p.area)
    coords = list(big.exterior.coords)[:-1]
    return json.dumps([{"latitude": round(y, 7), "longitude": round(x, 7)} for x, y in coords]), len(polys)
rows = []
for pid, geom, pt in zip(pids, g, rp):
    ring, n = outer_ring(geom)
    rows.append((pid, ring, n, None if pt is None else pt.y, None if pt is None else pt.x))
c = duckdb.connect()
c.execute("create table poly(pid varchar, polygon_json varchar, n_parts int, pt_lat double, pt_lon double)")
c.executemany("insert into poly values (?,?,?,?,?)", rows)
c.execute(f"copy (select *, '{gdbm['url']}' source_url, '{gdbm['sha256']}' source_sha256, 'Parcels_Certified_2026' source_layer from poly) to '{T}/parcel_polygon.parquet' (format parquet, compression zstd)")
print("polygons", len(rows), flush=True)
# points for joins: polygon point-on-surface keyed by pID
P = [(r[0], r[3], r[4]) for r in rows if r[3] is not None]
pts = shapely.points([p[2] for p in P], [p[1] for p in P])
polys_by_pid = {r[0]: gg for r, gg in zip(rows, g)}
def load_layer(d):
    feats = []
    for l in open(f"{d}/manifest.jsonl"):
        m = json.loads(l)
        body = m["request"]["body"]
        get_url = m["request"]["url"] + "?" + urllib.parse.urlencode(body)
        for f in json.load(open(f"{d}/{m['file']}"))["features"]:
            if f.get("geometry"): feats.append((shapely.geometry.shape(f["geometry"]), f["properties"], get_url))
    return feats
PT_TREE = shapely.STRtree(pts)
def join(feats):
    geoms_ = [f[0] for f in feats]
    shapely.prepare(geoms_)
    fi, pi = PT_TREE.query(geoms_, predicate="contains")  # polygons prepared -> fast
    return pi, fi
def date_ms(v):
    return datetime.datetime.utcfromtimestamp(v / 1000).strftime("%Y-%m-%d") if isinstance(v, (int, float)) and v > 0 else None
# FEMA
zones = load_layer(f"{G}/fema-nfhl/flood_hazard_zones"); panels = load_layer(f"{G}/fema-nfhl/firm_panels")
comms = load_layer(f"{G}/fema-nfhl/political_jurisdictions")
out = {}
for name, feats in (("zone", zones), ("panel", panels), ("comm", comms)):
    pi, fi = join(feats)
    for a, b in zip(pi, fi):
        out.setdefault(P[a][0], {}).setdefault(name, []).append(feats[b])
PARCEL_TREE = shapely.STRtree([gg if gg is not None else shapely.Point() for gg in g])
_sf = [z[0] for z in zones if z[1].get("SFHA_TF") == "T"]; shapely.prepare(_sf)
_a, _b = PARCEL_TREE.query(_sf, predicate="intersects")
SFHA_PIDS = {pids[b] for b in set(_b.tolist())}
fl = []
for pid, d in out.items():
    z = d.get("zone", []); pn = d.get("panel", []); cm = d.get("comm", [])
    zz = sorted({(f[1].get("FLD_ZONE"), f[1].get("ZONE_SUBTY") or "", f[1].get("SFHA_TF")) for f in z})
    geom = polys_by_pid.get(pid)
    any_sfha = pid in SFHA_PIDS
    fl.append((pid, len(zz), zz[0][0] if len(zz) == 1 else None, zz[0][1] if len(zz) == 1 else None,
               (zz[0][2] == "T") if len(zz) == 1 else None, any_sfha,
               z[0][1].get("VERSION_ID") if z else None, z[0][2] if z else None,
               pn[0][1].get("FIRM_PAN") if len(pn) == 1 else None, date_ms(pn[0][1].get("EFF_DATE")) if len(pn) == 1 else None, pn[0][2] if pn else None,
               cm[0][1].get("CID") if len(cm) == 1 else None, cm[0][1].get("POL_NAME1") if len(cm) == 1 else None, cm[0][2] if cm else None))
c.execute("""create table fl(pid varchar, n_zones int, flood_zone varchar, zone_subtype varchar, point_in_sfha boolean, parcel_intersects_sfha boolean,
  map_version varchar, zone_request varchar, panel_number varchar, panel_effective_date varchar, panel_request varchar, community_id varchar, community_name varchar, community_request varchar)""")
c.executemany("insert into fl values (?,?,?,?,?,?,?,?,?,?,?,?,?,?)", fl)
c.execute(f"copy fl to '{T}/parcel_flood.parquet' (format parquet, compression zstd)"); print("flood", len(fl), flush=True)
# city zoning (field holding the district code per layer)
ZF = {"lewisville": "ZONING_CLASS", "frisco": "ZONE_", "corinth": "Zone_Code", "sanger": "Zoning", "argyle": None, "celina": "zoning", "flower-mound": "ZONE_CODE"}
zr = []
for city, fld in ZF.items():
    d = f"{G}/city-zoning/{city}"
    if not os.path.exists(f"{d}/manifest.jsonl"): continue
    feats = load_layer(d)
    if fld is None:
        lj = json.load(open(f"{d}/layer.json")); names = [f["name"] for f in lj.get("fields", [])]
        fld = next((n for n in names if n.lower() in ("zoning", "zone", "zoning_cd", "zoning_dis", "zone_code", "zoning_1")), None)
        if fld is None: print("no zoning field for", city, names); continue
    pi, fi = join(feats)
    seen = {}
    for a, b in zip(pi, fi):
        seen.setdefault(P[a][0], set()).add((str(feats[b][1].get(fld) or "").strip(), feats[b][2]))
    for pid, s in seen.items():
        codes = sorted({x[0] for x in s if x[0]})
        zr.append((pid, city, codes[0] if len(codes) == 1 else None, "|".join(codes), sorted(s)[0][1]))
c.execute("create table zr(pid varchar, city varchar, zoning varchar, zoning_all varchar, request varchar)")
c.executemany("insert into zr values (?,?,?,?,?)", zr)
c.execute(f"copy zr to '{T}/parcel_zoning.parquet' (format parquet, compression zstd)"); print("zoning", len(zr), flush=True)
# OSSF permit points within parcel polygons
oss = load_layer(f"{G}/denton-county-gis/ossf")
gi, oi = shapely.STRtree([o[0] for o in oss]).query([gg if gg is not None else shapely.Point() for gg in g], predicate="contains")
orow = [(pids[b], oss[a][1].get("OSSF_PERMIT"), oss[a][2]) for a, b in zip(oi, gi)]
c.execute("create table os(pid varchar, ossf_permit varchar, request varchar)"); c.executemany("insert into os values (?,?,?)", orow)
c.execute(f"copy os to '{T}/parcel_ossf.parquet' (format parquet, compression zstd)"); print("ossf", len(orow), flush=True)
