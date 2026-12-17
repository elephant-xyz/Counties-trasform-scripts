#!/usr/bin/env python3
"""The base split.mjs needs: each parcel's County group as published, plus its Seed, one JSON line per parcel,
sorted by parcel ID. rebuild_county.py starts from the same thing (the published county CAR); this writes it
per parcel so the per-parcel handler can do the same.

Usage: published_base.py --tables <dir> (--car <file> | --blocks <dir>) --out <base.ndjson> [--pins <file>] [--source <json>]

--tables  the published tables: parcel-part-00000.parquet and properties-part-00000.parquet
          (or parcel.parquet / properties.parquet)
--car     the published county CAR (every block is read into memory, as rebuild_county.py does)
--blocks  a directory of raw blocks named by CID (for a sample fetched from a gateway; the Seed blocks may be
          left out, see seed())
--pins    only these parcel IDs (one per line)
--source  JSON object recorded as "source" on every line (which publication this is)
"""
import argparse, base64, json, os, sys
import pyarrow.parquet as pq

COUNTY = "bafkreia6tjziby3upxmidymud5iusd32urrztslgrudkwysc7ydmxoekuq"


def read_varint(f):
    shift = 0; val = 0
    while True:
        c = f.read(1)
        if not c: return None
        b = c[0]; val |= (b & 0x7F) << shift
        if not b & 0x80: return val
        shift += 7


def varint(buf, pos):
    shift = 0; val = 0
    while True:
        b = buf[pos]; pos += 1; val |= (b & 0x7F) << shift
        if not b & 0x80: return val, pos
        shift += 7


def car_blocks(path):
    blocks = {}
    with open(path, "rb") as f:
        f.read(read_varint(f))
        while True:
            ln = read_varint(f)
            if ln is None: break
            data = f.read(ln)
            _, p = varint(data, 0); _, p = varint(data, p); _, p = varint(data, p); dl, p = varint(data, p); cl = p + dl
            blocks["b" + base64.b32encode(data[:cl]).decode().lower().rstrip("=")] = data[cl:]
    return blocks


class DirBlocks:
    def __init__(self, d): self.d = d
    def __getitem__(self, cid):
        p = os.path.join(self.d, cid)
        if not os.path.exists(p): raise KeyError(cid)
        return open(p, "rb").read()


def table(tdir, name, cols=None):
    for f in (f"{tdir}/{name}-part-00000.parquet", f"{tdir}/{name}.parquet"):
        if os.path.exists(f): return pq.read_table(f, columns=cols).to_pylist()
    raise SystemExit(f"no {name} table in {tdir}")


def target(link):
    return link["/"] if isinstance(link, dict) else link


def group(blocks, cid):
    """{relationships: {type: [[from, to], ...] | [from, to]}, entities: {cid: obj}} of a County group block."""
    j = json.loads(blocks[cid])
    if "entities" in j:  # packed: relationships hold the entity CIDs, entities are inline
        rels = {t: ([[x["from"], x["to"]] for x in v] if isinstance(v, list) else [v["from"], v["to"]])
                for t, v in j["relationships"].items() if v is not None}
        return rels, j["entities"], "packed"
    ents = {}

    def rel(link):  # linked: each relationship and entity is its own block
        b = json.loads(blocks[target(link)]); fr, to = target(b["from"]), target(b["to"])
        for c in (fr, to):
            if c not in ents: ents[c] = json.loads(blocks[c])
        return [fr, to]
    rels = {t: ([rel(x) for x in v] if isinstance(v, list) else rel(v)) for t, v in j["relationships"].items() if v is not None}
    return rels, ents, "linked"


def seed(blocks, property_cid, rels, ents):
    """The Seed's address and parcel. From the Seed blocks when present; otherwise from the County group, whose
    property_has_address and property_has_parcel link the same two entities (package recomputes the property CID
    from them, so a wrong pick shows as a property CID mismatch)."""
    try:
        root = json.loads(blocks[property_cid])
        rel = json.loads(blocks[target(root["relationships"]["address_has_parcel"])])
        a, p = target(rel["from"]), target(rel["to"])
        return {"address_cid": a, "parcel_cid": p, "address": json.loads(blocks[a]), "parcel": json.loads(blocks[p]), "from": "seed"}
    except KeyError:
        one = lambda v: v[0] if v and isinstance(v[0], list) else v
        a, p = one(rels["property_has_address"])[1], one(rels["property_has_parcel"])[1]
        return {"address_cid": a, "parcel_cid": p, "address": ents[a], "parcel": ents[p], "from": "county"}


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--tables", required=True)
    src = ap.add_mutually_exclusive_group(required=True)
    src.add_argument("--car"); src.add_argument("--blocks")
    ap.add_argument("--out", required=True)
    ap.add_argument("--pins")
    ap.add_argument("--source", default="{}")
    a = ap.parse_args(argv)
    pins = set(l.strip() for l in open(a.pins) if l.strip()) if a.pins else None
    source = json.loads(a.source)
    prop_of = {r["parcel_identifier"]: r["property_cid"] for r in table(a.tables, "parcel", ["parcel_identifier", "property_cid"])
               if pins is None or r["parcel_identifier"] in pins}
    dg_of = {r["property_cid"]: r[COUNTY] for r in table(a.tables, "properties", ["property_cid", COUNTY])}
    blocks = car_blocks(a.car) if a.car else DirBlocks(a.blocks)
    missing = sorted(pins - set(prop_of)) if pins else []
    n = 0
    with open(a.out, "w") as o:
        for pid in sorted(prop_of):
            pc = prop_of[pid]; dg = dg_of[pc]
            rels, ents, layout = group(blocks, dg)
            line = {"parcel_identifier": pid, "property_cid": pc, "county_group_cid": dg, "layout": layout,
                    "source": source, "seed": seed(blocks, pc, rels, ents), "relationships": rels, "entities": ents}
            o.write(json.dumps(line, separators=(",", ":"), ensure_ascii=False) + "\n"); n += 1
    print(json.dumps({"written": n, "pins_not_published": missing}))


if __name__ == "__main__":
    main()
