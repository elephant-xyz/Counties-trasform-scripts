#!/usr/bin/env python3
"""Clark NV publish input, all permit sources, every permit per parcel. One <apn>.zip per parcel.
  multi (County property + property_has_property_improvement), first source gives seed + property:
    las-vegas-v3, henderson-multi, north-las-vegas-multi (zips); mesquite-multi, boulder-city-multi (dirs)
  appended record lists ({apn, records} ndjson): CLARKCO multi.ndjson, address-links/<city>.ndjson
    (exact unique situs matches; basis kept in the ledgers). A parcel only in these gets a new dir
    from its CLARKCO seed when it has one; otherwise it is skipped and counted.
  single-permit fallback (no County property): las-vegas-v2, mesquite-nocontractor, boulder-city, CLARKCO group
Root files are renamed to the live Property_Improvement / Seed CIDs given on the command line; license
class and county_name dropped from single-permit fallbacks; identical permit records deduplicated per parcel.
usage: clark-publish-merge-all.py <out_dir> <report.json> <pi_cid> <seed_cid>"""
import json, os, sys, zipfile
T = os.path.expanduser("~/oracle-runtime/data/transforms/clark/full-20261128-permits")
out, report, PI, SEED = sys.argv[1:5]
KNOWN_PI = {"bafkreiajy3hvb7xmyxmgfh64ts4drkwqq6dix2qgc5325tkzl652vhvrlq", "bafkreicyzywzwhmguojpi2otgrwsyi37le3u4lnavljbxu76cnrudxaxfu", PI}
REQ = {"source_http_request", "request_identifier", "parcel_identifier", "property_legal_description_text", "property_type"}
MULTI = [("las-vegas", f"{T}/las-vegas-v3"), ("henderson", f"{T}/henderson-multi"), ("north-las-vegas", f"{T}/north-las-vegas-multi"),
         ("mesquite", f"{T}/mesquite-multi"), ("boulder-city", f"{T}/boulder-city-multi")]
APPEND = [("clark-unincorporated", f"{T}/clark-unincorporated/multi.ndjson")] + \
         [(f"address-link:{c}", f"{T}/address-links/{c}.ndjson") for c in ("las-vegas", "henderson", "north-las-vegas")] + \
         [(f"xapo-link:{c}", f"{T}/address-links-xapo/{c}.ndjson") for c in ("las-vegas", "henderson", "north-las-vegas")]
SINGLE = [("las-vegas", f"{T}/las-vegas-v2", ""), ("mesquite", f"{T}/mesquite-nocontractor", "property/data"),
          ("boulder-city", f"{T}/boulder-city", "property/data"), ("clark-unincorporated", f"{T}/clark-unincorporated/group", "")]
os.makedirs(out)
J = lambda o: json.dumps(o, separators=(",", ":"))
def members(d):
    if not os.path.isdir(d): return {}
    m = {}
    for x in os.listdir(d):
        a = x[:-4] if x.endswith(".zip") else x
        if len(a) == 11 and a.isdigit(): m[a] = os.path.join(d, x)
    return m
multi = [(n, members(d)) for n, d in MULTI]
single = [(n, d, sub, members(d)) for n, d, sub in SINGLE]
appends = []
for n, p in APPEND:
    recs = {}
    if os.path.exists(p):
        for line in open(p):
            if line.strip():
                r = json.loads(line); recs.setdefault(r["apn"], []).extend(J(x) if not isinstance(x, str) else x for x in r["records"])
    appends.append((n, recs))
def read_any(p):
    if p.endswith(".zip"):
        with zipfile.ZipFile(p) as z: return {k.lstrip("./"): z.read(k) for k in z.namelist() if k.endswith(".json")}
    return {f: open(os.path.join(p, f), "rb").read() for f in os.listdir(p) if f.endswith(".json")}
def write_zip(p, files):
    with zipfile.ZipFile(p + ".tmp", "w", zipfile.ZIP_DEFLATED) as z:
        for n in sorted(files): z.writestr(zipfile.ZipInfo(n, (1980, 1, 1, 0, 0, 0)), files[n], zipfile.ZIP_DEFLATED)
    os.replace(p + ".tmp", p)
def label(b):
    try: return json.loads(b).get("label")
    except Exception: return None
def normalize_roots(f):
    for k in [k for k in f if k.startswith("bafkrei")]:
        lb = label(f[k])
        if lb == "Seed" and k != f"{SEED}.json": f[f"{SEED}.json"] = f.pop(k)
        elif lb == "Property Improvement" and k != f"{PI}.json": f[f"{PI}.json"] = f.pop(k)
    return f
def pis(f): return [k for k in f if k.startswith("property_improvement_") and k.count("_") == 2]
def append(f, recs):
    root = json.loads(f[f"{PI}.json"]); has = root["relationships"].setdefault("property_has_property_improvement", [])
    seen = {f[k].decode() for k in pis(f)}; n = max([int(k.split("_")[2][:-5]) for k in pis(f)] or [0]); added = 0
    for b in recs:
        b = b.decode() if isinstance(b, bytes) else b
        if b in seen: continue
        seen.add(b); n += 1; added += 1
        f[f"property_improvement_{n}.json"] = b.encode()
        f[f"relationship_property_property_improvement_{n}.json"] = J({"from": {"/": "./property.json"}, "to": {"/": f"./property_improvement_{n}.json"}}).encode()
        has.append({"/": f"./relationship_property_property_improvement_{n}.json"})
    f[f"{PI}.json"] = J(root).encode(); return added
def migrate_single(f):
    f = normalize_roots(dict(f)); g = json.loads(f[f"{PI}.json"]); drop = set()
    for r in g["relationships"].pop("contractor_has_license", None) or []:
        rf = r["/"][2:]; drop.add(rf)
        t = json.loads(f[rf]).get("to", {}).get("/", "")[2:]
        if t: drop.add(t)
    for k in list(f):
        if k.startswith("license") or k in drop: f.pop(k, None)
    f[f"{PI}.json"] = J(g).encode()
    for k in ("address.json", "unnormalized_address.json"):
        if k in f:
            a = json.loads(f[k])
            if a.pop("county_name", None) is not None: f[k] = J(a).encode()
    return f
need_prop = set().union(*(set(r) for _, r in appends))
props = {}
for line in open(f"{T}/som-county-property/property.ndjson"):
    i = line.index('"parcel_identifier":"') + 21; a = line[i:i + 11]
    if a in need_prop: props[a] = line
somseed = {}
for line in open(f"{T}/som-county-property/seed.ndjson"):
    if line[8:19] in need_prop: somseed[line[8:19]] = line
st = {"apns": 0, "multi": 0, "single": 0, "permits_multi": 0, "permits_single": 0, "appended": {}, "append_only_new_dirs": 0,
      "append_skipped_no_seed": 0, "by_first_source": {}}
everything = set().union(*(set(m) for _, m in multi), *(set(s[3]) for s in single), need_prop)
for apn in sorted(everything):
    dst = f"{out}/{apn}.zip"; src = [(n, m[apn]) for n, m in multi if apn in m]
    if src:
        f = normalize_roots(read_any(src[0][1]))
        for n, p in src[1:]:
            o = read_any(p); st["appended"][n] = st["appended"].get(n, 0) + append(f, [o[k] for k in sorted(pis(o), key=lambda x: int(x.split("_")[2][:-5]))])
        first = src[0][0]
    elif apn in props:
        seed_dir = next((s[3][apn] for s in single if apn in s[3] and s[0] == "clark-unincorporated"), None) or \
                   next((s[3][apn] for s in single if apn in s[3]), None)
        if seed_dir:
            sub = next(s[2] for s in single if apn in s[3] and s[3][apn] == seed_dir)
            g = migrate_single(read_any(os.path.join(seed_dir, sub) if sub else seed_dir)); f = {}
            for k in ("parcel.json", "address_has_parcel.json", "property_seed.json", "unnormalized_address.json", "address.json", f"{SEED}.json"):
                if k in g: f[k] = g[k]
        else:  # County group's own parcel + address records (copied unchanged) as the seed
            sd = somseed.get(apn)
            if not sd: st["append_skipped_no_seed"] += 1; continue
            sd = json.loads(sd); st["append_county_seed"] = st.get("append_county_seed", 0) + 1
            f = {"parcel.json": J(sd["parcel"]).encode(), "address.json": J(sd["address"]).encode(),
                 "address_has_parcel.json": J({"from": {"/": "./address.json"}, "to": {"/": "./parcel.json"}}).encode(),
                 f"{SEED}.json": J({"label": "Seed", "relationships": {"address_has_parcel": {"/": "./address_has_parcel.json"}}}).encode()}
        f["property.json"] = J({k: v for k, v in json.loads(props[apn]).items() if v is not None or k in REQ}).encode()
        f[f"{PI}.json"] = J({"label": "Property Improvement", "relationships": {"property_has_property_improvement": []}}).encode()
        st["append_only_new_dirs"] += 1; first = "appended-only"
    else:
        hit = next(((n, p, sub) for n, d, sub, m in single for p in [m.get(apn)] if p), None)
        if not hit: continue
        n, p, sub = hit
        write_zip(dst, migrate_single(read_any(os.path.join(p, sub) if sub else p)))
        st["single"] += 1; st["apns"] += 1; st["by_first_source"][f"{n} (single)"] = st["by_first_source"].get(f"{n} (single)", 0) + 1
        continue
    for n, recs in appends:
        if apn in recs: st["appended"][n] = st["appended"].get(n, 0) + append(f, recs[apn])
    if not pis(f): continue
    write_zip(dst, f); st["multi"] += 1; st["apns"] += 1
    st["by_first_source"][first] = st["by_first_source"].get(first, 0) + 1
for z in os.listdir(out):
    names = [x.lstrip("./") for x in zipfile.ZipFile(f"{out}/{z}").namelist()]
    k = sum(1 for x in names if x.startswith("property_improvement_") and x.count("_") == 2)
    st["permits_multi" if "property.json" in names else "permits_single"] += k
st["permits"] = st["permits_multi"] + st["permits_single"]
json.dump(st, open(report, "w"), indent=1); print(json.dumps(st))
