#!/usr/bin/env python3
"""Clark NV publish input, every permit per parcel (2026-11-30). Writes one <apn>.zip per parcel.
  multi sources (County property + property_has_property_improvement): las-vegas-v3 (zips), mesquite-multi, boulder-city-multi (dirs)
  unincorporated records (multi.ndjson): appended to the APN's multi zip, or a new parcel from the CLARKCO seed + County property
  single-permit fallback (APN has no County property): las-vegas-v2, mesquite-nocontractor, boulder-city, CLARKCO group,
    moved to the live lexicon (new group/seed CIDs, no license class, no county_name)
Unchanged LV zips are hard-linked; everything else is written fresh. Sources are never written.
usage: clark-publish-merge-multi.py <out_dir> <report.json>"""
import json, os, sys, zipfile
T = os.path.expanduser("~/oracle-runtime/data/transforms/clark/full-20261128-permits")
PI = "bafkreicyzywzwhmguojpi2otgrwsyi37le3u4lnavljbxu76cnrudxaxfu"
SEED = "bafkreibhurphpjdq33ysit57jtzmdldgngepsdbsw4vm7esawth2ezgaxu"
OLD_PI, OLD_SEED = "bafkreiajy3hvb7xmyxmgfh64ts4drkwqq6dix2qgc5325tkzl652vhvrlq", "bafkreie6gaath3j4a74vq3hrdmsye52lx5tcbgb4tebzggiu7pmpbabpoa"
REQ = {"source_http_request", "request_identifier", "parcel_identifier", "property_legal_description_text", "property_type"}
LVZ = f"{T}/las-vegas-v3"
MULTI_DIRS = [("mesquite", f"{T}/mesquite-multi"), ("boulder-city", f"{T}/boulder-city-multi")]
SINGLE = [("las-vegas", f"{T}/las-vegas-v2", ""), ("mesquite", f"{T}/mesquite-nocontractor", "property/data"),
          ("boulder-city", f"{T}/boulder-city", "property/data"), ("clark-unincorporated", f"{T}/clark-unincorporated/group", "")]
out, report = sys.argv[1], sys.argv[2]
os.makedirs(out)
def apns(d): return {x for x in os.listdir(d) if len(x) == 11 and x.isdigit()} if os.path.isdir(d) else set()
lv = {x[:-4] for x in os.listdir(LVZ) if x.endswith(".zip")}
mdirs = {n: (d, apns(d)) for n, d in MULTI_DIRS}
single = [(n, d, sub, apns(d)) for n, d, sub in SINGLE]
uninc = {}
for line in open(f"{T}/clark-unincorporated/multi.ndjson"):
    if line.strip(): r = json.loads(line); uninc[r["apn"]] = [json.dumps(x, separators=(",", ":")) for x in r["records"]]
props = {}
for line in open(f"{T}/som-county-property/property.ndjson"):
    i = line.index('"parcel_identifier":"') + 21; a = line[i:i + 11]
    if a in uninc: props[a] = line
st = {"apns": 0, "multi": 0, "single": 0, "permits_multi": 0, "permits_single": 0, "cross_source_appended": 0, "uninc_new_multi": 0,
      "single_license_links_dropped": 0, "by_source": {}}
J = lambda o: json.dumps(o, separators=(",", ":"))
def bump(k): st["by_source"][k] = st["by_source"].get(k, 0) + 1
def read_dir(d): return {f: open(f"{d}/{f}", "rb").read() for f in os.listdir(d) if f.endswith(".json")}
def read_zip(p):
    with zipfile.ZipFile(p) as z: return {n.lstrip("./"): z.read(n) for n in z.namelist() if n.endswith(".json")}
def write_zip(p, files):
    with zipfile.ZipFile(p + ".tmp", "w", zipfile.ZIP_DEFLATED) as z:
        for n in sorted(files): z.writestr(zipfile.ZipInfo(n, (1980, 1, 1, 0, 0, 0)), files[n], zipfile.ZIP_DEFLATED)
    os.replace(p + ".tmp", p)
def pis(files): return [k for k in files if k.startswith("property_improvement_") and k.count("_") == 2]
def append(files, recs):
    root = json.loads(files[f"{PI}.json"]); has = root["relationships"].setdefault("property_has_property_improvement", [])
    seen = {files[k].decode() if isinstance(files[k], bytes) else files[k] for k in pis(files)}; n = len(pis(files)); added = 0
    for b in recs:
        b = b.decode() if isinstance(b, bytes) else b
        if b in seen: continue
        seen.add(b); n += 1; added += 1
        files[f"property_improvement_{n}.json"] = b.encode()
        files[f"relationship_property_property_improvement_{n}.json"] = J({"from": {"/": "./property.json"}, "to": {"/": f"./property_improvement_{n}.json"}}).encode()
        has.append({"/": f"./relationship_property_property_improvement_{n}.json"})
    files[f"{PI}.json"] = J(root).encode(); return added
def migrate_single(files):
    """old single-permit parcel -> live lexicon: new root names, drop license class + links, drop county_name"""
    f = dict(files)
    if f"{OLD_PI}.json" in f:
        g = json.loads(f.pop(f"{OLD_PI}.json")); drop = set()
        for r in g["relationships"].pop("contractor_has_license", None) or []:
            rf = r["/"][2:]; drop.add(rf); st["single_license_links_dropped"] += 1
            t = json.loads(f[rf]).get("to", {}).get("/", "")[2:]
            if t: drop.add(t)
        for k in list(f):
            if k.startswith("license") or k in drop: f.pop(k, None)
        f[f"{PI}.json"] = J(g).encode()
    if f"{OLD_SEED}.json" in f: f[f"{SEED}.json"] = f.pop(f"{OLD_SEED}.json")
    for k in ("address.json", "unnormalized_address.json"):
        if k in f:
            a = json.loads(f[k])
            if a.pop("county_name", None) is not None: f[k] = J(a).encode()
    return f
everything = lv | set().union(*(s for _, s in mdirs.values()), *(s[3] for s in single), uninc)
for apn in sorted(everything):
    dst = f"{out}/{apn}.zip"
    extra = [n for n, (d, s) in mdirs.items() if apn in s]
    if apn in lv or extra:
        srcs = (["las-vegas"] if apn in lv else []) + extra + (["clark-unincorporated"] if apn in uninc else [])
        if apn in lv and len(srcs) == 1: os.link(f"{LVZ}/{apn}.zip", dst)
        else:
            files = read_zip(f"{LVZ}/{apn}.zip") if apn in lv else read_dir(f"{mdirs[extra[0]][0]}/{apn}")
            for n in (extra if apn in lv else extra[1:]):
                d = f"{mdirs[n][0]}/{apn}"; fl = read_dir(d)
                st["cross_source_appended"] += append(files, [fl[k] for k in sorted(pis(fl), key=lambda x: int(x.split("_")[2][:-5]))])
            if apn in uninc: st["cross_source_appended"] += append(files, uninc[apn])
            write_zip(dst, files)
        st["multi"] += 1; bump("+".join(srcs))
    elif apn in uninc and apn in props and os.path.isdir(f"{T}/clark-unincorporated/group/{apn}"):
        g = read_dir(f"{T}/clark-unincorporated/group/{apn}"); files = {}
        for k in ("parcel.json", "address_has_parcel.json", "property_seed.json", "unnormalized_address.json", "address.json"):
            if k in g: files[k] = g[k]
        for k, v in g.items():
            if k.startswith("bafkrei") and json.loads(v).get("label") == "Seed": files[f"{SEED}.json"] = v
        pr = {k: v for k, v in json.loads(props[apn]).items() if v is not None or k in REQ}
        files["property.json"] = J(pr).encode()
        files[f"{PI}.json"] = J({"label": "Property Improvement", "relationships": {"property_has_property_improvement": []}}).encode()
        append(files, uninc[apn]); files = migrate_single(files); write_zip(dst, files)
        st["multi"] += 1; st["uninc_new_multi"] += 1; bump("clark-unincorporated")
    else:
        hit = next(((n, d, sub) for n, d, sub, s in single if apn in s), None)
        if not hit: continue
        n, d, sub = hit
        write_zip(dst, migrate_single(read_dir(os.path.join(d, apn, sub) if sub else os.path.join(d, apn))))
        st["single"] += 1; bump(f"{n} (single permit, no County property)")
    st["apns"] += 1
for z in os.listdir(out):
    names = zipfile.ZipFile(f"{out}/{z}").namelist(); k = sum(1 for x in names if x.lstrip("./").startswith("property_improvement_") and x.count("_") == 2)
    st["permits_multi" if any(x.lstrip("./") == "property.json" for x in names) else "permits_single"] += k
st["permits"] = st["permits_multi"] + st["permits_single"]
json.dump(st, open(report, "w"), indent=1); print(json.dumps(st))
