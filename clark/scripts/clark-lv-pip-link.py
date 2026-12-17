#!/usr/bin/env python3
"""Point-in-parcel link for City of Las Vegas pre-2004 permits that both address linkers left as no_match.
Point = the issuer's own feature geometry on the Building_Permits_Before_2004 list page (EPSG:3421).
Polygons = Clark County Assessor Parcels (Assessor/Layers/MapServer/1), harvested to
data/artifacts/parcels/clark/assessor-parcels-lvpip-20261130. Rule: the point lies strictly inside exactly one parcel
polygon (shapely contains, and >= 0.5 ft from every candidate boundary), that parcel has a County property, and the
point is not shared by permits with different printed street addresses. Anything else stays unlinked.
Basis (sidecar ledger only): candidate:issuer-point-in-parcel. Also scores the rule on a validation sample whose
printed APN is known."""
import gzip, json, os, re, collections
from shapely.geometry import Point, Polygon, MultiPolygon
from shapely.strtree import STRtree
T = os.path.expanduser("~/oracle-runtime/data/transforms/clark/full-20261128-permits")
P = f"{T}/address-links-pip"
RAW = os.path.expanduser("~/oracle-runtime/data/artifacts/parcels/clark/assessor-parcels-lvpip-20261130/raw")
TOL = 0.5
props = set()
for line in open(f"{T}/som-county-property/property.ndjson"):
    i = line.index('"parcel_identifier":"') + 21; props.add(line[i:i + 11])
polys = {}
for f in os.listdir(RAW):
    for ft in json.loads(gzip.open(f"{RAW}/{f}").read()).get("features", []):
        a = ft["attributes"]; rings = (ft.get("geometry") or {}).get("rings") or []
        if not rings or a["OID"] in polys: continue
        # ArcGIS rings: clockwise = outer, counter-clockwise = hole
        outer, holes = [], []
        for r in rings:
            if len(r) < 4: continue
            pg = Polygon(r); (outer if not pg.exterior.is_ccw else holes).append(pg)
        if not outer: continue
        geo = MultiPolygon(outer) if len(outer) > 1 else outer[0]
        for h in holes: geo = geo.difference(h)
        polys[a["OID"]] = (re.sub(r"\D", "", a.get("APN") or ""), a.get("PARCELTYPE"), geo.buffer(0) if not geo.is_valid else geo)
oids = list(polys); geoms = [polys[o][2] for o in oids]; tree = STRtree(geoms)
print(json.dumps({"polygons": len(oids)}), flush=True)
def locate(x, y):
    pt = Point(x, y); hits = [oids[i] for i in tree.query(pt)]
    inside = [o for o in hits if polys[o][2].contains(pt)]
    near = [o for o in hits if polys[o][2].boundary.distance(pt) < TOL]
    if not hits: return None, "no_parcel_polygon", None
    if near: return None, "on_or_near_boundary", None
    if len(inside) != 1: return None, ("overlapping_parcels" if inside else "outside_all_parcels"), None
    o = inside[0]; apn = polys[o][0]
    if len(apn) != 11: return None, "parcel_without_apn", o
    if apn not in props: return None, "parcel_has_no_county_property", o
    return apn, "linked", o
# validation
vs = collections.Counter()
for l in open(f"{P}/validation.ndjson"):
    d = json.loads(l); apn, res, _ = locate(d["x"], d["y"]); vs[res] += 1
    if apn: vs["agree" if apn == d["printedApn"] else "disagree"] += 1
vs["agreement_rate_of_linked"] = round(vs["agree"] / max(1, vs["agree"] + vs["disagree"]), 4)
print(json.dumps({"validation": vs}), flush=True)
# targets
recs, addr = {}, {}
for l in open(f"{T}/address-links/las-vegas-unlinked.ndjson"):
    x = json.loads(l)
    if x["layer"] != "pre2004": continue
    rid = x["rec"]["request_identifier"]; recs[rid] = x["rec"]; a = x["addr"]
    addr[rid] = " ".join(str(v).strip() for v in (a.get("num"), a.get("predir"), a.get("name"), a.get("suffix")) if v not in (None, "") and str(v).strip())
tg = [json.loads(l) for l in open(f"{P}/targets.ndjson")]
atpt = collections.defaultdict(set)
for d in tg: atpt[(round(d["x"], 2), round(d["y"], 2))].add(addr.get(d["request_identifier"]))
st = collections.Counter(); by = collections.defaultdict(list); ledger = []; seen = collections.defaultdict(set)
for d in tg:
    st["considered"] += 1
    if len(atpt[(round(d["x"], 2), round(d["y"], 2))]) > 1: st["point_shared_by_different_addresses"] += 1; continue
    apn, res, o = locate(d["x"], d["y"]); st[res] += 1
    if not apn: continue
    rec = recs[d["request_identifier"]]; b = json.dumps(rec, sort_keys=True)
    if b in seen[apn]: st["duplicate_record_dropped"] += 1; continue
    seen[apn].add(b); by[apn].append(rec)
    ledger.append({"apn": apn, "basis": "candidate:issuer-point-in-parcel", "layer": "pre2004", "request_identifier": d["request_identifier"],
                   "permit_number": rec.get("permit_number"), "permitStreet": addr.get(d["request_identifier"]), "x": d["x"], "y": d["y"], "sr": 3421,
                   "parcelOid": o, "parcelType": polys[o][1], "sourcePage": d["file"]})
st["targets_without_issuer_geometry_current_layer"] = sum(1 for l in open(f"{T}/address-links-xapo/las-vegas-unlinked-no-match.ndjson") if json.loads(l)["layer"] == "current")
with open(f"{P}/las-vegas.ndjson", "w") as o:
    for apn in sorted(by): o.write(json.dumps({"apn": apn, "basis": "candidate:issuer-point-in-parcel", "records": by[apn]}, separators=(",", ":")) + "\n")
with open(f"{P}/las-vegas-ledger.ndjson", "w") as o:
    for l in ledger: o.write(json.dumps(l, separators=(",", ":")) + "\n")
summ = {"city": "las-vegas", **st, "parcelsLinked": len(by), "permitsLinked": sum(len(v) for v in by.values()), "validation": vs, "boundaryToleranceFt": TOL,
        "rule": "issuer point strictly inside exactly one Assessor parcel polygon (>= 0.5 ft from every boundary), parcel has a County property, point not shared by different printed addresses"}
json.dump(summ, open(f"{P}/las-vegas-summary.json", "w"), indent=1)
print(json.dumps(summ), flush=True)
