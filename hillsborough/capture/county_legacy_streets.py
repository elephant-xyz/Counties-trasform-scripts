"""Hillsborough County legacy permits: list every permit per street on the County's Building Permit Reports site.

  GET .../PermitReports/Search/GetResults?searchType=Inspections&searchBy=oStreet&searchTerm=<street name>
returns '<address> <permit no.>' rows, at most 1000 per search. Street names come from HCPA situs addresses of
unincorporated parcels (MUNI = U). A street that hits the 1000-row cap is listed in capped.txt so its parcels can be
searched one by one. Raw HTML kept per street. US addresses only.
Usage: county_legacy_streets.py <H> <worker k> <workers n>
"""
import glob, gzip, hashlib, json, os, re, sys, time, zlib
import requests

H = os.path.abspath(sys.argv[1]); K, N = int(sys.argv[2]), int(sys.argv[3])
D = f"{H}/raw/county_legacy"; OUT = f"{D}/street"; os.makedirs(OUT, exist_ok=True)
LOG = open(f"{D}/street.{K}.log", "a")
URL = "https://app.hillsboroughcounty.org/DevelopmentServices/PermitReports/Search/GetResults"
PAUSE = 0.8


def log(*a):
    print(time.strftime("%Y-%m-%d %H:%M:%S"), *a, file=LOG, flush=True)


muni = {}
for f in glob.glob(f"{H}/raw/parcel_ids/pages/*.json.gz"):
    for ft in json.loads(gzip.open(f).read())["features"]:
        a = ft["attributes"]; muni[a["FOLIO"]] = a.get("MUNI")
streets = set()
for r in json.load(gzip.open(f"{H}/raw/situs/hcpa_situs.json.gz", "rt")):
    if muni.get(r["FOLIO"]) != "U":
        continue
    m = re.match(r"^\d+\s+(.+?)(?:\s+(?:UNIT|APT|#)\s*\S+|\s+\d+[A-Z]?)?$", (r.get("SITE_ADDR") or "").strip())
    if m and re.search(r"[A-Z]{2}", m.group(1)):
        streets.add(m.group(1))
streets = sorted(s for s in streets if zlib.crc32(s.encode()) % N == K)
key = lambda s: hashlib.sha1(s.encode()).hexdigest()[:16]
todo = [s for s in streets if not os.path.exists(f"{OUT}/{key(s)}.html.gz")]
log("worker", K, "of", N, "streets", len(streets), "to do", len(todo))
sess = requests.Session(); sess.headers.update({"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", "X-Requested-With": "XMLHttpRequest"})
done = 0
for st in todo:
    wait, tries = 60, 0
    while True:
        try:
            r = sess.get(URL, params={"searchType": "Inspections", "searchBy": "oStreet", "searchTerm": st}, timeout=300)
            if r.status_code == 200 or (r.status_code == 500 and tries >= 1):
                break
            log("http", r.status_code, st)
        except requests.RequestException as e:
            log("network", type(e).__name__, st)
        tries += 1
        time.sleep(5 if tries == 1 else wait); wait = min(wait * 2, 1800)
    rows = r.text.count("<tr") - 1
    if rows >= 1000:
        open(f"{D}/capped.{K}.txt", "a").write(st + "\n")
    with gzip.open(f"{OUT}/{key(st)}.html.gz.tmp", "wt") as g:
        g.write(f"<!-- street: {st} | HTTP {r.status_code} | GET {URL}?searchType=Inspections&searchBy=oStreet&searchTerm={st} -->\n" + r.text)
    os.replace(f"{OUT}/{key(st)}.html.gz.tmp", f"{OUT}/{key(st)}.html.gz")
    done += 1
    if done % 250 == 0:
        log("done", done, "of", len(todo))
    time.sleep(PAUSE)
log("DONE", done)
