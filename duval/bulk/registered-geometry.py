#!/usr/bin/env python3
"""Builds the registered-geometry capture for Duval: the parcel boundaries of the County group published on Atlas
(elephant-xyz/atlas counties/FL/duval.json), one line per parcel, sorted by parcel, for duval/bulk/split.mjs.

    python3 duval/bulk/registered-geometry.py --tables <dir> --out <capture dir> [--atlas-commit <sha>]

--tables  a folder holding the three CountyTables parts of the published County group, downloaded as
          geometry.parquet, parcel_has_geometry.parquet and parcel.parquet (see README "Parcel boundaries")
--out     the capture folder to write: duval-registered-geometry.ndjson.gz and receipt.json (oracle.prepare-receipt.v1);
          upload it to s3://elephant-oracle-prepare/prepare/fl/duval/registered-geometry/bulk/<captureId>/

Each line: {"parcel_identifier", "geometries": [{"cid", "entity"}]} where "entity" is the published geometry object
(polygon, request_identifier, source_http_request; latitude / longitude only where the table holds a value) and
"cid" its published CID. The entity is rebuilt from the table columns exactly as published (checked: the split and
`elephant-cli package` give back the same CIDs). Needs pyarrow.
"""
import argparse, gzip, hashlib, json, os, sys
from datetime import datetime, timezone

import pyarrow.parquet as pq

COUNTY_ROOT = "baguqeerax3vysuouxcvudkzxi57zjqablakcg37hrscxj2iokmkzdlo7z46q"
TABLES_ROOT = "baguqeerafgkzz5dw5zrrwruwzp6lbxxqj72jyip2itjbu655ctetgrmrtizq"
PARTS = {
    "geometry": "bafybeihp4ebemgy2emtzjy76bnusvqb3ae7ae3uksj6ho6vsl2gxgmid6m",
    "parcel_has_geometry": "bafybeigwxtkbtfol6xs2cwx3epzoshwijpszscw4k764s2b76vx2za2ptu",
    "parcel": "bafybeigt4vidpav5xgeyaciglimkxdzkdyzewfrwx6pqr3utvgwcybffx4",
}
GATEWAY = "https://ipfs.filebase.io/ipfs/"
NAME = "duval-registered-geometry.ndjson.gz"


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    return h.hexdigest()


def table(tables, name):
    t = pq.read_table(os.path.join(tables, f"{name}.parquet"))
    meta = {k.decode(): v.decode() for k, v in (t.schema.metadata or {}).items()}
    if meta.get("elephant.county_root") != COUNTY_ROOT or meta.get("elephant.table") != name:
        sys.exit(f"{name}.parquet is not the {name} table of county root {COUNTY_ROOT}")
    return t.to_pylist()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tables", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--atlas-commit", default=None)
    a = ap.parse_args()
    for name, cid in PARTS.items():
        # the parts are content-addressed; a local copy is accepted only with the expected file name
        if not os.path.exists(os.path.join(a.tables, f"{name}.parquet")):
            sys.exit(f"missing {name}.parquet (download {GATEWAY}{cid})")

    parcel_of = {r["cid"]: r["parcel_identifier"] for r in table(a.tables, "parcel")}
    geometry = {}
    for r in table(a.tables, "geometry"):
        e = {"polygon": json.loads(r["polygon"]) if r["polygon"] is not None else None,
             "request_identifier": r["request_identifier"],
             "source_http_request": json.loads(r["source_http_request"])}
        for k in ("latitude", "longitude"):
            if r[k] is not None:
                e[k] = r[k]
        if e["polygon"] is None:
            del e["polygon"]
        geometry[r["cid"]] = e
    by_parcel, missing = {}, 0
    for r in table(a.tables, "parcel_has_geometry"):
        pid = parcel_of.get(r["from_cid"])
        g = geometry.get(r["to_cid"])
        if pid is None or g is None:
            missing += 1
            continue
        lst = by_parcel.setdefault(pid, [])
        if all(x["cid"] != r["to_cid"] for x in lst):  # one entity per CID, in table order
            lst.append({"cid": r["to_cid"], "entity": g})
    if missing:
        sys.exit(f"{missing} parcel_has_geometry rows point at no parcel or geometry row")

    os.makedirs(a.out, exist_ok=True)
    path = os.path.join(a.out, NAME)
    # mtime 0 and no file name in the gzip header: the same tables always give the same bytes
    with open(path, "wb") as raw, gzip.GzipFile(filename="", mode="wb", fileobj=raw, mtime=0) as gz:
        for pid in sorted(by_parcel):
            gz.write((json.dumps({"parcel_identifier": pid, "geometries": by_parcel[pid]}, separators=(",", ":")) + "\n").encode())
    digest = sha256(path)
    receipt = {
        "schema": "oracle.prepare-receipt.v1", "state": "fl", "county": "duval", "source": "registered-geometry", "kind": "bulk",
        "parcelId": None, "parcelKey": None, "captureId": digest,
        "capturedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z"),
        "tool": "duval/bulk/registered-geometry.py",
        "request": {"method": "GET", "url": f"{GATEWAY}{PARTS['geometry']}"},
        "notes": "Parcel boundaries of the Duval County group published on Atlas (counties/FL/duval.json"
                 + (f" at {a.atlas_commit}" if a.atlas_commit else "") + f"; county root {COUNTY_ROOT}, CountyTables {TABLES_ROOT}). "
                 + "Joined from the tables parts geometry " + PARTS["geometry"] + ", parcel_has_geometry " + PARTS["parcel_has_geometry"]
                 + " and parcel " + PARTS["parcel"] + ". Each entity is the published object with its published CID.",
        "files": [{"name": NAME, "bytes": os.path.getsize(path), "sha256": digest, "contentType": "application/gzip"}],
    }
    with open(os.path.join(a.out, "receipt.json"), "w") as f:
        json.dump(receipt, f, indent=2)
        f.write("\n")
    n_geom = sum(len(v) for v in by_parcel.values())
    print(json.dumps({"parcels_with_geometry": len(by_parcel), "geometries": n_geom, "parcels_in_group": len(parcel_of),
                      "parcels_without_geometry": len(set(parcel_of.values()) - set(by_parcel)), "captureId": digest,
                      "bytes": os.path.getsize(path)}))


if __name__ == "__main__":
    main()
