"""Download every row of the City of Dallas building-permit open datasets (Socrata).

Datasets (dallasopendata.com):
  azf5-sdcr  FY 2011-2012 (2010-10-01 .. 2012-09-30)
  fs84-rv8z  FY 2013-2014 (2012-10-01 .. 2014-09-30)
  rzm4-tcqx  FY 2015-2016 (2014-10-01 .. 2016-09-30)
  w2uy-zn9f  FY 2017-2018 (2016-10-01 .. 2018-09-30)
  e7gq-4sah  Building Permits, 2018-01-01 onward (current)
Most rows have no ZIP, so nothing is filtered here; the linker decides which rows are in Collin.

Writes (outside Git) run/data/permits-portals/dallas/full/<id>.jsonl + <id>.meta.json
Usage: python3 -I portals/harvest-dallas-opendata.py
"""
import datetime, hashlib, json, os, time, urllib.parse, urllib.request

IDS = ["azf5-sdcr", "fs84-rv8z", "rzm4-tcqx", "w2uy-zn9f", "e7gq-4sah"]
out = os.path.join(os.path.dirname(__file__), "..", "run", "data", "permits-portals", "dallas", "full")
os.makedirs(out, exist_ok=True)
PAGE = 50000

for ds in IDS:
    base = f"https://www.dallasopendata.com/resource/{ds}.json"
    expected = int(json.load(urllib.request.urlopen(base + "?$select=count(*)", timeout=120))[0]["count"])
    path = os.path.join(out, ds + ".jsonl")
    h, n, off = hashlib.sha256(), 0, 0
    with open(path, "w") as f:
        while True:
            q = urllib.parse.urlencode({"$limit": PAGE, "$offset": off, "$order": ":id"})
            for attempt in range(5):
                try:
                    rows = json.load(urllib.request.urlopen(f"{base}?{q}", timeout=300))
                    break
                except Exception:
                    if attempt == 4:
                        raise
                    time.sleep(15 * (attempt + 1))
            for r in rows:
                line = json.dumps(r, sort_keys=True) + "\n"
                f.write(line); h.update(line.encode()); n += 1
            if len(rows) < PAGE:
                break
            off += PAGE
            time.sleep(1)
    meta = {"source": base, "where": None, "order": ":id", "rows": n, "expected_rows": expected,
            "complete": n == expected, "sha256": h.hexdigest(),
            "retrieved_at": datetime.datetime.now(datetime.timezone.utc).isoformat()}
    json.dump(meta, open(path + ".meta.json", "w"), indent=1)
    print(ds, n, expected, flush=True)
