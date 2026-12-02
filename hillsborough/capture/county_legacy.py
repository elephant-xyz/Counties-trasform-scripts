"""Hillsborough County legacy permits (1995 to 2021-01-19) from the County's Building Permit Reports site.

The site's search form errors, but the data request it makes answers:
  GET https://app.hillsboroughcounty.org/DevelopmentServices/PermitReports/Search/GetResults
      ?searchType=Inspections&searchBy=oFolio&searchTerm=<nnnnnn.nnnn>
It lists every activity on the parcel (permit / project / case number, status, description), so each permit is linked to
the exact parcel. US addresses only. One request per unincorporated parcel (HCPA MUNI = U); raw HTML kept per folio.
Usage: county_legacy.py <H> <worker k> <workers n> [folio list file, e.g. capped_folios.txt]
"""
import glob, gzip, json, os, sys, time, zlib
import requests

H = os.path.abspath(sys.argv[1]); K, N = int(sys.argv[2]), int(sys.argv[3])
OUT = f"{H}/raw/county_legacy/folio"; os.makedirs(OUT, exist_ok=True)
LOG = open(f"{H}/raw/county_legacy/run.{K}{'.list' if len(sys.argv) > 4 else ''}.log", "a")
URL = "https://app.hillsboroughcounty.org/DevelopmentServices/PermitReports/Search/GetResults"
PAUSE = 0.6


def log(*a):
    print(time.strftime("%Y-%m-%d %H:%M:%S"), *a, file=LOG, flush=True)


folios = []
for f in sorted(glob.glob(f"{H}/raw/parcel_ids/pages/*.json.gz")):
    for ft in json.loads(gzip.open(f).read())["features"]:
        a = ft["attributes"]
        if a.get("MUNI") == "U" and a.get("FOLIO"):
            folios.append(a["FOLIO"])
if len(sys.argv) > 4:
    folios = [l.strip() for l in open(sys.argv[4]) if l.strip()]
folios = [f for f in sorted(set(folios)) if zlib.crc32(f.encode()) % N == K]
todo = [f for f in folios if not os.path.exists(f"{OUT}/{f}.html.gz")]
log("worker", K, "of", N, "folios", len(folios), "to do", len(todo))
s = requests.Session(); s.headers.update({"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", "X-Requested-With": "XMLHttpRequest"})
done, fails, t0 = 0, 0, time.time()
for fo in todo:
    term = f"{fo[:6]}.{fo[6:]}"
    wait, fails_here = 60, 0
    while True:
        try:
            r = s.get(URL, params={"searchType": "Inspections", "searchBy": "oFolio", "searchTerm": term}, timeout=120)
            if r.status_code == 200 and "PARCEL NO" in r.text:
                break
            if r.status_code == 500 and fails_here >= 1:
                break  # the site answers 500 for some parcels on every try (seen on parcels without activity); recorded as such
            log("http", r.status_code, fo, r.text[:80].replace("\n", " "))
        except requests.RequestException as e:
            log("network", type(e).__name__, fo)
        fails += 1; fails_here += 1
        time.sleep(5 if fails_here == 1 else wait); wait = min(wait * 2, 1800)
    with gzip.open(f"{OUT}/{fo}.html.gz.tmp", "wt") as g:
        g.write(("<!-- HTTP 500 -->\n" if r.status_code == 500 else "") + f"<!-- GET {URL}?searchType=Inspections&searchBy=oFolio&searchTerm={term} fetched {time.strftime('%Y-%m-%dT%H:%M:%S%z')} -->\n" + r.text)
    os.replace(f"{OUT}/{fo}.html.gz.tmp", f"{OUT}/{fo}.html.gz")
    done += 1
    if done % 1000 == 0:
        log("done", done, "of", len(todo), f"{(time.time() - t0) / done:.2f}s each", "retries", fails)
    time.sleep(PAUSE)
log("DONE", done)
