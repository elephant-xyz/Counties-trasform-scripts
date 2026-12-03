#!/usr/bin/env python3
"""Move linked Clark permit input to the live lexicon (2026-11-30 schemas).
Property_Improvement bafkreiajy3... -> bafkreicyzy... : contractor_has_license and the license class are gone.
Seed bafkreie6gaath3... -> bafkreibhurph...
Input files are hard links to the transforms: never write through them; unlink + write new files only.
usage: clark-migrate-schema.py <input_dir> [report.json]"""
import json, os, sys
OLD_G, NEW_G = "bafkreiajy3hvb7xmyxmgfh64ts4drkwqq6dix2qgc5325tkzl652vhvrlq", "bafkreicyzywzwhmguojpi2otgrwsyi37le3u4lnavljbxu76cnrudxaxfu"
OLD_S, NEW_S = "bafkreie6gaath3j4a74vq3hrdmsye52lx5tcbgb4tebzggiu7pmpbabpoa", "bafkreibhurphpjdq33ysit57jtzmdldgngepsdbsw4vm7esawth2ezgaxu"
root = sys.argv[1]; st = {"dirs": 0, "license_links_dropped": 0, "license_files_dropped": 0, "already": 0}
def ref(x): return x["/"][2:] if isinstance(x, dict) else None
for d in sorted(os.listdir(root)):
    p = os.path.join(root, d)
    if not os.path.isdir(p): continue
    st["dirs"] += 1
    og, ng = os.path.join(p, OLD_G + ".json"), os.path.join(p, NEW_G + ".json")
    if not os.path.exists(og): st["already"] += 1; continue
    g = json.load(open(og)); rel = g.get("relationships", {})
    drop = set()
    for r in rel.pop("contractor_has_license", None) or []:
        f = ref(r); drop.add(f); st["license_links_dropped"] += 1
        to = json.load(open(os.path.join(p, f))).get("to"); t = ref(to)
        if t: drop.add(t)
    # any license class file left over
    for f in os.listdir(p):
        if f.startswith("license") and f.endswith(".json"): drop.add(f)
    for f in drop:
        fp = os.path.join(p, f)
        if os.path.exists(fp): os.unlink(fp); st["license_files_dropped"] += f.startswith("license")
    tmp = ng + ".tmp"; json.dump(g, open(tmp, "w"), separators=(",", ":")); os.replace(tmp, ng); os.unlink(og)
    # live manifest (2026-11-30) address class has no "Clark" in county_name; the field is optional
    for af in [f for f in os.listdir(p) if f in ("address.json", "unnormalized_address.json")]:
        fp = os.path.join(p, af); a = json.load(open(fp))
        if a.pop("county_name", None) is not None:
            st["county_name_dropped"] = st.get("county_name_dropped", 0) + 1
            os.unlink(fp); json.dump(a, open(fp, "w"), separators=(",", ":"))
    os_, ns = os.path.join(p, OLD_S + ".json"), os.path.join(p, NEW_S + ".json")
    if os.path.exists(os_):
        data = open(os_, "rb").read(); os.unlink(os_); open(ns, "wb").write(data)
print(json.dumps(st))
if len(sys.argv) > 2: json.dump(st, open(sys.argv[2], "w"))
