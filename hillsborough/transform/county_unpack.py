"""Unpack the published Hillsborough County archive into elephant-cli property folders, optionally adding
new sales history and exemption records. Published entities are written from their exact stored JSON.

Usage: county_unpack.py <H> <out_dir> <limit|all> [--add]
"""
import collections, json, os, pickle, sys

H, OUT, LIMIT = os.path.abspath(sys.argv[1]), sys.argv[2], sys.argv[3]
ADD = "--add" in sys.argv
WORKERS = int(next((a.split("=")[1] for a in sys.argv if a.startswith("--workers=")), "1"))
WORKER = int(next((a.split("=")[1] for a in sys.argv if a.startswith("--worker=")), "0"))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

COUNTY_G = "bafkreia6tjziby3upxmidymud5iusd32urrztslgrudkwysc7ydmxoekuq"
SEED_G = "bafkreibhurphpjdq33ysit57jtzmdldgngepsdbsw4vm7esawth2ezgaxu"
ROOT = "baguqeera3z66vtdvkg7fuvos26qsrcf6yshrxrmnlawncgzxstfkaawg26vq"
CAR = f"{H}/published/county-car/county.car"
idx = pickle.load(open(f"{H}/published/county-car/index.pkl", "rb"))
fh = open(CAR, "rb")


def get(c):
    _, o, l = idx[c]
    fh.seek(o)
    return json.loads(fh.read(l))


import zipfile
_zip = {"z": None}


def w(path, obj):
    data = json.dumps(obj, ensure_ascii=False)
    if _zip["z"] is not None and path.startswith(_zip["prefix"]):
        _zip["z"].writestr(path[len(_zip["prefix"]):], data)
        return
    with open(path, "w") as f:
        f.write(data)


additions_sales, additions_ex = {}, {}
stats = collections.Counter()
if ADD:
    import glob, gzip
    import pyarrow.parquet as pq
    from county_additions import load_sales, load_exemptions, jurisdiction
    f2s = {}
    for f in glob.glob(f"{H}/raw/parcel_ids/pages/*.json.gz"):
        for ft in json.loads(gzip.open(f).read())["features"]:
            a = ft["attributes"]
            if (a["STRAP"] or "").strip():
                f2s[a["FOLIO"]] = a["STRAP"].strip()
    pub = set(pq.read_table(f"{H}/published/county/property.parquet", columns=["request_identifier"]).column(0).to_pylist())
    ex = collections.Counter()
    for r in pq.read_table(f"{H}/published/county/sales_history.parquet", columns=["request_identifier", "ownership_transfer_date", "purchase_price_amount"]).to_pylist():
        if r["ownership_transfer_date"]:
            ex[(r["request_identifier"], r["ownership_transfer_date"][:7], float(r["purchase_price_amount"]))] += 1
    additions_sales, ss = load_sales(H, f2s, pub, ex)
    additions_ex, es = load_exemptions(H, pub)
    stats.update({"sales_" + k: v for k, v in ss.items()})
    stats.update({"exemptions_" + k: v for k, v in es.items()})
    print(json.dumps(dict(stats)), file=sys.stderr, flush=True)

os.makedirs(OUT, exist_ok=True)
root = get(ROOT)
n = 0
limit = None if LIMIT == "all" else int(LIMIT)
expected = {}
import zipfile as _zf


def _done(path):
    try:
        with _zf.ZipFile(path) as z:
            return len(z.namelist()) > 0
    except Exception:
        return False


for si, sh in enumerate(root["shards"]):
    if si % WORKERS != WORKER:
        continue
    for p in get(sh["/"])["properties"]:
        if limit is not None and n >= limit:
            break
        g = get(p["data_groups"][COUNTY_G]["/"])
        seed = get(p["data_groups"][SEED_G]["/"])
        ents = g["entities"]
        # name every entity by class, taken from the relationship that points at it
        cls = {}
        for rtype, rel in g["relationships"].items():
            frm, to = rtype.split("_has_", 1)
            for r in (rel if isinstance(rel, list) else [rel]):
                cls.setdefault(r["from"], frm)
                cls.setdefault(r["to"], to)
        prop_cid = next(c for c, k in cls.items() if k == "property")
        strap = ents[prop_cid]["request_identifier"]
        pd = f"{OUT}/{strap}"
        expected[strap] = {"property_cid": p["property_cid"]["/"], "county": p["data_groups"][COUNTY_G]["/"], "seed": p["data_groups"][SEED_G]["/"]}
        if _done(f"{pd}.zip"):
            stats["skipped_already_written"] += 1
            n += 1
            continue
        _zip["z"] = zipfile.ZipFile(f"{pd}.zip", "w", zipfile.ZIP_DEFLATED)
        _zip["prefix"] = pd + "/"
        fname, counts = {}, collections.Counter()
        for c in ents:
            k = cls.get(c, "entity")
            counts[k] += 1
            fname[c] = f"{k}_{counts[k]}.json"
            w(f"{pd}/{fname[c]}", ents[c])
        rels, rc = {}, collections.Counter()

        def rel_file(rtype, frm_file, to_file):
            rc[rtype] += 1
            name = f"relationship_{rtype}_{rc[rtype]}.json"
            w(f"{pd}/{name}", {"from": {"/": f"./{frm_file}"}, "to": {"/": f"./{to_file}"}})
            return {"/": f"./{name}"}

        for rtype, rel in g["relationships"].items():
            if isinstance(rel, list):
                rels[rtype] = [rel_file(rtype, fname[r["from"]], fname[r["to"]]) for r in rel]
            else:
                rels[rtype] = rel_file(rtype, fname[rel["from"]], fname[rel["to"]])
        if ADD:
            for sale, deed in additions_sales.get(strap, []):
                counts["sales_history"] += 1
                sf = f"sales_history_{counts['sales_history']}.json"
                w(f"{pd}/{sf}", sale)
                rels.setdefault("property_has_sales_history", []).append(rel_file("property_has_sales_history", fname[prop_cid], sf))
                stats["written_sales"] += 1
                if deed:
                    counts["deed"] += 1
                    df = f"deed_{counts['deed']}.json"
                    w(f"{pd}/{df}", deed)
                    rels.setdefault("sales_history_has_deed", []).append(rel_file("sales_history_has_deed", sf, df))
                    stats["written_deeds"] += 1
            exl = additions_ex.get(strap, [])
            if exl:
                tax_cids = [c for c, k in cls.items() if k == "tax"]
                if len(tax_cids) != 1:
                    stats["exemptions_skipped_tax_count_" + str(len(tax_cids))] += len(exl)
                else:
                    jf = "tax_jurisdiction_1.json"
                    w(f"{pd}/{jf}", jurisdiction(strap, exl[0][0]))
                    rels.setdefault("tax_has_tax_jurisdiction", []).append(rel_file("tax_has_tax_jurisdiction", fname[tax_cids[0]], jf))
                    for i, (_, e) in enumerate(exl, 1):
                        ef = f"tax_exemption_{i}.json"
                        w(f"{pd}/{ef}", e)
                        rels.setdefault("tax_jurisdiction_has_tax_exemption", []).append(rel_file("tax_jurisdiction_has_tax_exemption", jf, ef))
                    stats["written_exemptions"] += len(exl)
                    stats["written_jurisdictions"] += 1
        w(f"{pd}/{COUNTY_G}.json", {"label": g["label"], "relationships": rels})
        # Seed group: address_has_parcel -> existing address/parcel entities by CID
        srel = get(seed["relationships"]["address_has_parcel"]["/"])
        a_c, p_c = srel["from"]["/"], srel["to"]["/"]
        for c in (a_c, p_c):
            if c not in fname:
                k = "address" if c == a_c else "parcel"
                counts[k] += 1
                fname[c] = f"{k}_{counts[k]}.json"
                w(f"{pd}/{fname[c]}", get(c))
        w(f"{pd}/relationship_address_has_parcel_seed.json", {"from": {"/": f"./{fname[a_c]}"}, "to": {"/": f"./{fname[p_c]}"}})
        w(f"{pd}/{SEED_G}.json", {"label": "Seed", "relationships": {"address_has_parcel": {"/": "./relationship_address_has_parcel_seed.json"}}})
        _zip["z"].close()
        _zip["z"] = None
        expected[strap] = {"property_cid": p["property_cid"]["/"], "county": p["data_groups"][COUNTY_G]["/"], "seed": p["data_groups"][SEED_G]["/"]}
        n += 1
        stats["properties"] += 1
        if n % 50000 == 0:
            print(f"properties {n}", file=sys.stderr, flush=True)
    if limit is not None and n >= limit:
        break
w(f"{OUT}.expected.{WORKER}.json", expected)
w(f"{OUT}.stats.{WORKER}.json", dict(stats))
print(json.dumps(dict(stats)))
