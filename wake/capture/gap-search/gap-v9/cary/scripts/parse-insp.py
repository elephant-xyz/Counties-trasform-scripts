#!/usr/bin/env python3
"""Parse Wayback permit-inspections CSV snapshots in <dir>/raw (pi-<ts>.csv.raw) into one permit per line.
Newest snapshot wins; every snapshot holding the permit is listed; the exact request is the receipt of the newest one.
usage: parse-insp.py <dir>"""
import csv, gzip, io, json, sys, pathlib, re
csv.field_size_limit(10**9)
d = pathlib.Path(sys.argv[1])
rec = {}
for l in open(d / "receipts.ndjson"):
    r = json.loads(l)
    if r.get("status") == 200 and r.get("file"): rec[r["file"]] = r
out = {}
for f, rq in sorted(rec.items(), key=lambda kv: re.search(r"(\d{14})", kv[0]).group(1)):
    ts = re.search(r"(\d{14})", f).group(1)
    b = (d / f).read_bytes()
    if b[:2] == b"\x1f\x8b": b = gzip.decompress(b)
    for r in csv.DictReader(io.StringIO(b.decode("utf-8-sig")), delimiter=";"):
        n = (r.get("permitnum") or "").strip()
        if not n: continue
        o = out.get(n) or {"permit_number": n, "inspections": {}, "snapshots": []}
        for k in ("permittype", "applicationtype", "applicationdescription", "originaladdress1", "originalcity", "originalstate", "latitude", "longitude"):
            if r.get(k): o[k] = r[k]
        key = "|".join(r.get(k) or "" for k in ("insptype", "inspseqnumber", "inspecteddate", "result"))
        o["inspections"][key] = {"type": r.get("insptype"), "description": r.get("description"), "trade": r.get("inspectiontrade"),
                                 "result": r.get("result"), "result_mapped": r.get("resultmapped"), "date": r.get("inspecteddate"), "final": r.get("final")}
        if ts not in o["snapshots"]: o["snapshots"].append(ts)
        o["source_request"] = {"method": "GET", "url": rq["url"], "original_url": rq["url"].split("id_/", 1)[1],
                               "wayback_timestamp": ts, "fetched": rq["time"], "status": rq["status"], "bytes": rq["bytes"], "sha256": rq["sha256"]}
        out[n] = o
with open(d / "records.ndjson", "w") as fo:
    for o in out.values():
        ins = list(o["inspections"].values()); o["inspections"] = ins
        ds = sorted(x["date"] for x in ins if x["date"])
        o["first_inspection_date"] = ds[0] if ds else None; o["last_inspection_date"] = ds[-1] if ds else None
        fin = sorted(x["date"] for x in ins if x["final"] == "Yes" and x["result_mapped"] == "Passed" and x["date"])
        o["final_passed_date"] = fin[-1] if fin else None
        o["status_derived"] = "final_passed" if fin else "inspections_only"
        o["pin"] = None
        fo.write(json.dumps(o) + "\n")
print(len(out), "permits")
