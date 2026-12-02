"""Plant City MaintStar public record search harvest (anonymous, JSON).

Permits are numbered MMYY-NNNNN. One search per month prefix, paged 100 at a time; every returned item
(projects and their inspections) is kept raw per month in raw/plantcity_maintstar/<MMYY>.json.
Usage: plantcity_maintstar.py <H> <from YYYY-MM> <to YYYY-MM>
"""
import datetime, json, os, sys, time
import requests

H = os.path.abspath(sys.argv[1]); OUT = f"{H}/raw/plantcity_maintstar"; os.makedirs(OUT, exist_ok=True)
API = "https://h8.maintstar.co/plantcity/api/Public/Record/Search"
LOG = open(f"{OUT}/run.log", "a")
s = requests.Session(); s.headers["User-Agent"] = "Mozilla/5.0 (Macintosh)"


def log(*a):
    print(time.strftime("%Y-%m-%d %H:%M:%S"), *a, file=LOG, flush=True)


def get(params):
    for attempt in range(20):
        try:
            r = s.get(API, params=params, timeout=120)
            if r.status_code == 200:
                time.sleep(1)
                return r.json()
            log("http", r.status_code, params)
        except (requests.RequestException, ValueError) as e:
            log("error", type(e).__name__, params)
        time.sleep(min(60 * (attempt + 1), 600))
    raise SystemExit(f"gave up on {params}")


y, m = map(int, sys.argv[2].split("-")); ey, em = map(int, sys.argv[3].split("-"))
while (y, m) <= (ey, em):
    prefix = f"{m:02d}{y % 100:02d}-"
    path = f"{OUT}/{m:02d}{y % 100:02d}.json"
    if not os.path.exists(path):
        items, skip = [], 0
        while True:
            d = get({"query": prefix, "skip": skip, "take": 100})["data"]
            items += d
            if len(d) < 100:
                break
            skip += 100
            if skip > 50000:
                raise SystemExit(f"{prefix}: runaway paging")
        json.dump({"prefix": prefix, "items": items, "fetched_at": datetime.datetime.utcnow().isoformat() + "Z"}, open(path + ".tmp", "w"))
        os.replace(path + ".tmp", path)
        proj = [x for x in items if x.get("msValue", "").startswith("Project:") and x.get("number", "").startswith(prefix)]
        log(prefix, "items", len(items), "projects", len(proj), "building", sum(x.get("projectType") == "ProjectType:903" for x in proj))
    m += 1
    if m == 13:
        y, m = y + 1, 1
log("DONE")
