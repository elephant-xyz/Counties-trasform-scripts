#!/usr/bin/env python3
"""Extract, from the published Duval `county` CAR, the exact identity blocks of every property
(seed root, address_has_parcel relationship, situs address, parcel, property) so the
property_improvement group can carry the SAME seed (= same property CID) byte for byte.

Usage: extract_identity.py <county.car> <tables-dir> <out.jsonl>
"""
import base64, json, sys
import pyarrow.parquet as pq

car, tdir, out = sys.argv[1:4]


def col(table, cols):
    return pq.read_table(f"{tdir}/{table}-part-00000.parquet", columns=cols).to_pylist()


parcels = col("parcel", ["parcel_identifier", "cid", "property_cid"])
props = col("property", ["cid", "property_cid"])
ahp = col("address_has_parcel", ["relationship_cid", "from_cid", "to_cid", "property_cid"])
by_prop = {}
for r in parcels:
    by_prop.setdefault(r["property_cid"], {})["parcel_cid"] = r["cid"]
    by_prop[r["property_cid"]]["parcel_identifier"] = r["parcel_identifier"]
for r in props:
    by_prop.setdefault(r["property_cid"], {})["property_block_cid"] = r["cid"]
for r in ahp:
    d = by_prop.setdefault(r["property_cid"], {})
    assert "rel_cid" not in d, "more than one address_has_parcel for a property"
    d["rel_cid"] = r["relationship_cid"]; d["address_cid"] = r["from_cid"]
    assert r["to_cid"] == d["parcel_cid"], "address_has_parcel does not point at the property's parcel"
COUNTY_DG = "bafkreia6tjziby3upxmidymud5iusd32urrztslgrudkwysc7ydmxoekuq"
for r in col("properties", ["property_cid", COUNTY_DG]):
    by_prop[r["property_cid"]]["county_dg_cid"] = r[COUNTY_DG]
wanted = set()
for pc, d in by_prop.items():
    wanted.add(pc)
    for k in ("parcel_cid", "county_dg_cid", "rel_cid", "address_cid", "property_block_cid"):
        wanted.add(d[k])
print("properties", len(by_prop), "wanted blocks", len(wanted), flush=True)


def varint(buf, pos):
    shift = 0; val = 0
    while True:
        b = buf[pos]; pos += 1
        val |= (b & 0x7F) << shift
        if not b & 0x80:
            return val, pos
        shift += 7


def read_varint(f):
    shift = 0; val = 0
    while True:
        c = f.read(1)
        if not c:
            return None
        b = c[0]
        val |= (b & 0x7F) << shift
        if not b & 0x80:
            return val
        shift += 7


blocks = {}
n = 0
with open(car, "rb") as f:
    hlen = read_varint(f)
    f.read(hlen)
    while True:
        ln = read_varint(f)
        if ln is None:
            break
        data = f.read(ln)
        n += 1
        if data[0] == 0x12 and data[1] == 0x20:  # CIDv0
            cidlen = 34; cid = None
        else:
            _, p = varint(data, 0); _, p = varint(data, p); _, p = varint(data, p)
            dl, p = varint(data, p); cidlen = p + dl
            cid = "b" + base64.b32encode(data[:cidlen]).decode().lower().rstrip("=")
        if cid in wanted:
            blocks[cid] = data[cidlen:].decode()
        if n % 2000000 == 0:
            print("blocks read", n, "kept", len(blocks), flush=True)
print("blocks read", n, "kept", len(blocks), flush=True)
missing = 0
with open(out, "w") as o:
    for pc, d in by_prop.items():
        try:
            rec = {"parcel_identifier": d["parcel_identifier"], "property_cid": pc,
                   "seed_root": blocks[pc], "rel": blocks[d["rel_cid"]],
                   "address": blocks[d["address_cid"]], "parcel": blocks[d["parcel_cid"]],
                   "property": (blocks[d["property_block_cid"]] if d["property_block_cid"] in blocks else json.dumps(json.loads(blocks[d["county_dg_cid"]])["entities"][d["property_block_cid"]], separators=(",", ":"))),
                   "cids": {k: d[k] for k in ("parcel_cid", "property_block_cid", "rel_cid", "address_cid")}}
        except KeyError as e:
            if missing < 3: print("missing", pc, e)
            missing += 1; continue
        o.write(json.dumps(rec) + "\n")
print("written", len(by_prop) - missing, "missing", missing)
