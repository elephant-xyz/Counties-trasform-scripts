#!/usr/bin/env python3
"""Registered Seeds: the Seed (parcel.json, address.json) of every property in a published Atlas County group, exactly
as registered, so a raw-source split can write it again and keep the property CID (the Seed root's CID).

Usage: build.py --tables <dir> --out <dir> --atlas <counties/ST/county.json> [--geometry] [--requests]

--tables    the group's tables (from its `tables` CID): parcel.*.parquet, address.*.parquet,
            address_has_parcel.*.parquet; with --geometry also geometry.*.parquet, parcel_has_geometry.*.parquet
--atlas     the Atlas county file the tables belong to (its county cid / tables cid are recorded in the receipt)
--geometry  also carry each parcel's published geometry (parcel_has_geometry), verbatim
--requests  (lexicon #225 groups) also carry the published source_http_request of the Seed parcel, the Seed address
            and each geometry (<class>_has_source_http_request; needs source_http_request.*.parquet and the
            parcel_/address_[/geometry_]has_source_http_request tables): "requests": {"parcel": obj|null,
            "address": obj|null[, "geometry": [obj|null, ...] in the order of "geometry"]}
--out       writes registered-seeds.ndjson.gz (one line per property, sorted by parcel_identifier, request_identifier)
            and receipt.json (source, counts, sha256)

Each line: {"parcel_identifier", "request_identifier", "property_cid", "parcel": {...}, "address": {...}
[, "geometry": [{...}]]}. Every object is rebuilt from its table row and kept only if its CID (canonical JSON,
dag-json, sha2-256, as elephant-cli writes it) equals the row's `cid`; the Seed root rebuilt from the parcel and
address must give the row's `property_cid`. Anything that does not verify stops the build.
"""
import argparse, base64, glob, gzip, hashlib, json, math, os, sys
from datetime import datetime, timezone
import pyarrow.parquet as pq

META = {"cid", "property_cid", "data_group_cid"}
JSON_COLUMNS = {"source_http_request", "polygon", "multiValueQueryString", "headers"}


def js_number(x):
    if isinstance(x, bool): return "true" if x else "false"
    if isinstance(x, int) and abs(x) < 2 ** 53: return str(x)
    x = float(x)
    if x == 0: return "0"
    if x.is_integer() and abs(x) < 1e21: return str(int(x))
    r = repr(x)
    if "e" in r:
        m, e = r.split("e"); e = int(e)
        if -7 < e < 21: r = format(x, "f").rstrip("0").rstrip(".") if e < 0 else r
        else: return f"{m.rstrip('0').rstrip('.') if '.' in m else m}e{'+' if e > 0 else '-'}{abs(e)}"
    return r


def canonical(v):
    if v is None: return "null"
    if isinstance(v, bool): return "true" if v else "false"
    if isinstance(v, (int, float)): return js_number(v)
    if isinstance(v, str): return json.dumps(v, ensure_ascii=False)
    if isinstance(v, list):
        links = [x for x in v if isinstance(x, dict) and len(x) == 1 and isinstance(x.get("/"), str)]
        if links: v = sorted(links, key=lambda x: x["/"]) + [x for x in v if x not in links]
        return "[" + ",".join(canonical(x) for x in v) + "]"
    keys = sorted((k for k in v if k != "__proto__"), key=lambda k: k.encode("utf-16-be"))
    return "{" + ",".join(json.dumps(k, ensure_ascii=False) + ":" + canonical(v[k]) for k in keys) + "}"


def cid_of(value):
    digest = hashlib.sha256(canonical(value).encode("utf-8")).digest()
    raw = bytes([0x01, 0xA9, 0x02, 0x12, 0x20]) + digest  # CIDv1, dag-json (0x0129), sha2-256
    return "b" + base64.b32encode(raw).decode().lower().rstrip("=")


def seed_root_cid(parcel_cid, address_cid):
    rel = cid_of({"from": {"/": address_cid}, "to": {"/": parcel_cid}})
    return cid_of({"label": "Seed", "relationships": {"address_has_parcel": {"/": rel}}})


def rows(d, table, columns=None):
    files = sorted(glob.glob(os.path.join(d, f"{table}.*parquet")) + glob.glob(os.path.join(d, table, "*.parquet")))
    if not files: raise SystemExit(f"{d}: no {table} table")
    for f in files:
        for batch in pq.ParquetFile(f).iter_batches(batch_size=65536, columns=columns):
            yield from batch.to_pylist()


def entity(row):
    """A class row back to the object it was written as: the row's columns minus the table's own, nulls left out;
    also the names of the null columns (a table cannot tell a null field from an absent one)."""
    out, nulls = {}, []
    for k, v in row.items():
        if k in META: continue
        if v is None or (isinstance(v, float) and math.isnan(v)): nulls.append(k); continue
        out[k] = json.loads(v) if k in JSON_COLUMNS and isinstance(v, str) else v
    return out, nulls


PATTERNS = {}  # class -> {tuple of null fields written: times it matched}, tried most used first


def verified(row, what):
    """The object whose CID is the row's: without nulls, else with the set of explicit nulls that gives the CID
    (sets seen before first, then every set of up to 3 of the row's null columns, then all of them)."""
    from itertools import combinations
    obj, nulls = entity(row)
    seen = PATTERNS.setdefault(what, {})
    tried = set()
    def candidates():
        yield ()
        for p in sorted(seen, key=lambda p: -seen[p]):
            if set(p) <= set(nulls): yield p
        for n in (1, 2, 3):
            yield from combinations(nulls, n)
        yield tuple(nulls)
    for p in candidates():
        if p in tried: continue
        tried.add(p)
        o = {**obj, **{k: None for k in p}}
        if cid_of(o) == row["cid"]:
            seen[p] = seen.get(p, 0) + 1
            return o
    raise SystemExit(f"{what} {row['cid']}: rebuilt object does not give its CID: {canonical(obj)[:300]}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tables", required=True); ap.add_argument("--atlas", required=True); ap.add_argument("--out", required=True)
    ap.add_argument("--geometry", action="store_true"); ap.add_argument("--requests", action="store_true")
    a = ap.parse_args()
    atlas = json.load(open(a.atlas))
    rel = {r["property_cid"]: r for r in rows(a.tables, "address_has_parcel")}
    want = {r["from_cid"] for r in rel.values()}
    addresses = {}
    for r in rows(a.tables, "address"):
        if r["cid"] in want and r["cid"] not in addresses: addresses[r["cid"]] = verified(r, "address")
    geo = {}
    if a.geometry:
        g = {}
        for r in rows(a.tables, "geometry"):
            if r["cid"] not in g: g[r["cid"]] = verified(r, "geometry")
        for r in rows(a.tables, "parcel_has_geometry"):
            geo.setdefault(r["property_cid"], []).append(r["to_cid"])
        geo_cids = {p: sorted(set(cs)) for p, cs in geo.items()}
        geo = {p: [g[c] for c in cs] for p, cs in geo_cids.items()}
    req_of = {}  # (class, property_cid, entity cid) -> request object
    if a.requests:
        reqs = {}
        for r in rows(a.tables, "source_http_request"):
            if r["cid"] not in reqs: reqs[r["cid"]] = verified(r, "source_http_request")
        for cls in ("parcel", "address") + (("geometry",) if a.geometry else ()):
            for r in rows(a.tables, f"{cls}_has_source_http_request", ["property_cid", "from_cid", "to_cid"]):
                key = (cls, r["property_cid"], r["from_cid"])
                if key in req_of and req_of[key] is not reqs[r["to_cid"]]: raise SystemExit(f"{key}: more than one request")
                req_of[key] = reqs[r["to_cid"]]
    lines = []
    for r in rows(a.tables, "parcel"):
        pc = r["property_cid"]; parcel = verified(r, "parcel")
        link = rel.get(pc)
        if not link or link["to_cid"] != r["cid"]: raise SystemExit(f"{pc}: no address_has_parcel to its parcel")
        if seed_root_cid(r["cid"], link["from_cid"]) != pc: raise SystemExit(f"{pc}: Seed root does not give the property CID")
        line = {"parcel_identifier": parcel.get("parcel_identifier"), "request_identifier": parcel.get("request_identifier"),
                "property_cid": pc, "parcel": parcel, "address": addresses[link["from_cid"]]}
        if a.geometry and pc in geo: line["geometry"] = geo[pc]
        if a.requests:
            line["requests"] = {"parcel": req_of.get(("parcel", pc, r["cid"])), "address": req_of.get(("address", pc, link["from_cid"]))}
            if a.geometry and pc in geo: line["requests"]["geometry"] = [req_of.get(("geometry", pc, c)) for c in geo_cids[pc]]
        lines.append(line)
    lines.sort(key=lambda l: (l["parcel_identifier"] or "", l["request_identifier"] or "", l["property_cid"]))
    os.makedirs(a.out, exist_ok=True)
    path = os.path.join(a.out, "registered-seeds.ndjson.gz")
    with open(path, "wb") as raw, gzip.GzipFile(fileobj=raw, mode="wb", mtime=0, compresslevel=9) as f:
        for l in lines: f.write((json.dumps(l, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8"))
    sha = hashlib.sha256(open(path, "rb").read()).hexdigest()
    receipt = {
        "kind": "registered-seeds", "county": f"{atlas['county']}-{atlas['state'].lower()}",
        "source": {"atlas_file": f"counties/{atlas['state']}/{atlas['county']}.json", **{k: atlas["groups"]["county"].get(k) for k in ("cid", "tables", "car")}},
        "built_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "properties": len(lines), "parcel_identifiers": len({l["parcel_identifier"] for l in lines}),
        "with_geometry": sum(1 for l in lines if "geometry" in l) if a.geometry else None,
        **({"with_requests": {"parcel": sum(1 for l in lines if l["requests"]["parcel"]),
                              "address": sum(1 for l in lines if l["requests"]["address"]),
                              "geometry": sum(1 for l in lines for q in l["requests"].get("geometry", []) if q)}} if a.requests else {}),
        "files": [{"name": "registered-seeds.ndjson.gz", "sha256": sha, "bytes": os.path.getsize(path)}],
    }
    json.dump(receipt, open(os.path.join(a.out, "receipt.json"), "w"), indent=2); open(os.path.join(a.out, "receipt.json"), "a").write("\n")
    print(json.dumps({k: receipt[k] for k in ("county", "properties", "parcel_identifiers", "with_geometry")}))
    print(json.dumps({w: {",".join(p) or "-": n for p, n in ps.items()} for w, ps in PATTERNS.items()}), file=sys.stderr)


if __name__ == "__main__":
    main()
