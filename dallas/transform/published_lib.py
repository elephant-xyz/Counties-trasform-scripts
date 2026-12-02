"""Read published Atlas blocks for Dallas and turn a property back into the
per-property output contract (relative-path links), so published records are
reused byte-for-byte instead of re-captured."""
import json, os, time, urllib.request

WD = os.environ["DALLAS_WORKDIR"]
GW = "https://ipfs.filebase.io/ipfs/"
CACHE = os.path.join(WD, "published", "blocks")
SCHEMAS = os.path.join(WD, "published", "schemas")
os.makedirs(CACHE, exist_ok=True); os.makedirs(SCHEMAS, exist_ok=True)
MANIFEST = json.load(open(os.path.join(WD, "published", "manifest.json")))
CID2NAME = {v["ipfsCid"]: k for k, v in MANIFEST.items()}
SEED_SCHEMA = MANIFEST["Seed"]["ipfsCid"]
COUNTY_SCHEMA = MANIFEST["County"]["ipfsCid"]
PI_SCHEMA = MANIFEST["Property_Improvement"]["ipfsCid"]


def _get(url, path):
    if os.path.exists(path):
        return json.load(open(path))
    for attempt in range(5):
        try:
            with urllib.request.urlopen(url, timeout=120) as r:
                data = r.read()
            open(path, "wb").write(data)
            return json.loads(data)
        except Exception:
            time.sleep(2 * (attempt + 1))
    raise RuntimeError("fetch failed " + url)


def block(cid):
    return _get(GW + cid + "?format=dag-json", os.path.join(CACHE, cid + ".json"))


def schema(cid):
    return _get(GW + cid, os.path.join(SCHEMAS, cid + ".json"))


def rel_classes(group_schema_cid, key):
    """(from_class, to_class) for relationship key of a data group schema."""
    gs = schema(group_schema_cid)
    p = gs["properties"]["relationships"]["properties"][key]
    rcid = p.get("cid") or p["items"]["cid"]
    rs = schema(rcid)
    out = []
    for side in ("from", "to"):
        c = rs["properties"][side]["cid"]
        out.append(CID2NAME[c])
    return tuple(out), ("items" in p)


def _link(x):
    return x["/"] if isinstance(x, dict) and "/" in x else x


class Writer:
    """Collects entity files keyed by CID so shared entities are one file."""

    def __init__(self):
        self.files = {}      # filename -> obj
        self.cid2file = {}
        self.counter = {}

    def entity(self, cls, obj, cid=None):
        if cid and cid in self.cid2file:
            return self.cid2file[cid]
        n = self.counter.get(cls, 0) + 1
        self.counter[cls] = n
        name = f"{cls}_{n}.json"
        self.files[name] = obj
        if cid:
            self.cid2file[cid] = name
        return name

    def rel(self, key, frm, to, idx):
        name = f"relationship_{key}_{idx}.json"
        self.files[name] = {"from": {"/": "./" + frm}, "to": {"/": "./" + to}}
        return name

    def write(self, outdir):
        d = outdir
        os.makedirs(d, exist_ok=True)
        for name, obj in self.files.items():
            with open(os.path.join(d, name), "w") as f:
                json.dump(obj, f, ensure_ascii=False, sort_keys=True)


def unpack_packed(w, group_schema_cid, packed):
    """Packed data-group block -> relationships map of file links in writer w."""
    ents = packed["entities"]
    rels = {}
    for key, val in packed["relationships"].items():
        (fc, tc), is_array = rel_classes(group_schema_cid, key)
        items = val if isinstance(val, list) else [val]
        names = []
        for i, it in enumerate(items):
            f = w.entity(fc, ents[_link(it["from"])], _link(it["from"]))
            t = w.entity(tc, ents[_link(it["to"])], _link(it["to"]))
            names.append({"/": "./" + w.rel(key, f, t, i)})
        rels[key] = names if is_array else names[0]
    return rels


def unpack_linked(w, group_schema_cid, root):
    """Linked data-group root -> relationships map (fetching each block)."""
    rels = {}
    for key, val in root["relationships"].items():
        (fc, tc), is_array = rel_classes(group_schema_cid, key)
        items = val if isinstance(val, list) else [val]
        names = []
        for i, link in enumerate(items):
            r = block(_link(link))
            fcid, tcid = _link(r["from"]), _link(r["to"])
            f = w.entity(fc, block(fcid), fcid)
            t = w.entity(tc, block(tcid), tcid)
            names.append({"/": "./" + w.rel(key, f, t, i)})
        rels[key] = names if is_array else names[0]
    return rels


def unpack_group(w, group_schema_cid, root_cid):
    b = block(root_cid)
    if "entities" in b:
        return b["label"], unpack_packed(w, group_schema_cid, b)
    return b["label"], unpack_linked(w, group_schema_cid, b)
