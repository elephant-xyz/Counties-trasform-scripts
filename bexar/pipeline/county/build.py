"""County table and gap-fill builds: merge per-chunk export-tables (Atlas 197) and the Atlas 215 gap fill steps.
usage: build.py <subcommand> <args>"""
import sys


# ---- merge-tables: was merge_tables.py
def cmd_merge_tables():
    """Merge per-chunk `export-tables` outputs (chunk CARs over contiguous ranges of the county's property order) into one
export laid out as a single `export-tables` run on the whole county CAR would lay it out (elephant-cli 94db3af,
src/tables.rs):
  rows       chunk 0's rows, then chunk 1's, ... per table: the single run's rows in its order (each chunk export walks
             its properties in the county order; `seen` dedup is checked county-wide after the merge, see below)
  parts      the CLI's rule: a row of estimated size s (8 + per cell: UTF-16 length of text, else 8) seals the open part
             first when held > 0 and held + s > cap, held = bytes written to the open part + pending estimate
  row groups after each property, when the pending estimate over all tables reaches 64 MiB, every table writes its
             pending rows as one row group (and at each seal)
  file       zstd level 3, the CLI's columns (OPTIONAL; text UTF8), key-value metadata elephant.county_root,
             elephant.manifest_url, elephant.part_size_bytes, elephant.table, elephant.part; no ARROW:schema
  tables.car the CountyTables document as the CLI writes it (compact JSON, sorted keys), dag-json CID, CARv1
Not reproduced: the Parquet writer itself (pyarrow, not parquet-rs; created_by differs), so the bytes, and with them a part boundary near
the cap, can differ from the CLI's. After writing, every table's key column (cid / relationship_cid) must be distinct
(the CLI exports each block once county-wide).
usage: build.py merge-tables <county root> <out dir> <cap bytes> [--consume] <chunk export dir>...
"""
    import bisect, hashlib, itertools, json, os, sys
    import pyarrow as pa, pyarrow.compute as pc, pyarrow.parquet as pq

    DRAIN = 64 << 20
    MANIFEST = "https://lexicon.elephant.xyz/api/manifest"
    args = sys.argv[1:]
    consume = "--consume" in args
    args = [a for a in args if a != "--consume"]
    ROOT, OUT, CAP, CHUNKS = args[0], args[1], int(args[2]), args[3:]

    # ---- CIDs
    B32 = "abcdefghijklmnopqrstuvwxyz234567"


    def b32(b):
        bits = "".join(f"{x:08b}" for x in b)
        bits += "0" * (-len(bits) % 5)
        return "".join(B32[int(bits[i:i + 5], 2)] for i in range(0, len(bits), 5))


    def uv(n):
        o = bytearray()
        while True:
            b = n & 0x7F; n >>= 7
            o.append(b | (0x80 if n else 0))
            if not n:
                return bytes(o)


    def cid_bytes(code, data):
        return b"\x01" + uv(code) + b"\x12\x20" + hashlib.sha256(data).digest()


    def cid_text(cb):
        return "b" + b32(cb)


    def field(key, b):
        return bytes([key]) + uv(len(b)) + b


    def unixfs_cid(path):
        """Kubo `add --cid-version=1 --raw-leaves` (Atlas scripts/unixfs.mjs): 262,144-byte raw leaves, dag-pb layers of 174."""
        nodes = []
        with open(path, "rb") as f:
            while True:
                c = f.read(262144)
                if not c and nodes:
                    break
                nodes.append((cid_bytes(0x55, c), len(c), len(c)))
                if len(c) < 262144:
                    break
        while len(nodes) > 1:
            nxt = []
            for i in range(0, len(nodes), 174):
                ch = nodes[i:i + 174]
                fb = sum(c[1] for c in ch)
                data = bytes([0x08, 2, 0x18]) + uv(fb) + b"".join(b"\x20" + uv(c[1]) for c in ch)
                links = b"".join(field(0x12, field(0x0A, c[0]) + field(0x12, b"") + b"\x18" + uv(c[2])) for c in ch)
                blk = links + field(0x0A, data)
                nxt.append((cid_bytes(0x70, blk), fb, len(blk) + sum(c[2] for c in ch)))
            nodes = nxt
        return cid_text(nodes[0][0])


    # ---- the CLI's writer
    class Sink:
        def __init__(self, path):
            self.f = open(path, "wb"); self.n = 0

        def write(self, b):
            self.f.write(b); self.n += len(b)

        def flush(self):
            self.f.flush()

        def close(self):
            self.f.close()

        @property
        def closed(self):
            return self.f.closed


    class Writer:
        def __init__(self, name, schema):
            self.name, self.schema = name, schema.remove_metadata()
            self.slices, self.pending, self.open, self.parts, self.total = [], 0, None, [], 0

        def held(self):
            return (self.open[1].n if self.open else 0) + self.pending

        def push(self, tbl, S, a, b):
            """Rows a..b-1 of tbl (S: prefix sums of their sizes), sealing where the CLI would."""
            self.total += b - a
            while a < b:
                h = self.held()
                if h + S[b] - S[a] <= CAP or (h == 0 and b - a == 1):
                    self.slices.append((tbl, a, b)); self.pending += S[b] - S[a]; return
                # first row i whose push would seal: held_i > 0 and held_i + s_i > cap, held_i = h + S[i] - S[a]
                i = bisect.bisect_right(S, CAP - h + S[a], a + 1, b + 1) - 1  # S[i+1] - S[a] + h > cap
                if h + S[i] - S[a] == 0:  # held 0: the first row of an empty part never seals; push it and go on
                    self.slices.append((tbl, a, a + 1)); self.pending += S[a + 1] - S[a]; a += 1
                    continue
                if i > a:
                    self.slices.append((tbl, a, i)); self.pending += S[i] - S[a]
                self.seal()
                a = i
                if a < b:  # pushed after the seal (held 0), so never seals itself
                    self.slices.append((tbl, a, a + 1)); self.pending += S[a + 1] - S[a]; a += 1

        def flush(self):
            if not self.slices:
                return
            if not self.open:
                d = os.path.join(OUT, self.name); os.makedirs(d, exist_ok=True)
                path = os.path.join(d, f"part-{len(self.parts):05d}.parquet")
                sink = Sink(path)
                meta = {"elephant.county_root": ROOT, "elephant.manifest_url": MANIFEST, "elephant.part_size_bytes": str(CAP),
                        "elephant.table": self.name, "elephant.part": str(len(self.parts))}
                w = pq.ParquetWriter(sink, self.schema, compression="zstd", compression_level=3,
                                     store_schema=False, write_page_index=False)
                w.add_key_value_metadata(meta)  # the CLI's keys in its order; no ARROW:schema
                self.open = [path, sink, w, 0]
            t = pa.concat_tables([tbl.slice(a, b - a) for tbl, a, b in self.slices]).cast(self.schema)
            self.open[2].write_table(t, row_group_size=max(1, t.num_rows))
            self.open[3] += t.num_rows
            self.slices, self.pending = [], 0

        def seal(self):
            self.flush()
            if not self.open:
                return
            path, sink, w, rows = self.open
            w.close(); sink.close()
            self.parts.append({"path": path, "rows": rows, "bytes": os.path.getsize(path)})
            self.open = None


    def sizes(t):
        tot = pa.array([8] * t.num_rows, pa.int64())
        for col, f in zip(t.columns, t.schema):
            if pa.types.is_string(f.type) or pa.types.is_large_string(f.type):
                n = pc.add(pc.utf8_length(col), pc.count_substring_regex(col, pattern="[\\x{10000}-\\x{10FFFF}]"))
                tot = pc.add(tot, pc.fill_null(pc.cast(n, pa.int64()), 8))
            else:
                tot = pc.add(tot, 8)
        return [0] + list(itertools.accumulate(tot.to_pylist()))


    os.makedirs(OUT, exist_ok=True)
    writers, order = {}, []
    for d in CHUNKS:
        names = sorted(n for n in os.listdir(d) if os.path.isdir(os.path.join(d, n)))
        files = {n: sorted(os.path.join(d, n, f) for f in os.listdir(os.path.join(d, n))) for n in names}
        tabs = {n: pa.concat_tables([pq.read_table(f) for f in fs]) for n, fs in files.items()}
        props = tabs["properties"].column("property_cid").to_pylist()
        pos = {p: i for i, p in enumerate(props)}
        runs, S = {}, {}
        for n, t in tabs.items():
            S[n] = sizes(t)
            if n == "properties":
                o = list(range(t.num_rows))
            else:
                o = [pos[p] for p in t.column("property_cid").to_pylist()]
            if any(o[i] > o[i + 1] for i in range(len(o) - 1)):
                raise SystemExit(f"{d}/{n}: rows not in property order")
            # run boundaries per property: start index of each property's rows
            runs[n] = (o, 0)
            if n not in writers:
                writers[n] = Writer(n, t.schema)
            elif writers[n].schema != t.schema.remove_metadata():
                raise SystemExit(f"{d}/{n}: schema differs from the earlier chunks'")
        # The CLI's push order within a property: properties row first, then the rest; a writer is created at its first
        # push. Within a property, each writer's seals depend only on its own rows; the drain is checked per property.
        active = list(tabs)
        ptr = {n: 0 for n in active}
        for p in range(len(props)):
            for n in active:
                o, _ = runs[n]
                a = ptr[n]
                if a < len(o) and o[a] == p:
                    b = bisect.bisect_right(o, p, a)
                    writers[n].push(tabs[n], S[n], a, b)
                    ptr[n] = b
            if sum(w.pending for w in writers.values()) >= DRAIN:
                for w in writers.values():
                    w.flush()
        for n in active:
            if ptr[n] != tabs[n].num_rows:
                raise SystemExit(f"{d}/{n}: {tabs[n].num_rows - ptr[n]} rows not placed")
        del tabs, runs, S
        if consume:
            for fs in files.values():
                for f in fs:
                    os.remove(f)
        print(json.dumps({"chunk": d, "properties": len(props)}), flush=True)
    for w in writers.values():
        w.seal()

    # ---- each block once county-wide
    for n, w in writers.items():
        key = next((k for k in ("relationship_cid", "cid") if k in w.schema.names), None)
        if key:
            col = pa.chunked_array([pq.read_table(p["path"], columns=[key]).column(0).combine_chunks() for p in w.parts])
            if pc.count_distinct(col).as_py() != len(col):
                raise SystemExit(f"{n}: a {key} appears twice")

    tables = {}
    for n in sorted(writers):
        w = writers[n]
        parts = [{"bytes": p["bytes"], "cid": {"/": unixfs_cid(p["path"])}, "rows": p["rows"]} for p in w.parts]
        if sum(p["rows"] for p in parts) != w.total:
            raise SystemExit(f"{n}: part rows {sum(p['rows'] for p in parts)} != {w.total}")
        tables[n] = {"parts": parts, "rows": w.total}
    doc = json.dumps({"codec": "zstd", "county_root": {"/": ROOT}, "label": "CountyTables", "part_size_bytes": CAP,
                      "tables": tables, "version": 1}, sort_keys=True, separators=(",", ":")).encode()
    cb = cid_bytes(0x0129, doc)
    hdr = b"\xa2eroots\x81\xd8\x2a\x58" + bytes([len(cb) + 1]) + b"\x00" + cb + b"gversion\x01"
    car = uv(len(hdr)) + hdr + uv(len(cb) + len(doc)) + cb + doc
    open(os.path.join(OUT, "tables.car"), "wb").write(car)
    print(json.dumps({"root": cid_text(cb), "countyRoot": ROOT, "parts": sum(len(t["parts"]) for t in tables.values()),
                      "tables": {n: {"rows": t["rows"], "parts": len(t["parts"])} for n, t in tables.items()}}))


# ---- gapfill-fetch: was gapfill_fetch.py
def cmd_gapfill_fetch():
    """Gap fill step 1: fetch the 4,000 changed properties of #197 (Seed DAG as CAR, packed County root raw) from the
Filebase gateway, every block hash-checked, into one CAR body + hash-CSV for `unpack.py chunk`.
usage: build.py gapfill-fetch <pids.txt> <out dir>"""
    import base64, csv, glob, hashlib, json, os, sys, time, urllib.request
    from concurrent.futures import ThreadPoolExecutor
    import pyarrow.parquet as pq

    RPC = "https://rpc.filebase.io/api/v0/"
    _e = dict(l.strip().split("=", 1) for l in open(os.path.expandvars("$FILEBASE_ENV_FILE")) if "=" in l)
    AUTH = "Bearer " + base64.b64encode(f"{_e['FILEBASE_ACCESS_KEY']}:{_e['FILEBASE_SECRET_KEY']}:{_e['FILEBASE_BUCKET']}".encode()).decode()
    SEED = "bafkreibhurphpjdq33ysit57jtzmdldgngepsdbsw4vm7esawth2ezgaxu"
    COUNTY = "bafkreia6tjziby3upxmidymud5iusd32urrztslgrudkwysc7ydmxoekuq"
    B = os.path.expandvars("$BEXAR_DATA_DIR/converted/_work/publish/county/pr2b/tables-merged/")
    pids = [l.strip() for l in open(sys.argv[1]) if l.strip()]
    out = sys.argv[2]; os.makedirs(out, exist_ok=True)
    pc = {r["parcel_identifier"]: r["property_cid"] for r in pq.read_table(glob.glob(B + "property/*.parquet")[0], columns=["parcel_identifier", "property_cid"]).to_pylist()}
    props = {r["property_cid"]: r for r in pq.read_table(glob.glob(B + "properties/*.parquet")[0]).to_pylist()}


    def uv(b, i):
        n = s = 0
        while True:
            x = b[i]; i += 1; n |= (x & 0x7F) << s; s += 7
            if x < 0x80:
                return n, i


    def enc(n):
        o = bytearray()
        while True:
            x = n & 0x7F; n >>= 7
            o.append(x | 0x80 if n else x)
            if not n:
                return bytes(o)


    def cid_bytes(c):
        return base64.b32decode(c[1:].upper() + "=" * (-len(c[1:]) % 8))


    def get(path):
        for a in range(8):
            try:
                req = (urllib.request.Request("https://ipfs.filebase.io/ipfs/" + path[3:]) if path.startswith("gw:")
                       else urllib.request.Request(RPC + path, method="POST", headers={"Authorization": AUTH}))
                with urllib.request.urlopen(req, timeout=120) as r:
                    return r.read()
            except Exception as e:
                last = e; print("retry", a, path[:60], e, file=sys.stderr, flush=True); time.sleep(min(30, 1 + a * 3))
        raise RuntimeError(f"{path}: {last}")


    def check(cb, data):
        # CIDv1: version, codec, multihash (sha2-256)
        v, k = uv(cb, 0); codec, k = uv(cb, k); hc, k = uv(cb, k); hl, k = uv(cb, k)
        if hc != 0x12 or cb[k:k + hl] != hashlib.sha256(data).digest():
            raise RuntimeError("block does not hash to its CID")


    def one(pid):
        p = pc[pid]; c = props[p][COUNTY]
        secs = []; seen = set()
        def walk(cid):
            if cid in seen:
                return
            seen.add(cid)  # Seed DAG, pre-order like the gateway CAR; dag-json links are {"/": cid}
            data = get(f"block/get?arg={cid}"); cb = cid_bytes(cid); check(cb, data)
            secs.append(enc(len(cb) + len(data)) + cb + data)
            def links(o):
                if isinstance(o, dict):
                    if set(o) == {"/"} and isinstance(o["/"], str):
                        yield o["/"]
                    else:
                        for v in o.values():
                            yield from links(v)
                elif isinstance(o, list):
                    for v in o:
                        yield from links(v)
            if cid.startswith("baguqeera"):
                for l in links(json.loads(data)):
                    walk(l)
        walk(p)
        raw = get(f"block/get?arg={c}")
        cb = cid_bytes(c); check(cb, raw)
        secs.append(enc(len(cb) + len(raw)) + cb + raw)
        return pid, p, c, b"".join(secs)


    with open(f"{out}/body.bin", "wb") as bf, open(f"{out}/chunk.csv", "w", newline="") as cf, ThreadPoolExecutor(16) as ex:
        w = csv.writer(cf); w.writerow(["propertyCid", "dataGroupCid", "dataCid"])
        n = 0
        for pid, p, c, data in ex.map(one, pids):
            bf.write(data); w.writerow([p, SEED, props[p][SEED]]); w.writerow([p, COUNTY, c]); n += 1
            if n % 100 == 0:
                print("fetched", n, flush=True)
    print(json.dumps({"properties": n}), flush=True)


# ---- gapfill-shards: was gapfill_shards.py
def cmd_gapfill_shards():
    """Gap fill step 3: rewrite #197's CountyIndex for the changed County data-group roots and write the incremental CAR.

Fetches #197's index and its shard blocks (Filebase RPC block/get, each hash-checked), re-encodes every shard as
canonical dag-json and requires the unchanged shards to reproduce their CIDs before trusting the encoder, swaps the
County link of each changed property (hash CSV from the merged ZIPs), and writes a CARv1 whose root is the new index:
the new shards and index, plus every block of the changed properties from the hash CAR (minus its own shards/index).
usage: build.py gapfill-shards <old index cid> <hash.csv> <hash car> <out car>
"""
    import base64, csv, hashlib, json, os, sys, urllib.request
    from concurrent.futures import ThreadPoolExecutor

    SEED = "bafkreibhurphpjdq33ysit57jtzmdldgngepsdbsw4vm7esawth2ezgaxu"
    COUNTY = "bafkreia6tjziby3upxmidymud5iusd32urrztslgrudkwysc7ydmxoekuq"
    _e = dict(l.strip().split("=", 1) for l in open(os.path.expandvars("$FILEBASE_ENV_FILE")) if "=" in l)
    AUTH = "Bearer " + base64.b64encode(f"{_e['FILEBASE_ACCESS_KEY']}:{_e['FILEBASE_SECRET_KEY']}:{_e['FILEBASE_BUCKET']}".encode()).decode()
    old_index, hcsv, hcar, out = sys.argv[1:5]


    def uv(b, i):
        n = s = 0
        while True:
            x = b[i]; i += 1; n |= (x & 0x7F) << s; s += 7
            if x < 0x80:
                return n, i


    def enc(n):
        o = bytearray()
        while True:
            x = n & 0x7F; n >>= 7
            o.append(x | 0x80 if n else x)
            if not n:
                return bytes(o)


    def cid_bytes(c):
        return base64.b32decode(c[1:].upper() + "=" * (-len(c[1:]) % 8))


    def cid_of(data, codec=0x0129):
        return "b" + base64.b32encode(enc(1) + enc(codec) + b"\x12\x20" + hashlib.sha256(data).digest()).decode().lower().rstrip("=")


    def dag_json(o):  # canonical: keys sorted by bytes, no whitespace
        return json.dumps(o, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()


    def get(c):
        last = None
        for a in range(8):
            try:
                req = urllib.request.Request(f"https://rpc.filebase.io/api/v0/block/get?arg={c}", method="POST", headers={"Authorization": AUTH})
                data = urllib.request.urlopen(req, timeout=120).read()
                if cid_bytes(c)[-32:] != hashlib.sha256(data).digest():
                    raise RuntimeError(f"{c} does not hash to its CID")
                return data
            except Exception as e:
                last = e
        raise RuntimeError(f"{c}: {last}")


    idx = json.loads(get(old_index))
    shard_cids = [l["/"] for l in idx["shards"]]
    with ThreadPoolExecutor(16) as ex:
        shards = list(ex.map(lambda c: json.loads(get(c)), shard_cids))
    assert sum(len(s["properties"]) for s in shards) == idx["properties"], "index count != shard entries"

    new_county = {r["propertyCid"]: r["dataCid"] for r in csv.DictReader(open(hcsv)) if r["dataGroupCid"] == COUNTY}
    seed_of = {r["propertyCid"]: r["dataCid"] for r in csv.DictReader(open(hcsv)) if r["dataGroupCid"] == SEED}
    blocks = {}  # cid -> bytes, new blocks only
    hit, reproduced = 0, 0
    new_shards = []
    for c, s in zip(shard_cids, shards):
        if cid_of(dag_json(s)) == c:
            reproduced += 1
        else:
            sys.exit(f"shard {c} does not re-encode to its CID; encoder differs")
        changed = False
        for e in s["properties"]:
            p = e["property_cid"]["/"] if isinstance(e["property_cid"], dict) else e["property_cid"]
            if p in new_county:
                dg = e["data_groups"]
                assert dg[SEED]["/"] == seed_of[p], p
                assert COUNTY in dg, f"{p} has no County group in #197"
                dg[COUNTY] = {"/": new_county[p]}; hit += 1; changed = True
        if changed:
            b = dag_json(s); nc = cid_of(b); blocks[nc] = b; new_shards.append({"/": nc})
        else:
            new_shards.append({"/": c})
    assert hit == len(new_county), f"{hit} of {len(new_county)} changed properties found in the shards"
    assert cid_of(dag_json(idx)) == old_index, "index does not re-encode to its CID"
    idx["shards"] = new_shards
    ib = dag_json(idx); root = cid_of(ib); blocks[root] = ib

    # changed properties' blocks from the hash CAR, without that CAR's own shard/index blocks
    car = open(hcar, "rb").read()
    hl, i = uv(car, 0); i += hl
    prop_blocks = {}
    while i < len(car):
        ln, j = uv(car, i); end = j + ln
        v, k = uv(car, j); _, k = uv(car, k); _, k = uv(car, k); l2, k = uv(car, k); k += l2
        c = "b" + base64.b32encode(car[j:k]).decode().lower().rstrip("=")
        prop_blocks[c] = car[k:end]; i = end
    # keep data-group blocks reachable from the changed properties: the County roots are packed (one block); the Seed
    # DAGs are unchanged and already pinned, so only County roots and anything they link are needed
    stack = list(new_county.values()); seen = set()
    while stack:
        c = stack.pop()
        if c in seen:
            continue
        seen.add(c); blocks[c] = prop_blocks[c]
        if c.startswith("baguqeera"):
            def links(o):
                if isinstance(o, dict):
                    if set(o) == {"/"} and isinstance(o["/"], str):
                        yield o["/"]
                    else:
                        for x in o.values():
                            yield from links(x)
                elif isinstance(o, list):
                    for x in o:
                        yield from links(x)
            stack += [l for l in links(json.loads(prop_blocks[c])) if l in prop_blocks]
    for c, b in blocks.items():
        assert cid_of(b, uv(cid_bytes(c), 1)[0]) == c, c

    rb = b"\x00" + cid_bytes(root)
    hdr = b"\xa2eroots\x81\xd8*" + bytes([0x58, len(rb)]) + rb + b"gversion\x01"
    with open(out, "wb") as f:
        f.write(enc(len(hdr)) + hdr)
        for c in [root] + [c for c in blocks if c != root]:
            cb = cid_bytes(c); f.write(enc(len(cb) + len(blocks[c])) + cb + blocks[c])
    print(json.dumps({"old_index": old_index, "new_index": root, "shards": len(shards), "shards_reencoded": reproduced,
                      "shards_changed": sum(1 for a, b in zip(shard_cids, new_shards) if a != b["/"]),
                      "properties_swapped": hit, "index_properties": idx["properties"], "car_blocks": len(blocks),
                      "car_bytes": os.path.getsize(out)}))


# ---- gapfill-tables: was gapfill_tables.py
def cmd_gapfill_tables():
    """Gap fill step 4: the new CountyTables parts. #197's parts stay as they are (their rows name the County schema CID in
data_group_cid, not a property's County root, so nothing in them changes); each table gets one appended part with the
rows the changed properties gained, and `properties` (property -> data-group roots) is rewritten whole with the new
County roots. Rows come from export-tables on the changed properties' CAR; a row is new when its key (cid or
relationship_cid, with property_cid) is not in #197's table for that property. Every #197 row of a changed property
must still be in the export (nothing dropped). Writes <out>/<table>/part-NNNNN.parquet and <out>/plan.json for
`car.mjs gapfill-tables`.
usage: build.py gapfill-tables <#197 tables dir> <#197 tables block json> <gap export dir> <new county root> <out>
"""
    import glob, json, os, sys
    import pyarrow as pa, pyarrow.compute as pc, pyarrow.parquet as pq

    old_dir, blk, gap_dir, root, out = sys.argv[1:6]
    block = json.load(open(blk))
    plan = {"county_root": root, "tables": {}}
    for name, t in sorted(block["tables"].items()):
        files = sorted(glob.glob(f"{old_dir}/{name}/*.parquet"))
        assert [os.path.getsize(f) for f in files] == [p["bytes"] for p in t["parts"]], f"{name}: local parts differ from #197's"
        gfiles = sorted(glob.glob(f"{gap_dir}/{name}/*.parquet"))
        gap = pa.concat_tables([pq.read_table(f) for f in gfiles]) if gfiles else None
        schema = pq.ParquetFile(files[0]).schema_arrow
        md = dict(schema.metadata or {})
        md[b"elephant.county_root"] = root.encode()
        if name == "properties":
            # rewrite: same rows, the changed properties' County roots swapped
            old = pa.concat_tables([pq.read_table(f) for f in files])
            COUNTY = "bafkreia6tjziby3upxmidymud5iusd32urrztslgrudkwysc7ydmxoekuq"
            swap = dict(zip(gap["property_cid"].to_pylist(), gap[COUNTY].to_pylist()))
            col = [swap.get(p, c) for p, c in zip(old["property_cid"].to_pylist(), old[COUNTY].to_pylist())]
            assert sum(1 for p in old["property_cid"].to_pylist() if p in swap) == len(swap) == gap.num_rows
            tbl = old.set_column(old.column_names.index(COUNTY), COUNTY, pa.array(col, old.schema.field(COUNTY).type))
            md[b"elephant.part"] = b"0"
            os.makedirs(f"{out}/{name}", exist_ok=True)
            f = f"{out}/{name}/part-00000.parquet"
            pq.write_table(tbl.replace_schema_metadata(md), f, compression="zstd")
            plan["tables"][name] = {"replace": [f], "append": [], "rows": tbl.num_rows, "new_rows": 0}
            continue
        if gap is None or gap.num_rows == 0:
            plan["tables"][name] = {"replace": [], "append": [], "rows": t["rows"], "new_rows": 0}
            continue
        key = "relationship_cid" if "relationship_cid" in schema.names else "cid"
        props = pc.unique(gap["property_cid"])
        old_keys = set()
        for f in files:
            o = pq.read_table(f, columns=[key, "property_cid"], filters=[("property_cid", "in", props.to_pylist())])
            old_keys |= set(zip(o[key].to_pylist(), o["property_cid"].to_pylist()))
        gk = list(zip(gap[key].to_pylist(), gap["property_cid"].to_pylist()))
        assert old_keys <= set(gk), f"{name}: {len(old_keys - set(gk))} #197 rows of changed properties are missing from the export"
        mask = pa.array([k not in old_keys for k in gk])
        add = gap.filter(mask)
        if add.num_rows == 0:
            plan["tables"][name] = {"replace": [], "append": [], "rows": t["rows"], "new_rows": 0}
            continue
        assert set(add.schema.names) == set(schema.names), f"{name}: export columns differ from #197's"
        add = add.select(schema.names).cast(schema.remove_metadata())
        md[b"elephant.part"] = str(len(files)).encode()
        os.makedirs(f"{out}/{name}", exist_ok=True)
        f = f"{out}/{name}/part-{len(files):05d}.parquet"
        pq.write_table(add.replace_schema_metadata(md), f, compression="zstd")
        plan["tables"][name] = {"replace": [], "append": [f], "rows": t["rows"] + add.num_rows, "new_rows": add.num_rows}
    json.dump(plan, open(f"{out}/plan.json", "w"), indent=1)
    print(json.dumps({k: v["new_rows"] for k, v in plan["tables"].items() if v["new_rows"] or v["replace"]}))


COMMANDS = {
    'merge-tables': cmd_merge_tables,
    'gapfill-fetch': cmd_gapfill_fetch,
    'gapfill-shards': cmd_gapfill_shards,
    'gapfill-tables': cmd_gapfill_tables,
}
HELP = {
    'merge-tables': '<county root> <out dir> <cap bytes> [--consume] <chunk export dir>...',
    'gapfill-fetch': '<pids.txt> <out dir>: gap fill step 1',
    'gapfill-shards': '<old index cid> <hash.csv> <hash car> <out car>: gap fill step 3',
    'gapfill-tables': '<#197 tables dir> <block json> <gap export dir> <new root> <out>: gap fill step 4',
}


def _call(name, *args):
    """Run subcommand <name> in this process with <args> as its command line."""
    saved = sys.argv
    sys.argv = [f"{saved[0]} {name}", *map(str, args)]
    try:
        COMMANDS[name]()
    finally:
        sys.argv = saved


def main():
    """Run one subcommand with the arguments the separate script took: <this file> <subcommand> <args...>."""
    if len(sys.argv) < 2 or sys.argv[1] not in COMMANDS:
        print(__doc__.strip() + "\n\nsubcommands:", file=sys.stderr if len(sys.argv) < 2 else sys.stdout)
        for n, f in COMMANDS.items():
            d = (HELP.get(n) or f.__doc__ or "").strip().splitlines()
            print(f"  {n:22s} {d[0] if d else ''}", file=sys.stderr if len(sys.argv) < 2 else sys.stdout)
        sys.exit(0 if len(sys.argv) > 1 and sys.argv[1] in ("-h", "--help") else 2)
    name = sys.argv.pop(1)
    sys.argv[0] = f"{sys.argv[0]} {name}"
    COMMANDS[name]()


if __name__ == "__main__":
    main()
