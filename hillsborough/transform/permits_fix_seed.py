"""Overwrite property.json, parcel.json and address.json in every permits folder with the exact
published County-archive records (seed address/parcel blocks and the County property entity)."""
import json, os, pickle, sys, collections
H = os.path.abspath(sys.argv[1]); OUT = f"{H}/full/output"
COUNTY_G = "bafkreia6tjziby3upxmidymud5iusd32urrztslgrudkwysc7ydmxoekuq"
SEED_G = "bafkreibhurphpjdq33ysit57jtzmdldgngepsdbsw4vm7esawth2ezgaxu"
idx = pickle.load(open(f"{H}/published/county-car/index.pkl", "rb")); fh = open(f"{H}/published/county-car/county.car", "rb")
def get(c):
    _, o, l = idx[c]; fh.seek(o); return json.loads(fh.read(l))
def w(p, o):
    with open(p, "w") as f: json.dump(o, f, ensure_ascii=False)
folders = set(os.listdir(OUT)); st = collections.Counter()
root = get("baguqeera3z66vtdvkg7fuvos26qsrcf6yshrxrmnlawncgzxstfkaawg26vq")
for sh in root["shards"]:
    for p in get(sh["/"])["properties"]:
        seed = get(p["data_groups"][SEED_G]["/"])
        rel = get(seed["relationships"]["address_has_parcel"]["/"])
        addr, parcel = get(rel["from"]["/"]), get(rel["to"]["/"])
        strap = parcel["request_identifier"]
        if strap not in folders: continue
        g = get(p["data_groups"][COUNTY_G]["/"])
        pc = g["relationships"]["property_has_address"]["from"] if isinstance(g["relationships"]["property_has_address"], dict) else g["relationships"]["property_has_address"][0]["from"]
        prop = g["entities"][pc]
        assert prop["request_identifier"] == strap
        d = f"{OUT}/{strap}"
        w(f"{d}/property.json", prop); w(f"{d}/parcel.json", parcel); w(f"{d}/address.json", addr)
        st["fixed"] += 1
st["folders"] = len(folders); print(json.dumps(dict(st)))
