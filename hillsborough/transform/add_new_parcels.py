"""Write the 1,662 new parcels (team fl-statewide transform output) into county-v2 as zips, with their
full HCPA allsales history and exemptions (same mapping as county_additions)."""
import json, os, sys, zipfile, collections, glob, gzip
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from county_additions import load_sales, load_exemptions, jurisdiction
H = os.path.abspath(sys.argv[1]); OUT = f"{H}/county-v2"
recs = [json.loads(l) for l in open(f"{H}/raw/new_parcels/transformed.ndjson")]
new = {r["strap"] for r in recs}
f2s = {}
for f in glob.glob(f"{H}/raw/parcel_ids/pages/*.json.gz"):
    for ft in json.loads(gzip.open(f).read())["features"]:
        a = ft["attributes"]
        if (a["STRAP"] or "").strip(): f2s[a["FOLIO"]] = a["STRAP"].strip()
sales, ss = load_sales(H, f2s, new, collections.Counter())
exs, es = load_exemptions(H, new)
st = collections.Counter()
CG = "bafkreia6tjziby3upxmidymud5iusd32urrztslgrudkwysc7ydmxoekuq.json"
for r in recs:
    s, files = r["strap"], r["files"]
    assert not os.path.exists(f"{OUT}/{s}.zip"), s
    root = files[CG]["relationships"]
    link = lambda f: {"/": f"./{f}"}
    n_s = sum(1 for k in files if k.startswith("sales_history_"))
    n_d = sum(1 for k in files if k.startswith("deed_"))
    for sale, deed in sales.get(s, []):
        n_s += 1; sf = f"sales_history_{n_s}.json"; files[sf] = sale
        rf = f"relationship_property_sales_history_{n_s}.json"; files[rf] = {"from": link("property.json"), "to": link(sf)}
        root.setdefault("property_has_sales_history", []).append(link(rf)); st["sales"] += 1
        if deed:
            n_d += 1; df = f"deed_{n_d}.json"; files[df] = deed
            rd = f"relationship_sales_history_{n_s}_deed_{n_d}.json"; files[rd] = {"from": link(sf), "to": link(df)}
            root.setdefault("sales_history_has_deed", []).append(link(rd)); st["deeds"] += 1
    el = exs.get(s, [])
    if el and "tax_1.json" in files:
        files["tax_jurisdiction_1.json"] = jurisdiction(s, el[0][0])
        files["relationship_tax_tax_jurisdiction_1.json"] = {"from": link("tax_1.json"), "to": link("tax_jurisdiction_1.json")}
        root["tax_has_tax_jurisdiction"] = [link("relationship_tax_tax_jurisdiction_1.json")]
        for i, (_, e) in enumerate(el, 1):
            files[f"tax_exemption_{i}.json"] = e
            files[f"relationship_tax_jurisdiction_tax_exemption_{i}.json"] = {"from": link("tax_jurisdiction_1.json"), "to": link(f"tax_exemption_{i}.json")}
            root.setdefault("tax_jurisdiction_has_tax_exemption", []).append(link(f"relationship_tax_jurisdiction_tax_exemption_{i}.json"))
        st["exemptions"] += len(el)
    elif el:
        st["exemptions_no_tax"] += len(el)
    with zipfile.ZipFile(f"{OUT}/{s}.zip", "w", zipfile.ZIP_DEFLATED) as z:
        for name, obj in files.items(): z.writestr(name, json.dumps(obj, ensure_ascii=False))
    st["parcels"] += 1
print(json.dumps({"sales_load": dict(ss), "exemptions_load": dict(es), "written": dict(st)}))
