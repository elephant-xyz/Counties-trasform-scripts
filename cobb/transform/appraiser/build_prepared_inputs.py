#!/usr/bin/env python3
"""Package Cobb qPublic captures as `elephant-cli prepare`-shaped input ZIPs.

usage: python3 -I cobb/tools/build_prepared_inputs.py \
           --seed <cobb.csv> --captures <dir of PARID.html> --parcels <file, one PARID per line> \
           --cli <elephant-cli> --out <dir>

qPublic is behind a Cloudflare challenge that `elephant-cli prepare` (1.x and 2)
cannot pass, so reports are captured by a separate headless-browser runner that
writes <PARID>.html. This tool rebuilds exactly what `prepare` would have
written for each parcel:

  1. a one-row seed.csv -> `elephant-cli transform` seed mode, which writes
     parcel.json, address.json, property_seed.json and unnormalized_address.json
     with source_http_request = GET of the report URL (no headers);
  2. a ZIP with those four seed files at its root plus <PARID>.html, the layout
     `prepare` writes (seed files + <request_identifier>.html).

The seed CSV is the county seed (parcel_id, source_identifier, situs_address, ...).
"""

import argparse
import csv
import json
import os
import shutil
import subprocess
import tempfile
import zipfile

REPORT_URL = "https://qpublic.schneidercorp.com/Application.aspx"
SEED_FILES = ["parcel.json", "address.json", "property_seed.json", "unnormalized_address.json"]


def query(parid):
    return {"AppID": ["1051"], "LayerID": ["23951"], "PageTypeID": ["4"], "PageID": ["9969"], "KeyValue": [parid]}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--seed", required=True)
    ap.add_argument("--captures", required=True)
    ap.add_argument("--parcels", required=True)
    ap.add_argument("--cli", required=True)
    ap.add_argument("--out", required=True)
    a = ap.parse_args()

    seed = {}
    with open(a.seed, newline="") as f:
        for r in csv.DictReader(f):
            seed[r["parcel_id"]] = r
    parcels = [l.split()[0] for l in open(a.parcels) if l.strip() and not l.startswith("#")]
    os.makedirs(a.out, exist_ok=True)
    for pid in parcels:
        row = seed.get(pid)
        html = os.path.join(a.captures, f"{pid}.html")
        if row is None or not os.path.exists(html):
            print(f"{pid}\tskipped (no seed row or no capture)")
            continue
        work = tempfile.mkdtemp(prefix="cobb-seed-")
        try:
            with open(os.path.join(work, "seed.csv"), "w", newline="") as f:
                w = csv.writer(f)
                w.writerow(["parcel_id", "address", "method", "url", "multiValueQueryString", "source_identifier", "county"])
                w.writerow([pid, row["situs_address"], "GET", REPORT_URL, json.dumps(query(pid)), row["source_identifier"], "Cobb"])
            with zipfile.ZipFile(os.path.join(work, "seed.zip"), "w") as z:
                z.write(os.path.join(work, "seed.csv"), "seed.csv")
            # The CLI fetches the lexicon manifest on each run; a network
            # failure (exit 2) is retried, a rejected seed row is reported.
            for attempt in range(1, 4):
                run = subprocess.run([a.cli, "transform", "--input-zip", os.path.join(work, "seed.zip"), "--output-zip", os.path.join(work, "seed-out.zip")], capture_output=True, text=True)
                if run.returncode == 0 or attempt == 3:
                    break
            if run.returncode != 0:
                print(f"{pid}\tfailed (seed-mode transform exit {run.returncode}: {run.stderr.strip().splitlines()[-1:] or ''})")
                continue
            with zipfile.ZipFile(os.path.join(work, "seed-out.zip")) as zi, zipfile.ZipFile(os.path.join(a.out, f"{pid}.zip"), "w", zipfile.ZIP_DEFLATED) as zo:
                for n in SEED_FILES:
                    zo.writestr(n, zi.read(f"data/{n}"))
                zo.write(html, f"{pid}.html")
            print(f"{pid}\tok")
        finally:
            shutil.rmtree(work, ignore_errors=True)


if __name__ == "__main__":
    main()
