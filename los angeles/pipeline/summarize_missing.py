"""What the parcels left out of the November seed are: status, type, situs address. Reads only files on disk."""
import glob, gzip, json, os, collections as C
H = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
st, ty, adr, use = C.Counter(), C.Counter(), C.Counter(), C.Counter(); seen = set(); other = C.Counter()
for f in sorted(glob.glob(H + "/parcel-detail/part-*.ndjson.gz")):
    for l in gzip.open(f, "rt"):
        r = json.loads(l)
        if r["ain"] in seen: continue
        seen.add(r["ain"])
        try: p = json.loads(r["body"]).get("Parcel") if r.get("body") else None
        except ValueError: p = None
        if not p: other[str(r.get("error") or r.get("status") or (r.get("body") or "")[:60])] += 1; continue
        a = bool((p.get("SitusStreet") or "").strip())
        st[p["ParcelStatus"]] += 1; ty[(p["ParcelStatus"], p["ParcelType"], "addr" if a else "no addr")] += 1
        use[(p["UseType"], "addr" if a else "no addr")] += p["ParcelStatus"] == "ACTIVE"
print(len(seen), st, other.most_common(6))
for k, v in ty.most_common(16): print(v, k)
print("active by use"); [print(v, k) for k, v in use.most_common(12)]
