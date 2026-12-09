#!/usr/bin/env python3
"""Builds Denton's registered-seeds lookup: the Seed Atlas registered for each property of the published County group
that has no address (counties/TX/denton.json; the 5,693 DCAD accounts without a situs). Their Seed is the lexicon's
Seed without an address (`property_has_parcel`: property.json -> parcel.json, lexicon #217), so their property ID is
kept only when a rerun writes that property and parcel verbatim (`elephant-cli package --property-seed`).

    python3 denton/bulk/registered-seeds.py --tables <dir> --atlas denton.json --out <dir>

--tables  the County group's tables parts (Atlas `tables` root, https://ipfs.filebase.io/ipfs/<tables>?format=dag-json):
          parcel, property, property_has_parcel and address_has_parcel, as <table>.parquet (or <table>.<n>.parquet)
--atlas   counties/TX/denton.json from elephant-xyz/atlas main (its county group cid / tables / car go in the receipt)
--out     writes registered-seeds.ndjson.gz and receipt.json (the format of _shared/registered-seeds), for
          s3://elephant-oracle-prepare/prepare/tx/denton/registered-seeds/<county group cid>/

Each line: {parcel_identifier, request_identifier, property_cid, seed: "property_has_parcel", parcel, property}.
A table cannot tell a null field from an absent one, so each object is rebuilt and kept only when its CID equals the
row's `cid` (trying the explicit-null sets that give it), and the Seed root rebuilt from the property and the parcel
must give the row's `property_cid`. Anything that does not verify stops the build. Needs pyarrow.
"""
import argparse, base64, glob, gzip, hashlib, json, math, os, sys
from datetime import datetime, timezone
from itertools import combinations

import pyarrow.parquet as pq

META = {"cid", "property_cid", "data_group_cid"}
JSON_COLUMNS = {"source_http_request"}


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
    """elephant-cli's canonical JSON (src/canonical.rs): RFC 8785 key order, ECMAScript numbers."""
    if v is None: return "null"
    if isinstance(v, bool): return "true" if v else "false"
    if isinstance(v, (int, float)): return js_number(v)
    if isinstance(v, str): return json.dumps(v, ensure_ascii=False)
    if isinstance(v, list): return "[" + ",".join(canonical(x) for x in v) + "]"
    keys = sorted((k for k in v if k != "__proto__"), key=lambda k: k.encode("utf-16-be"))
    return "{" + ",".join(json.dumps(k, ensure_ascii=False) + ":" + canonical(v[k]) for k in keys) + "}"


def cid_of(value):
    digest = hashlib.sha256(canonical(value).encode("utf-8")).digest()
    return "b" + base64.b32encode(bytes([0x01, 0xA9, 0x02, 0x12, 0x20]) + digest).decode().lower().rstrip("=")


def property_seed_cid(property_cid, parcel_cid):
    """The property CID of a Seed without an address (elephant-cli package --property-seed)."""
    rel = cid_of({"from": {"/": property_cid}, "to": {"/": parcel_cid}})
    return cid_of({"label": "Seed", "relationships": {"property_has_parcel": {"/": rel}}})


def rows(d, table, columns=None, filters=None):
    files = sorted(glob.glob(os.path.join(d, f"{table}.parquet")) + glob.glob(os.path.join(d, f"{table}.[0-9]*.parquet")))
    if not files: raise SystemExit(f"{d}: no {table} table")
    for f in files:
        yield from pq.read_table(f, columns=columns, filters=filters).to_pylist()


PATTERNS = {}  # class -> {null fields written: times matched}, tried most used first


def verified(row, what):
    obj, nulls = {}, []
    for k, v in row.items():
        if k in META: continue
        if v is None or (isinstance(v, float) and math.isnan(v)): nulls.append(k); continue
        obj[k] = json.loads(v) if k in JSON_COLUMNS and isinstance(v, str) else v
    seen = PATTERNS.setdefault(what, {})
    def candidates():
        for p in sorted(seen, key=lambda p: -seen[p]):
            if set(p) <= set(nulls): yield p
        for n in range(len(nulls) + 1):
            yield from combinations(nulls, n)
    for p in candidates():
        o = {**obj, **{k: None for k in p}}
        if cid_of(o) == row["cid"]:
            seen[p] = seen.get(p, 0) + 1
            return o
    raise SystemExit(f"{what} {row['cid']}: rebuilt object does not give its CID")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tables", required=True); ap.add_argument("--atlas", required=True); ap.add_argument("--out", required=True)
    a = ap.parse_args()
    atlas = json.load(open(a.atlas))
    with_address = {r["property_cid"] for r in rows(a.tables, "address_has_parcel", ["property_cid"])}
    php = {r["property_cid"]: r for r in rows(a.tables, "property_has_parcel")}
    parcels = [r for r in rows(a.tables, "parcel") if r["property_cid"] not in with_address]
    ids = sorted({r["parcel_identifier"] for r in parcels})
    props = {r["property_cid"]: r for r in rows(a.tables, "property", filters=[("parcel_identifier", "in", ids)])} if ids else {}
    lines = []
    for r in parcels:
        pc = r["property_cid"]; link = php.get(pc); prow = props.get(pc)
        if not link or not prow or link["to_cid"] != r["cid"] or link["from_cid"] != prow["cid"]:
            raise SystemExit(f"{pc}: no address and no property_has_parcel from its property to its parcel")
        if property_seed_cid(prow["cid"], r["cid"]) != pc: raise SystemExit(f"{pc}: Seed root does not give the property CID")
        parcel, prop = verified(r, "parcel"), verified(prow, "property")
        lines.append({"parcel_identifier": parcel.get("parcel_identifier"), "request_identifier": parcel.get("request_identifier"),
                      "property_cid": pc, "seed": "property_has_parcel", "parcel": parcel, "property": prop})
    lines.sort(key=lambda l: (l["parcel_identifier"] or "", l["property_cid"]))
    os.makedirs(a.out, exist_ok=True)
    path = os.path.join(a.out, "registered-seeds.ndjson.gz")
    with open(path, "wb") as raw, gzip.GzipFile(filename="", fileobj=raw, mode="wb", mtime=0) as f:
        for l in lines: f.write((json.dumps(l, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8"))
    sha = hashlib.sha256(open(path, "rb").read()).hexdigest()
    receipt = {
        "kind": "registered-seeds", "county": f"{atlas['county']}-{atlas['state'].lower()}", "seed": "property_has_parcel",
        "source": {"atlas_file": f"counties/{atlas['state']}/{atlas['county']}.json", **{k: atlas["groups"]["county"].get(k) for k in ("cid", "tables", "car")}},
        "built_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "tool": "denton/bulk/registered-seeds.py",
        "properties": len(lines), "parcel_identifiers": len({l["parcel_identifier"] for l in lines}),
        "files": [{"name": "registered-seeds.ndjson.gz", "sha256": sha, "bytes": os.path.getsize(path)}],
    }
    with open(os.path.join(a.out, "receipt.json"), "w") as f:
        json.dump(receipt, f, indent=2); f.write("\n")
    print(json.dumps({k: receipt[k] for k in ("county", "properties", "parcel_identifiers")}))
    print(json.dumps({w: {",".join(p) or "-": n for p, n in ps.items()} for w, ps in PATTERNS.items()}), file=sys.stderr)


if __name__ == "__main__":
    main()
