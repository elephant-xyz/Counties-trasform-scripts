#!/usr/bin/env python3
"""County CAR chunks back to property ZIPs (County PR #2b, Atlas 197).

chunk: Turn one chunk of the PR #2 county CAR back into property ZIPs that `elephant-cli hash` turns into the same blocks.

Input: the chunk's blocks (a CAR body: varint section length, CID, bytes, repeated; no header) and the chunk's hash CSV
(property_cid, data-group schema, data-group root). For every property, every data group in CSV order:
  * a packed root ({entities, label, relationships}, elephant-cli src/packed.rs) is unpacked to the linked form:
    each relationship gets from/to links to its entities, the root links to the relationship blocks;
  * a linked root (the Seed) is followed through the CAR;
  * every block becomes a file: the root as <schema cid>.json, any other block as b_<cid>.json, and every link
    {"/": <cid>} becomes {"/": "./b_<cid>.json"} (hash resolves file pointers depth first and canonicalises, so the
    files give the same CIDs back; block JSON is written from json.loads, which keeps every number's exact value).
ZIPs are named <BCAD Property ID>.zip (the seed parcel's parcel_identifier), data/<file> inside, as the merge wrote.
usage: unpack.py chunk <body.bin> <chunk.csv> <out dir> [--ids-out <ids.txt>]

merge: One chunk of #190's county CAR -> property ZIPs with the Clerk deeds merged (County PR #2b).

Every property of the chunk is unpacked as `chunk` does (re-hashes to #190's blocks, proven on chunk 0). A
property with a Clerk output ZIP (<clerk root>/<last3>/<id>.zip) then goes through merge_county.py merge_property, the
vetted Clerk rule (bexar-sources.yaml merge.rule): matching BCAD deeds replaced, unmatched Clerk deeds added, unreached
files pruned. merge_property links the Clerk sales histories from ./property.json; in the unpacked layout the property
is b_<cid>.json, so those links are pointed at it afterwards (file names never change CIDs). A property without Clerk
output is written exactly as unpacked.
usage: unpack.py merge <body.bin> <chunk.csv> <out dir> <report.json> --clerk-root <dir> [--workers N] [--merge-all]
  --merge-all: also run merge_property (with no Clerk ZIP) on properties without one (test: must re-hash unchanged)
"""
import base64, collections, csv, json, mmap, multiprocessing as mp, os, shutil, sys, zipfile

ZIP_TIME = (1980, 1, 1, 0, 0, 0)


def uvarint(b, i):
    n = s = 0
    while True:
        x = b[i]; i += 1
        n |= (x & 0x7F) << s; s += 7
        if x < 0x80:
            return n, i


m = None
index = {}


def load(body):
    """Index the CAR body (cid -> byte range); module globals so forked workers share them."""
    global m
    f = open(body, "rb")
    m = mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ)
    i = 0
    while i < len(m):
        ln, j = uvarint(m, i)
        end = j + ln
        v, k = uvarint(m, j); codec, k = uvarint(m, k); hc, k = uvarint(m, k); hl, k = uvarint(m, k)
        k += hl
        cid = "b" + base64.b32encode(bytes(m[j:k])).decode().lower().rstrip("=")
        index.setdefault(cid, (k, end))
        i = end


def block(cid):
    a, b = index[cid]
    return json.loads(m[a:b])


def is_link(v):
    return isinstance(v, dict) and len(v) == 1 and isinstance(v.get("/"), str)


def to_files(v, files, blocks):
    """Replace every {"/": cid} by a file pointer, adding the linked block (and what it links) to files."""
    if is_link(v):
        c = v["/"]
        name = f"b_{c}.json"
        if name not in files:
            files[name] = None  # cycle guard
            files[name] = to_files(blocks[c] if c in blocks else block(c), files, blocks)
        return {"/": "./" + name}
    if isinstance(v, list):
        return [to_files(x, files, blocks) for x in v]
    if isinstance(v, dict):
        return {k: to_files(x, files, blocks) for k, x in v.items()}
    return v


def unpack(root):
    """packed.rs unpack: (linked root, {cid: block}) for the blocks below it."""
    ents = root.pop("entities")
    blocks = {c: e for c, e in ents.items()}
    rels = root.get("relationships") or {}

    def link(rel):
        rel = dict(rel)
        for end in ("from", "to"):
            if isinstance(rel.get(end), str):
                rel[end] = {"/": rel[end]}
        # the relationship block's CID is only needed as a unique file name; hash recomputes the real one
        key = f"r{len(blocks)}"
        blocks[key] = rel
        return {"/": key}

    for k, v in list(rels.items()):
        if v is None:
            continue
        rels[k] = [link(x) for x in v] if isinstance(v, list) else link(v)
    return root, blocks


def read_csv(csv_path):
    """property_cid -> [(schema, root cid)] in CSV order."""
    props = {}
    with open(csv_path) as fh:
        for r in csv.reader(fh):
            if not r or r[0] in ("property_cid", "propertyCid"):
                continue
            props.setdefault(r[0], []).append((r[1], r[2]))
    return props


def property_files(groups):
    """(BCAD Property ID, {file name: json}) of one property."""
    files = {}
    pid = None
    for schema, root_cid in groups:
        root = block(root_cid)
        if isinstance(root, dict) and "entities" in root:
            root, blocks = unpack(root)
        else:
            blocks = {}
        files[f"{schema}.json"] = to_files(root, files, blocks)
        if pid is None:  # the Seed comes first in the CSV: its parcel names the property
            got = {str(v["parcel_identifier"]) for v in files.values() if isinstance(v, dict) and "parcel_identifier" in v}
            if len(got) != 1:
                raise SystemExit(f"seed parcel ids {got}")
            pid = got.pop()
    if pid is None:
        raise SystemExit("no parcel_identifier")
    return pid, files


def write_zip(path, files):
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        for n in sorted(files):
            z.writestr(zipfile.ZipInfo("data/" + n, ZIP_TIME), json.dumps(files[n], ensure_ascii=False), compress_type=zipfile.ZIP_DEFLATED)


# ---- chunk: was unpack_chunk.py
def cmd_chunk():
    body, csv_path, out = sys.argv[1:4]
    ids_out = sys.argv[sys.argv.index("--ids-out") + 1] if "--ids-out" in sys.argv else None
    load(body)
    props = read_csv(csv_path)
    os.makedirs(out, exist_ok=True)
    ids = []
    for pc, groups in props.items():
        pid, files = property_files(groups)
        write_zip(os.path.join(out, f"{pid}.zip"), files)
        ids.append(pid)
    if len(set(ids)) != len(ids):
        raise SystemExit("two properties share a parcel_identifier")
    if ids_out:
        open(ids_out, "w").write("\n".join(ids) + "\n")
    print(json.dumps({"blocks": len(index), "properties": len(ids)}))


# ---- merge (was unpack_merge.py); U is this module, as `import unpack_chunk as U` was
U = sys.modules[__name__]
MC = None  # merge_county, imported by `merge` (only it needs $BEXAR_CONVERT_DIR)

TMP = "/dev/shm/pr2b/w"


def property_file(d):
    """The property's file: the `from` of the County root's property_has_* relationships."""
    rel = MC._read(os.path.join(d, MC.COUNTY))["relationships"]
    got = set()
    for k, v in rel.items():
        if k.startswith("property_has_") and v is not None:
            for link in MC._links(v):
                got.add(MC._ref(MC._read(os.path.join(d, MC._ref(link)))["from"]))
    if len(got) != 1:
        raise RuntimeError(f"{d}: property files {got}")
    return got.pop()


def merge_clerk(d, clerk_zip, prop):
    """merge_county.py merge_property's Clerk step on an unpacked property, in place. In #190's CAR identical entities
    are one block, so one sales_history file can carry several deeds (BCAD wrote sales_history_1 and _2 with the same
    content). Matching is per deed as in merge_property (instrument number, else volume/book + page; every BCAD deed
    with the key is replaced, as clerk_recount.py counts). A matched deed and its edges go; its sales history goes with
    its edges only when every deed on it is replaced (otherwise an unmatched BCAD deed's sales history stays, as it would
    in BCAD's own layout). Unreached files are pruned afterwards by merge_property itself (proven a no-op on unchanged
    properties). Returns (replaced, added_unmatched, shared_sales_histories)."""
    p = lambda f: os.path.join(d, f)
    root = MC._read(p(MC.COUNTY))
    rel = root["relationships"]
    with zipfile.ZipFile(clerk_zip) as z:
        cfiles = {n[5:]: json.loads(z.read(n)) for n in z.namelist() if n.startswith("data/") and n.endswith(".json")}
    croot = cfiles.pop(MC.COUNTY)["relationships"]
    sh2deeds = collections.defaultdict(set)
    for link in MC._links(rel.get("sales_history_has_deed", [])):
        o = MC._read(p(MC._ref(link)))
        sh2deeds[MC._ref(o["from"])].add(MC._ref(o["to"]))
    bykey = collections.defaultdict(set)
    for sh, deeds in sh2deeds.items():
        for deed in deeds:
            n, vp = MC._deed_key(MC._read(p(deed)))
            if n:
                bykey[("n", n)].add(deed)
            if all(vp):
                bykey[("vp", vp)].add(deed)
    gone_deeds, replaced, unmatched = set(), 0, 0
    for link in MC._links(croot.get("sales_history_has_deed", [])):
        cd = cfiles[MC._ref(cfiles[MC._ref(link)]["to"])]
        n, vp = MC._deed_key(cd)
        hit = (bykey.get(("n", n)) if n else None) or (bykey.get(("vp", vp)) if all(vp) else None)
        if hit:
            gone_deeds |= hit; replaced += 1
        else:
            unmatched += 1
    gone_sh = {sh for sh, deeds in sh2deeds.items() if deeds <= gone_deeds}
    removed = gone_deeds | gone_sh
    for k in list(rel):
        keep = []
        for link in MC._links(rel[k]):
            o = MC._read(p(MC._ref(link)))
            if MC._ref(o["from"]) in removed or MC._ref(o["to"]) in removed:
                continue
            keep.append(link)
        if not keep:  # merge_property keeps an emptied list; the schema wants a missing key, not []
            del rel[k]
        elif isinstance(rel[k], list):
            rel[k] = keep
        else:
            rel[k] = keep[0]
    pre = lambda f: "clerk_" + f
    for f, o in cfiles.items():
        if set(o) == {"from", "to"}:
            o = {"from": {"/": "./" + pre(MC._ref(o["from"]))}, "to": {"/": "./" + pre(MC._ref(o["to"]))}}
        MC._write(p(pre(f)), o)
    for k, v in croot.items():
        rel[k] = MC._links(rel.get(k, [])) + [{"/": "./" + pre(MC._ref(x))} for x in MC._links(v)]
    for i, link in enumerate(MC._links(croot.get("sales_history_has_deed", [])), 1):
        sh = MC._ref(cfiles[MC._ref(link)]["from"])
        f = f"clerk_relationship_property_has_sales_history_{i}.json"
        MC._write(p(f), {"from": {"/": "./" + prop}, "to": {"/": "./" + pre(sh)}})
        rel["property_has_sales_history"] = MC._links(rel.get("property_has_sales_history", [])) + [{"/": "./" + f}]
    MC._write(p(MC.COUNTY), root)
    shared = sum(1 for deeds in sh2deeds.values() if len(deeds) > 1)
    return replaced, unmatched, shared


def one(job):
    pc, groups, clerk_root, merge_all = job
    pid, files = U.property_files(groups)
    cz = os.path.join(clerk_root, pid[-3:].rjust(3, "0"), pid + ".zip")
    cz = cz if os.path.exists(cz) else None
    rep = None
    if cz or merge_all:
        src, dst = f"{TMP}/{pid}.in", f"{TMP}/{pid}.out"
        shutil.rmtree(src, ignore_errors=True)
        os.makedirs(src)
        for n, o in files.items():
            MC._write(os.path.join(src, n), o)
        replaced = unmatched = shared = 0
        if cz:
            replaced, unmatched, shared = merge_clerk(src, cz, property_file(src))
        pr = MC.merge_property(src, dst, None)  # prune only
        files = {n: MC._read(os.path.join(dst, n)) for n in os.listdir(dst)}
        shutil.rmtree(src); shutil.rmtree(dst)
        rep = {"clerk": bool(cz), "replaced": replaced, "added_unmatched": unmatched, "shared": shared,
               "pruned": sum(pr["pruned"].values())}
    U.write_zip(os.path.join(OUT, f"{pid}.zip"), files)
    return pid, rep


# ---- merge: was unpack_merge.py
def cmd_merge():
    global OUT
    global MC
    sys.path.insert(0, os.path.expandvars("$BEXAR_CONVERT_DIR/vendor/merge"))
    import merge_county as MC
    body, csv_path, OUT, rep_path = sys.argv[1:5]
    a = sys.argv
    clerk_root = a[a.index("--clerk-root") + 1]
    workers = int(a[a.index("--workers") + 1]) if "--workers" in a else 16
    merge_all = "--merge-all" in a
    U.load(body)
    props = U.read_csv(csv_path)
    os.makedirs(OUT, exist_ok=True)
    os.makedirs(TMP, exist_ok=True)
    jobs = [(pc, g, clerk_root, merge_all) for pc, g in props.items()]
    st = collections.Counter()
    ids = []
    with mp.get_context("fork").Pool(workers) as pool:
        for pid, r in pool.imap_unordered(one, jobs, chunksize=64):
            ids.append(pid)
            if r and r["clerk"]:
                st["clerk_properties"] += 1
                st["clerk_deeds_replaced"] += r["replaced"]
                st["clerk_deeds_added_unmatched"] += r["added_unmatched"]
                st["properties_with_shared_sales_history"] += r["shared"] > 0
                st["files_pruned"] += r["pruned"]
    if len(set(ids)) != len(ids):
        raise SystemExit("two properties share a parcel_identifier")
    out = {"blocks": len(U.index), "properties": len(ids), **st, "ids": sorted(ids)}
    json.dump(out, open(rep_path, "w"))
    print(json.dumps({k: v for k, v in out.items() if k != "ids"}))


COMMANDS = {"chunk": cmd_chunk, "merge": cmd_merge}

if __name__ == "__main__":
    if len(sys.argv) < 2 or sys.argv[1] not in COMMANDS:
        print(__doc__.strip(), file=sys.stdout if sys.argv[1:2] in (["-h"], ["--help"]) else sys.stderr)
        sys.exit(0 if sys.argv[1:2] in (["-h"], ["--help"]) else 2)
    COMMANDS[sys.argv.pop(1)]()
