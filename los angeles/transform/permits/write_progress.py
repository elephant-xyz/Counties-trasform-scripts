#!/usr/bin/env python3
"""Write progress.json (kit pipeline-reporting.md) for every LA city permit download. Reads only files on disk."""
import datetime, glob, gzip, json, os, re, subprocess
P = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
C, A, OUT = P + "/los-angeles-cities", P + "/los-angeles-accela", P + "/los-angeles/sources"
TODAY = datetime.date.today().isoformat(); NOW = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
DATES = ("issued", "applied", "finaled", "opened", "date", "fileDate")
def rows(files):
    for f in files:
        with (gzip.open if f.endswith(".gz") else open)(f, "rt") as h:
            for l in h:
                if l.strip(): yield json.loads(l)
def write(key, status, files, note, records=None):
    ids, lo, hi = set(), None, None
    for r in rows(files):
        n = r.get("permitNumber") or r.get("caseNumber") or r.get("id")
        if n: ids.add(n)
        for k in DATES:
            d = str(r.get(k) or "")[:10]
            if re.fullmatch(r"\d\d/\d\d/\d{4}", d): d = f"{d[6:]}-{d[:2]}-{d[3:5]}"
            if re.fullmatch(r"(19|20)\d\d-\d\d-\d\d", d) and d <= TODAY: lo, hi = min(lo or d, d), max(hi or d, d)
    n = records if records is not None else len(ids)
    if not n: return
    o = {"source_key": key, "state": "CA", "status": status, "records": n, **({"min_date": lo, "max_date": hi} if lo else {}), "note": note, "updated_at": NOW}
    os.makedirs(f"{OUT}/{key}", exist_ok=True); json.dump(o, open(f"{OUT}/{key}/progress.json", "w"), indent=2); print(key, status, n, lo, hi)
nd = lambda c, *p: [f for x in p for f in glob.glob(f"{C}/{c}/{x}/*.ndjson")]
running = subprocess.run(["pgrep", "-fl", "run-city.sh|accela-harvest-all"], capture_output=True, text=True).stdout
CITY = {"norwalk": "norwalk-edgesoft", "lynwood": "lynwood-edgesoft", "claremont": "claremont-hdl-permit-web", "malibu": "malibu-onbase", "rancho-palos-verdes": "rancho-palos-verdes-trakit",
  "temple-city": "temple-city-laserfiche", "long-beach": "long-beach-permits", "west-hollywood": "west-hollywood-trakit", "beverly-hills": "beverly-hills-permits", "torrance": "torrance-permits", "bellflower": "bellflower-laserfiche"}
DETAIL = ("norwalk", "lynwood", "claremont")   # the list has no dates: each permit page is opened
for c, k in CITY.items():
    d = f"{C}/{c}"
    done = os.path.exists(f"{d}/DONE-{'detail' if c in DETAIL else 'list'}.json")
    write("los-angeles-" + k, "mined" if done else "in_progress", nd(c, "list", "detail"), "Downloaded in full. Not packed or uploaded" if done else ("Permit list complete. Opening each permit page for dates" if c in DETAIL else "Downloading"))
for c, k in (("burbank", "burbank-permits"), ("glendale", "glendale-permits")):
    write("los-angeles-" + k, "mined", [f"{C}/archived-reports/{c}.ndjson"], "City monthly permit reports read from the Internet Archive. Not packed or uploaded")
prep = json.load(open(P + "/los-angeles-cities-prep/prep-cities.json"))
for c in ("pico-rivera", "pasadena", "santa-monica"):
    write(prep[c]["sourceKey"], "mined", [f"{P}/los-angeles-cities-prep/prepared/{prep[c]['sourceKey']}.ndjson"], "City open data file. Not packed or uploaded")
log = open(A + "/logs/harvest-all.jsonl").read()
for c in ("downey", "culver-city", "monterey-park", "hermosa-beach", "palmdale", "sierra-madre"):
    done = f'"slug":"{c}","cityDone":true' in log
    note = "Downloaded in full. Not packed or uploaded" if done else "Downloading year by year"
    if c == "palmdale" and done: note = "All the city shows the public: 81 permits. Not packed or uploaded"
    write(f"los-angeles-{c}-accela", "mined" if done else "in_progress", glob.glob(f"{A}/{c}/date-window/**/*.ndjson.gz", recursive=True), note)
ll = A + "/logs/lancaster.jsonl"
done = os.path.exists(ll) and '"allDone":true' in open(ll).read()
write("los-angeles-lancaster-accela", "mined" if done else "in_progress", glob.glob(f"{A}/lancaster/prefix/**/*.ndjson.gz", recursive=True), "Downloaded in full. Not packed or uploaded" if done else "Downloading by permit number")
