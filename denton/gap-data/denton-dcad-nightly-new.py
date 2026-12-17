#!/usr/bin/env python3
"""Denton County TX: real-property accounts created after the 2026 certification (2026-11-30).
Source: DCAD nightly appraisal roll (GET https://dentoncad.net/data/_uploaded/files/datafiles/gis/nightly_appraisals.zip),
one row per account. Only accounts that are NOT in the 2026 certified JSON are written; everything else comes from the
certified transform.
Rules:
  * NIGHTLY-NEW v1: propType R, pid not in the certified export, not confidential. Confidential accounts (Texas Tax Code
    25.025; DCAD shows owner "CONFIDENTIAL") are left out entirely: DCAD omits them from its certified public export and
    publishing their situs would undo that protection.
  * The row is reshaped into the certified-record fields the published transform reads and passed to it unchanged
    (no-situs accounts kept without an address: NOSITUS v1). Reference plans stay excluded.
  * No tax record: the nightly roll carries 2027 preliminary values, not certified ones (pYear 2027). Taxing units
    carry codes only, so no jurisdiction record either. Geometry: the nightly roll has no point; none is written.
  * One deed per account (the roll's latest conveyance), no sale price (none in the roll).
  * Every record's source_http_request is the nightly roll request above.
Usage: denton-dcad-nightly-new.py <nightly.csv> <certified results.jsonl> <out-dir>"""
import csv, hashlib, importlib.util, io, json, os, re, sys, urllib.request, zipfile
from collections import Counter
HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("v04", os.path.join(HERE, "denton-dcad-transform-v04-nositus.py"))
v04 = importlib.util.module_from_spec(spec); spec.loader.exec_module(v04)
NIGHTLY_URL = "https://dentoncad.net/data/_uploaded/files/datafiles/gis/nightly_appraisals.zip"
v04.REQ = {"method": "GET", "url": NIGHTLY_URL}
TRANSFORM_VERSION = "denton-dcad-nightly-new-v1"
csv.field_size_limit(10 ** 9)


def n(v):
    v = (v or "").strip()
    return v or None


def record(r):
    codes = [c for c in (r.get("stateCodes") or "").split(",") if c.strip()]
    acres = n(r.get("legalAcreage"))
    rec = {
        "pID": int(r["pid"]), "pYear": None, "propType": "R",
        "propertyLegalDescription": [{"legalDescription": n(r.get("legalDescription")), "legalAcreage": acres}],
        "propertyIdentification": [{"geoID": n(r.get("geoID"))}],
        "propertyCharacteristics": [{"zoning": n(r.get("cad_zoning"))}],
        "propertyProfile": [{"stateCd": codes[0].strip() if codes else None, "stateCodes": r.get("stateCodes"),
                             "imprvActualYearBuilt": n(r.get("imprvActualYearBuilt")), "imprvEffYearBuilt": n(r.get("imprvEffYearBuilt")),
                             "imprvMainArea": n(r.get("imprvMainArea")), "imprvTotalArea": n(r.get("imprvTotalArea")),
                             "landTotalSqft": n(r.get("landTotalSqft")), "landTotalAcres": acres}],
        "situses": [{"primarySitus": 1, "streetNum": n(r.get("situsStreetNumb")), "streetPrefix": n(r.get("situsStreetPrefix")),
                     "streetName": n(r.get("situsStreetName")), "streetSuffix": n(r.get("situsStreetSuff")),
                     "streetSecondary": None, "city": n(r.get("situsCity")), "state": n(r.get("situsState")),
                     "zip": n(r.get("situsZip"))}] if n(r.get("situsStreetName")) or n(r.get("situsCity")) else [],
        "owners": [{"name": n(r.get("name"))}] if n(r.get("name")) else [],
        "deeds": [{"deedID": n(r.get("deedID")), "deedType": n(r.get("deedType")), "deedDt": n(r.get("deedDt")),
                   "volume": n(r.get("volume")), "page": n(r.get("page")), "instrumentNum": n(r.get("instrumentNum"))}]
                 if n(r.get("deedDt")) else [],
        "sales": [], "valuations": [], "taxingunits": [], "geometry": None,
    }
    return rec


def main():
    src, results, out = sys.argv[1:4]
    cert = set(json.loads(l)["pID"] for l in open(results))
    with urllib.request.urlopen(v04.MANIFEST_URL, timeout=60) as resp:
        manifest = json.load(resp)
    os.makedirs(os.path.join(out, "group"), exist_ok=True)
    stats, seen = Counter(), set()
    with open(os.path.join(out, "results.jsonl"), "w") as res:
        for r in csv.DictReader(open(src, newline="")):
            pid = (r.get("pid") or "").strip()
            if r.get("propType") != "R" or not pid or pid in cert or pid in seen:
                continue
            seen.add(pid)
            if (r.get("confidential") or "").strip() == "1" or (r.get("name") or "").strip().upper() == "CONFIDENTIAL":
                stats["excluded:confidential"] += 1; res.write(json.dumps({"pID": pid, "status": "excluded:confidential"}) + "\n"); continue
            row = {"pID": pid, "transformVersion": TRANSFORM_VERSION, "sourceSha256": hashlib.sha256(json.dumps(r, sort_keys=True).encode()).hexdigest()}
            try:
                files, warnings, meta = v04.transform(record(r), manifest)
                if files is None:
                    row["status"] = meta; stats[meta] += 1
                else:
                    buf = io.BytesIO()
                    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
                        for name in sorted(files):
                            z.writestr(f"data/{name}", json.dumps(files[name], indent=2) + "\n")
                    open(os.path.join(out, "group", f"{pid}.zip"), "wb").write(buf.getvalue())
                    row.update({"status": "transformed", "zipSha256": hashlib.sha256(buf.getvalue()).hexdigest()})
                    stats["transformed"] += 1
                    for k in files:
                        stats["file:" + re.sub(r"_?\d+", "", k.split(".")[0])] += 1
            except Exception as e:
                row.update({"status": "error", "error": repr(e)}); stats["error"] += 1
            res.write(json.dumps(row) + "\n")
    json.dump({"transformVersion": TRANSFORM_VERSION, **stats}, open(os.path.join(out, "summary.json"), "w"), indent=1)
    print(json.dumps(stats))


if __name__ == "__main__":
    main()
