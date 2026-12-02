#!/usr/bin/env python3
"""Workstream A, second pass: link no-RE BID permits to published parcels.

Methods, each accepted only when it names exactly one published parcel:
  address_id         another BID record with the same ADDRESS_ID carries an RE
  spatial            the City's point for the permit lies inside exactly one published parcel polygon
  address_text       exact normalised street address + ZIP equals one published situs address (no unit on the permit)
  address_text_unit  same, for a permit that carries a unit number (the unit is ignored)
Any two methods that disagree leave the record unlinked. No fuzzy matching.
The spatial method is first validated on records that already carry an RE; below 95% agreement nothing is linked.
Usage: link_v2.py <out-dir>
"""
import collections, glob, gzip, json, os, random, re, sys
import pyarrow.parquet as pq

W = __import__("os").environ["DUVAL_WORK_DIR"]  # work folder: raw/, full/, county-rebuild/
out = sys.argv[1]; os.makedirs(out, exist_ok=True)
RE_OK = re.compile(r"^\d{6}[ -]?\d{4}$")
DIRS = {"N", "S", "E", "W", "NE", "NW", "SE", "SW"}
DIRWORD = {"NORTH": "N", "SOUTH": "S", "EAST": "E", "WEST": "W"}


def norm_street(s):
    t = re.sub(r"[^A-Z0-9 ]", " ", (s or "").upper()).split()
    if len(t) < 2 or not t[0].isdigit(): return None
    t = [DIRWORD.get(x, x) for x in t]
    rest = [x for x in t[1:] if x not in DIRS]
    if not rest: return None
    return (t[0].lstrip("0") or "0", " ".join(rest), " ".join(sorted(x for x in t[1:] if x in DIRS)))


# ---- published parcels: situs address and polygons ----
pub = {}; by_addr = collections.defaultdict(set); pid_of = {}
for line in open(W + "/county-published/identity.jsonl"):
    r = json.loads(line); a = json.loads(r["address"]); pid = r["parcel_identifier"]
    pub[pid] = a.get("unnormalized_address") or ""; pid_of[r["property_cid"]] = pid
    k = norm_street(pub[pid].split(",")[0]); z = (a.get("postal_code") or "")[:5]
    if k and z: by_addr[k + (z,)].add(pid)
CELL = 0.002
grid = collections.defaultdict(list); polys = []
g = pq.read_table(W + "/county-published/geometry-part-00000.parquet", columns=["polygon", "property_cid"]).to_pylist()
for row in g:
    ring = [(p["longitude"], p["latitude"]) for p in json.loads(row["polygon"])]
    if len(ring) < 3: continue
    xs = [p[0] for p in ring]; ys = [p[1] for p in ring]
    idx = len(polys); polys.append((pid_of[row["property_cid"]], ring, min(xs), max(xs), min(ys), max(ys)))
    for gx in range(int(min(xs) // CELL), int(max(xs) // CELL) + 1):
        for gy in range(int(min(ys) // CELL), int(max(ys) // CELL) + 1):
            grid[(gx, gy)].append(idx)
print("polygons", len(polys), "parcels with polygon", len(set(p[0] for p in polys)), flush=True)


def inside(x, y, ring):
    c = False; j = len(ring) - 1
    for i in range(len(ring)):
        xi, yi = ring[i]; xj, yj = ring[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi: c = not c
        j = i
    return c


def parcels_at(geom):
    """Set of published parcels whose polygon contains the point, or None when there is no usable point."""
    if not geom: return None
    x, y = geom.get("x"), geom.get("y")
    if x is None or y is None or isinstance(x, str) or isinstance(y, str) or (abs(x) < 1e-9 and abs(y) < 1e-9) or x != x or y != y: return None
    hits = set()
    for idx in grid.get((int(x // CELL), int(y // CELL)), ()):
        pid, ring, x0, x1, y0, y1 = polys[idx]
        if x0 <= x <= x1 and y0 <= y <= y1 and inside(x, y, ring): hits.add(pid)
    return hits


# ---- validate the spatial method on records that carry an RE ----
v = collections.Counter(); seen = set()
for f in sorted(glob.glob(W + "/raw/bid-points/pages/sample*.json.gz")):
    for ft in json.load(gzip.open(f))["features"]:
        a = ft["attributes"]
        if a["RecordID"] in seen: continue
        seen.add(a["RecordID"]); v["sample_records"] += 1
        re_ = (a.get("RE") or "").strip()
        if not RE_OK.match(re_): v["re_malformed"] += 1; continue
        pid = re.sub(r"\D", "", re_) + "R"
        if pid not in pub: v["re_not_in_published_group"] += 1; continue
        hits = parcels_at(ft.get("geometry"))
        if hits is None: v["no_point"] += 1; continue
        v["with_re_and_point"] += 1
        if pid in hits: v["point_inside_the_parcel_with_that_re"] += 1
        if len(hits) == 1:
            v["point_in_exactly_one_parcel"] += 1
            v["one_parcel_and_it_is_the_re_parcel" if pid in hits else "one_parcel_but_a_different_one"] += 1
        elif not hits: v["point_in_no_parcel"] += 1
        else: v["point_in_more_than_one_parcel"] += 1; v["more_than_one_including_the_re_parcel"] += pid in hits
agreement = v["point_inside_the_parcel_with_that_re"] / max(1, v["with_re_and_point"])
precision = v["one_parcel_and_it_is_the_re_parcel"] / max(1, v["point_in_exactly_one_parcel"])
print("validation", dict(v), "agreement %.4f" % agreement, "precision of the exactly-one rule %.4f" % precision, flush=True)
summary = {"spatial_validation": dict(v), "spatial_agreement_share": round(agreement, 4), "spatial_exactly_one_rule_precision": round(precision, 4)}
if agreement < 0.95:
    summary["stopped"] = "spatial agreement below 95%; nothing linked"
    json.dump(summary, open(out + "/link-summary.json", "w"), indent=1); print("STOP: agreement below 95%"); sys.exit(3)

# ---- ADDRESS_ID -> RE from the harvested pages; candidates' attributes ----
id_res = collections.defaultdict(collections.Counter); attrs = {}
for f in sorted(glob.glob(W + "/raw/bid/pages/*.json.gz")):
    for ft in json.load(gzip.open(f))["features"]:
        a = ft["attributes"]; re_ = (a.get("RE") or "").strip(); aid = a.get("ADDRESS_ID")
        if re_:
            if aid is not None and RE_OK.match(re_): id_res[aid][re.sub(r"\D", "", re_) + "R"] += 1
        elif aid is not None and a.get("RecordID") is not None:
            attrs[a["RecordID"]] = {k: a.get(k) for k in ("ADDR", "APTNUM", "CITY", "ZIPCODE", "ADDRESS_ID", "GEOSCORE")} | {"page": os.path.basename(f)}
points = {}
for f in sorted(glob.glob(W + "/raw/bid-points/pages/no-re-*.json.gz")):
    for ft in json.load(gzip.open(f))["features"]:
        points[ft["attributes"]["RecordID"]] = (ft.get("geometry"), os.path.basename(f))
already = set(d.name for d in os.scandir(W + "/full/convert/properties"))
old = {json.loads(l)["RecordID"]: json.loads(l) for l in open(out + "/links.jsonl")} if os.path.exists(out + "/links.jsonl") else {}
if old: os.replace(out + "/links.jsonl", out + "/links-pass1.jsonl")

c = collections.Counter(); links = []; old_cmp = collections.Counter()
c["candidates_no_re_with_address_id"] = len(attrs); c["candidates_with_point_page"] = len(set(attrs) & set(points))
for rid, r in attrs.items():
    res = {}
    aid = r["ADDRESS_ID"]
    if aid in id_res:
        if len(id_res[aid]) == 1:
            p = next(iter(id_res[aid]))
            if p in pub: res["address_id"] = p
            else: c["address_id_single_re_not_in_published_group"] += 1
        else: c["address_id_ambiguous"] += 1
    geom, ppage = points.get(rid, (None, None))
    hits = parcels_at(geom)
    if hits is None: c["spatial_no_point"] += 1
    elif len(hits) == 1: res["spatial"] = next(iter(hits))
    elif not hits: c["spatial_point_in_no_parcel"] += 1
    else: c["spatial_point_in_more_than_one_parcel"] += 1
    addr = (r["ADDR"] or "").strip(); k = norm_street(addr); z = (r["ZIPCODE"] or "").strip()[:5]
    unit = bool((r["APTNUM"] or "").strip())
    if k and z:
        m = by_addr.get(k + (z,), ())
        if len(m) == 1: res["address_text_unit" if unit else "address_text"] = next(iter(m))
        elif len(m) > 1: c["address_text_ambiguous"] += 1
    if rid in old:
        o = old[rid]["parcel_identifier"]
        if "spatial" in res: old_cmp["pass1_link_and_spatial_agree" if res["spatial"] == o else "pass1_link_and_spatial_disagree"] += 1
        else: old_cmp["pass1_link_without_a_unique_spatial_answer"] += 1
    if not res: c["unlinked_no_method_gave_one_parcel"] += 1; continue
    if len(set(res.values())) > 1:
        c["unlinked_methods_disagree"] += 1; c["disagree_" + "+".join(sorted(res))] += 1; continue
    method = next(m for m in ("address_id", "spatial", "address_text", "address_text_unit") if m in res); pid = res[method]
    c["linked_by_" + method] += 1; c["linked_methods_" + "+".join(sorted(res))] += 1
    links.append({"RecordID": rid, "parcel_identifier": pid, "method": method, "agreeing_methods": sorted(res),
                  "permit_address": ", ".join(x for x in (addr + ((" #" + r["APTNUM"].strip()) if unit else ""), r["CITY"] or "", r["ZIPCODE"] or "") if x),
                  "parcel_address": pub[pid], "page": r["page"], "point_page": ppage,
                  "point": [geom.get("x"), geom.get("y")] if geom else None, "geoscore": r["GEOSCORE"]})
c["linked_total"] = len(links)
lp = set(l["parcel_identifier"] for l in links)
c["linked_distinct_parcels"] = len(lp); c["parcels_gaining_their_first_permit"] = len(lp - already)
with open(out + "/links.jsonl", "w") as fh:
    for l in links: fh.write(json.dumps(l) + "\n")
random.seed(20261127)
sp = [l for l in links if l["method"] == "spatial"]
with open(out + "/link-sample-50-spatial.tsv", "w") as fh:
    fh.write("RecordID\tmethod\tagreeing_methods\tpermit_address\tparcel_address\tRE\tpoint_lon\tpoint_lat\tgeoscore\n")
    for l in random.sample(sp, min(50, len(sp))):
        fh.write("\t".join(str(x) for x in (l["RecordID"], l["method"], "+".join(l["agreeing_methods"]), l["permit_address"], l["parcel_address"], l["parcel_identifier"], l["point"][0], l["point"][1], l["geoscore"])) + "\n")
summary.update({"counts": dict(sorted(c.items())), "pass1_links_vs_spatial": dict(old_cmp)})
json.dump(summary, open(out + "/link-summary.json", "w"), indent=1)
print(json.dumps(summary, indent=1))
