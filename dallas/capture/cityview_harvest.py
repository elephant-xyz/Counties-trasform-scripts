"""Carrollton CityView Portal permit harvest, seeded by DCAD (Dallas-County) street names.

Phase 1 (locator): GET /CityViewPortal/Permit/LocatorResults?searchValue=<street>&pageNumber=N
   (20 applications per page, "Next" until a short page) -> permitId, application number,
   type, status, location text and property id per application.
Phase 2 (status): GET /CityViewPortal/Permit/Status?permitId=<id> for each application whose
   locator location is in Dallas County (property id is a DCAD 17-char account, or the
   address matches a DCAD Carrollton situs) -> application/issue/final dates, category,
   description. Parsed rows go to full/status_parsed.jsonl.
Raw responses + receipts.jsonl under captures/permits/carrollton/full/. Resumable; one worker.

Usage: cityview_harvest.py locator|status|parse
"""
import json, os, sys, time, hashlib, datetime, random, re, html as H
import requests, duckdb

sys.path.insert(0, os.path.dirname(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "transform"))
from addr_std import std

WD = os.environ["DALLAS_WORKDIR"]
B = "https://cityserve.cityofcarrollton.com/CityViewPortal"
OUT = f"{WD}/captures/permits/carrollton/full"
for d in ("locator", "status"):
    os.makedirs(f"{OUT}/{d}", exist_ok=True)
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
recp = f"{OUT}/receipts.jsonl"
done = {}
if os.path.exists(recp):
    for ln in open(recp):
        r = json.loads(ln)
        if r["http_status"] == 200 and os.path.exists(f"{OUT}/{r['file']}"):
            done[r["file"]] = r
s = requests.Session(); s.headers["User-Agent"] = UA
st = {"delay": 0.3, "warm": False}


def get(path, params, fn, ajax=False, attempts=8, skip=False):
    """attempts: tries before giving up; skip=True logs the page to status_failed.jsonl and returns
    None instead of stopping the run (a few CityView pages return 500 or time out every time)."""
    if fn in done:
        return open(f"{OUT}/{fn}", "rb").read()
    if not st["warm"]:
        s.cookies.clear()  # a stale portal session returns 500 on every page
        s.get(B + "/Permit/Locator", timeout=60); st["warm"] = True
    url = B + path
    for attempt in range(attempts):
        time.sleep(st["delay"])
        t = time.time()
        try:
            r = s.get(url, params=params, headers={"X-Requested-With": "XMLHttpRequest"} if ajax else None, timeout=120)
            code = r.status_code
        except requests.RequestException as e:
            code, r = f"exc:{type(e).__name__}", None
        el = round(time.time() - t, 3)
        if code == 200:
            b = r.content
            open(f"{OUT}/{fn}", "wb").write(b)
            rr = {"url": url, "method": "GET", "params": params, "fetched_at": datetime.datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%SZ"),
                  "http_status": 200, "bytes": len(b), "sha256": hashlib.sha256(b).hexdigest(), "file": fn, "elapsed_s": el}
            with open(recp, "a") as f:
                f.write(json.dumps(rr) + "\n")
            done[fn] = rr
            st["delay"] = max(0.3, st["delay"] * 0.9)
            return b
        if attempt == attempts - 1:
            break
        wait = min(900, 15 * 2 ** attempt) + random.random() * 5
        print(f"  {fn}: status {code} after {el}s, backoff {wait:.0f}s", flush=True)
        st["delay"] = min(10, st["delay"] * 2); st["warm"] = False
        time.sleep(wait)
    if skip:
        print(f"  skipped {fn} after {attempts} attempts (last: {code})", flush=True)
        with open(f"{OUT}/status_failed.jsonl", "a") as f:
            f.write(json.dumps({"file": fn, "url": url, "params": params, "last_status": str(code),
                                "at": datetime.datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%SZ")}) + "\n")
        return None
    raise SystemExit(f"giving up on {fn}")


def safe(x):
    return re.sub(r"[^A-Za-z0-9]+", "_", x).strip("_")[:80]


def text(v):
    return re.sub(r"\s+", " ", H.unescape(re.sub(r"<[^>]+>", " ", v))).strip()


def parse_locator(view):
    out = []
    for li in re.findall(r"<li>(.*?)</li>", view, re.S):
        pid = re.search(r"permitId=(\d+)", li)
        num = re.search(r'id="permitNumber\d+"[^>]*>([^<]+)<', li)
        typ = re.search(r'id="permitType\d+"[^>]*>([^<]+)<', li)
        sta = re.search(r'id="(?:permitStatus|status)\d+"[^>]*>([^<]+)<', li)
        locs = re.findall(r'<span class="basicText">([^<]*)</span>', li)
        if pid:
            out.append({"permitId": int(pid.group(1)), "number": num and num.group(1).strip(), "type": typ and typ.group(1).strip(),
                        "status": sta and sta.group(1).strip(), "locations": [H.unescape(x).strip() for x in locs if x.strip() and x.strip() != "Permit Status"]})
    return out


SITUS = None


def dc_situs():
    global SITUS
    if SITUS is None:
        rows = duckdb.sql(f"""select i.ACCOUNT_NUM, trim(STREET_NUM)||' '||trim(FULL_STREET_NAME) from '{WD}/work/dcad/info_2026cur.parquet' i
            join '{WD}/work/dcad/val_2026cur.parquet' v using(ACCOUNT_NUM) where i.DIVISION_CD<>'BPP' and v.CITY_JURIS_DESC='CARROLLTON'""").fetchall()
        SITUS = ({a for a, _ in rows}, {std(x) for _, x in rows})
    return SITUS


def locator():
    streets = sorted({r[0] for r in duckdb.sql(f"""select distinct trim(FULL_STREET_NAME) from '{WD}/work/dcad/info_2026cur.parquet' i
        join '{WD}/work/dcad/val_2026cur.parquet' v using(ACCOUNT_NUM) where i.DIVISION_CD<>'BPP' and v.CITY_JURIS_DESC='CARROLLTON'
        and trim(coalesce(FULL_STREET_NAME,''))<>''""").fetchall()})
    apps = {}
    t0 = time.time()
    for i, stn in enumerate(streets):
        q = re.sub(r"\s+", " ", stn).title()
        for page in range(0, 2000):
            b = get("/Permit/LocatorResults", {"searchValue": q, "pageNumber": str(page)}, f"locator/{safe(q)}_p{page}.json", ajax=True)
            try:
                view = json.loads(b).get("View") or ""
            except ValueError:
                break
            got = parse_locator(view)
            for a in got:
                apps.setdefault(a["permitId"], a)
            if len(got) < 20 or 'id="bnext"' not in view:
                break
        if i % 20 == 0:
            print(f"  street {i}/{len(streets)} apps {len(apps)} {time.time()-t0:.0f}s", flush=True)
    json.dump(apps, open(f"{OUT}/locator_apps.json", "w"))
    print("locator apps", len(apps), flush=True)


def in_dc(a):
    accts, addrs = dc_situs()
    for x in a["locations"]:
        if x in accts or std(x) in addrs:
            return True
    return False


def status():
    """status [k n]: worker k of n takes every n-th page (default 0 of 1)."""
    k, n = (int(sys.argv[2]), int(sys.argv[3])) if len(sys.argv) >= 4 else (0, 1)
    apps = json.load(open(f"{OUT}/locator_apps.json"))
    todo = sorted((a for a in apps.values() if in_dc(a)), key=lambda a: -a["permitId"])[k::n]
    print(f"worker {k}/{n}: status pages to fetch", len(todo), "of", len(apps), flush=True)
    t0 = time.time()
    failed = []
    for i, a in enumerate(todo):
        fn = f"status/{a['permitId']}.html"
        if get("/Permit/Status", {"permitId": str(a["permitId"])}, fn, attempts=3, skip=True) is None:
            failed.append(a)
        if i % 500 == 0:
            print(f"  status {i}/{len(todo)} {time.time()-t0:.0f}s skipped {len(failed)}", flush=True)
    print(f"status first pass done, retrying {len(failed)} skipped pages", flush=True)
    still = [a for a in failed if get("/Permit/Status", {"permitId": str(a["permitId"])}, f"status/{a['permitId']}.html", attempts=3, skip=True) is None]
    print(f"status finished; {len(still)} pages never loaded (see status_failed.jsonl)", flush=True)


def field(t, label):
    m = re.search(re.escape(label) + r"\s*(.*?)\s*(?=(Application Number:|Application Type:|Application Status:|Property Owner's Full Name:|Category of Work:|Description of Work:|Application Date:|Issued Date:|Expiration Date:|Date Finaled:|Locations|$))", t)
    return m.group(1).strip() if m else None


def mdy(v):
    try:
        return datetime.datetime.strptime(v, "%m/%d/%Y").strftime("%Y-%m-%d")
    except (TypeError, ValueError):
        return None


def parse():
    apps = json.load(open(f"{OUT}/locator_apps.json"))
    n = 0
    with open(f"{OUT}/status_parsed.jsonl", "w") as f:
        for fn, rr in done.items():
            if not fn.startswith("status/"):
                continue
            pid = fn.split("/")[1].split(".")[0]
            raw = open(f"{OUT}/{fn}", encoding="utf-8", errors="replace").read()
            raw = re.sub(r"<script.*?</script>|<style.*?</style>", "", raw, flags=re.S)
            t = text(raw)
            if "Permit Not Found" in t or "Application Number:" not in t:
                continue
            summ = t[t.find("Summary"):]
            a = apps.get(pid, {})
            locs = a.get("locations") or []
            addr = next((x for x in locs if re.match(r"^\d", x) and "," in x), None)
            prop = next((x for x in locs if re.fullmatch(r"[0-9A-Z]{17}", x)), None)
            f.write(json.dumps({"permitId": int(pid), "url": rr["url"], "number": field(summ, "Application Number:"),
                                "type": field(summ, "Application Type:"), "status": field(summ, "Application Status:"),
                                "category": field(summ, "Category of Work:"), "description": field(summ, "Description of Work:"),
                                "applied": mdy(field(summ, "Application Date:")), "issued": mdy(field(summ, "Issued Date:")),
                                "finaled": mdy(field(summ, "Date Finaled:")), "address": addr, "property": prop}) + "\n")
            n += 1
    print("parsed", n, flush=True)


{"locator": locator, "status": status, "parse": parse}[sys.argv[1]]()
