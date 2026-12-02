"""Writes the Console progress file for the County old site (Building Permit Reports) fetch, per team kit
use-oracle/reference/pipeline-reporting.md: <DATA_DIR>/artifacts/permits/hillsborough/sources/<source_key>/progress.json.
records = permit pages saved so far. Usage: legacy_progress.py <H>"""
import json, os, sys, time
H = os.path.abspath(sys.argv[1]); D = f"{H}/raw/county_legacy"
KEY = "hillsborough-county-permit-reports"
out = f"{H}/oracle-data/artifacts/permits/hillsborough/sources/{KEY}"; os.makedirs(out, exist_ok=True)
saved = sum(1 for e in os.scandir(f"{D}/permit") if e.name.endswith(".html.gz"))
total = len({l.strip() for l in open(f"{D}/all_permits.txt") if l.strip()})
done = all("DONE" in open(f"{D}/permit.missing_permits.{k}.log").read().splitlines()[-1] for k in (0, 1))
pct = min(100, round(100 * saved / total)) if total else 0
body = {"source_key": KEY, "state": "FL", "status": "mined" if done else "in_progress", "records": saved,
        "note": (f"Permit pages fetched {saved:,} of about {total:,} ({pct} percent). 355,326 already published in Atlas "
                 "on 2026-12-01. Rest to publish after the fetch ends"),
        "updated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}
tmp = f"{out}/progress.json.tmp"; json.dump(body, open(tmp, "w"), indent=2); os.replace(tmp, f"{out}/progress.json")
print(json.dumps(body))
