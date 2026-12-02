"""Hillsborough County legacy permits: fetch each permit's page from the County's Building Permit Reports site.

  GET https://app.hillsboroughcounty.org/DevelopmentServices/PermitReports/Permit/<number>/Inspections
gives project number, description, address, parcel (folio), issue date, status and the inspection history.
Numbers come from a list file (raw/county_legacy/missing.txt: listed on the site, not in the HCPA copy or the County
Accela export, code cases CE and plan reviews P left out). Raw HTML kept per permit. US addresses only.
Usage: county_legacy_pages.py <H> <list file> <worker k> <workers n>
"""
import gzip, os, sys, time, zlib
from datetime import datetime
from zoneinfo import ZoneInfo
import requests

H = os.path.abspath(sys.argv[1]); LIST = sys.argv[2]; K, N = int(sys.argv[3]), int(sys.argv[4])
D = f"{H}/raw/county_legacy"; OUT = f"{D}/permit"; os.makedirs(OUT, exist_ok=True)
tag = os.path.basename(LIST).split(".")[0]
LOG = open(f"{D}/permit.{tag}.{K}.log", "a")
URL = "https://app.hillsboroughcounty.org/DevelopmentServices/PermitReports/Permit/{}/Inspections"
# Adaptive pace (2026-12-01). Full pace (0.8 s pause, ran for days without trouble) while the site answers fast.
# Slow pace (1.8 s) for 30 minutes after any error or any page slower than 5 s, and every night 20:00-02:00 Florida
# time, when both outages so far began (Nov 29 and Dec 1, about 21:30 Florida).
FAST, SLOW, SLOW_FOR, SLOW_IF = 0.8, 1.8, 1800, 5.0
slow_until = 0.0


def pause():
    h = datetime.now(ZoneInfo("America/New_York")).hour
    return SLOW if time.time() < slow_until or h >= 20 or h < 2 else FAST


def slow_down(why):
    global slow_until
    if time.time() >= slow_until:
        log("slow pace 30 min:", why)
    slow_until = time.time() + SLOW_FOR


def log(*a):
    print(time.strftime("%Y-%m-%d %H:%M:%S"), *a, file=LOG, flush=True)


nums = [l.strip() for l in open(LIST) if l.strip()]
nums = [n for n in nums if zlib.crc32(n.encode()) % N == K]
path = lambda n: f"{OUT}/{n.replace('/', '_')}.html.gz"
todo = [n for n in nums if not os.path.exists(path(n))]
log("worker", K, "of", N, "numbers", len(nums), "to do", len(todo))
s = requests.Session(); s.headers.update({"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)"})
done, retries, t0 = 0, 0, time.time()
for n in todo:
    if os.path.exists(path(n)):  # fetched meanwhile by another run (sample)
        continue
    wait, here = 60, 0
    while True:
        try:
            r = s.get(URL.format(n), timeout=120)
            if r.status_code >= 500:
                slow_down(f"HTTP {r.status_code}")
            elif r.elapsed.total_seconds() > SLOW_IF:
                slow_down(f"{r.elapsed.total_seconds():.1f}s page")
            if r.status_code == 200 and "Project No.:" in r.text:
                break
            if here >= 1 and r.status_code in (200, 404):
                break  # answered, but no permit shown; recorded as is
            # HTTP 500 / 5xx: the site errors on every page during outages (seen 2026-11-29), never saved; wait and retry.
            # Some single permits error on every try while the site is up (SFR00157): after 3 tries, if a known-good page
            # loads, the number goes to permit_500.txt (refetched later) and the worker moves on.
            if here >= 2 and s.get(URL.format("RFG61219"), timeout=120).status_code == 200:
                open(f"{D}/permit_500.txt", "a").write(n + "\n"); log("skip, errors on its own", n); r = None; break
            log("http", r.status_code, n)
        except requests.RequestException as e:
            log("network", type(e).__name__, n); slow_down(type(e).__name__)
        retries += 1; here += 1
        time.sleep(5 if here == 1 else wait); wait = min(wait * 2, 1800)
    if r is None:
        continue
    with gzip.open(path(n) + ".tmp", "wt") as g:
        g.write(f"<!-- GET {URL.format(n)} | HTTP {r.status_code} | fetched {time.strftime('%Y-%m-%dT%H:%M:%S%z')} -->\n" + r.text)
    os.replace(path(n) + ".tmp", path(n))
    done += 1
    if done % 500 == 0:
        log("done", done, "of", len(todo), f"{(time.time() - t0) / done:.2f}s each", "retries", retries)
    time.sleep(pause())
log("DONE", done)
