"""MyGov public-portal permit harvest, address-seeded from DCAD situs (one adapter, all tenants).

Per tenant (sequential; one worker for the shared host public.mygov.us):
  GET  /<slug>/lookup                         session cookie scopes the city
  POST /<slug>/getLookupResults {address_search: <street>}    <=100 hits
       if a street returns 100 hits (cap), re-query each DCAD situs "<num> <street>"
  POST /oac/home/getLocationModuleProjects {module: pi, location_id}   project list
       (title, status, created/completed dates, code_id, description: enough for the
       property_improvement fields, so project detail calls are skipped)
Raw responses + receipts.jsonl under captures/permits/<key>/full/. Resumable.

Usage: mygov_harvest.py <key> [<key> ...]
"""
import json, os, sys, time, hashlib, datetime, random, re
import requests, duckdb

WD = os.environ["DALLAS_WORKDIR"]
T = {"rowlett": ("rowlett_tx", "ROWLETT"), "university-park": ("universitypark_tx", "UNIVERSITY PARK"),
     "lancaster-tx": ("lancaster_tx", "LANCASTER"), "wilmer": ("wilmer_tx", "WILMER"), "ferris": ("ferris_tx", "FERRIS")}
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
HOST = "https://public.mygov.us"
AJAX = {"X-Requested-With": "XMLHttpRequest", "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8"}


def safe(s):
    return re.sub(r"[^A-Za-z0-9]+", "_", s).strip("_")[:80]


def run(key):
    slug, juris = T[key]
    out = f"{WD}/captures/permits/{key}/full"
    os.makedirs(f"{out}/lookup", exist_ok=True); os.makedirs(f"{out}/projects", exist_ok=True)
    recp = f"{out}/receipts.jsonl"
    done = {}
    if os.path.exists(recp):
        for ln in open(recp):
            r = json.loads(ln)
            if r["http_status"] == 200 and os.path.exists(f"{out}/{r['file']}"):
                done[r["file"]] = r
    rec = open(recp, "a")
    s = requests.Session(); s.headers["User-Agent"] = UA
    state = {"delay": 0.3, "session": False}

    def call(method, path, fn, data=None):
        if fn in done:
            return open(f"{out}/{fn}", "rb").read()
        if not state["session"]:
            s.get(f"{HOST}/{slug}/lookup", timeout=60); state["session"] = True
        url = HOST + path
        for attempt in range(8):
            time.sleep(state["delay"])
            t = time.time()
            try:
                r = s.request(method, url, data=data, headers=AJAX if method == "POST" else None, timeout=120)
                st = r.status_code
            except requests.RequestException as e:
                st, r = f"exc:{type(e).__name__}", None
            el = round(time.time() - t, 3)
            if st == 200:
                b = r.content
                open(f"{out}/{fn}", "wb").write(b)
                rr = {"url": url, "method": method, "headers": {"content-type": AJAX["Content-Type"]} if data else None,
                      "params": data, "fetched_at": datetime.datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%SZ"),
                      "http_status": 200, "bytes": len(b), "sha256": hashlib.sha256(b).hexdigest(), "file": fn, "elapsed_s": el}
                rec.write(json.dumps(rr) + "\n"); rec.flush(); done[fn] = rr
                state["delay"] = max(0.3, state["delay"] * 0.9)
                return b
            wait = min(900, 15 * 2 ** attempt) + random.random() * 5
            print(f"  {fn}: status {st} after {el}s, backoff {wait:.0f}s", flush=True)
            state["delay"] = min(10, state["delay"] * 2)
            state["session"] = False
            time.sleep(wait)
        raise SystemExit(f"giving up on {fn}")

    situs = duckdb.sql(f"""select distinct trim(i.FULL_STREET_NAME) st, trim(i.STREET_NUM) num
        from '{WD}/work/dcad/info_2026cur.parquet' i join '{WD}/work/dcad/val_2026cur.parquet' v using(ACCOUNT_NUM)
        where i.DIVISION_CD<>'BPP' and v.CITY_JURIS_DESC='{juris}' and trim(coalesce(i.FULL_STREET_NAME,''))<>''""").fetchall()
    streets = {}
    for st, num in situs:
        streets.setdefault(st, set()).add(num)
    print(key, "streets", len(streets), "addresses", len(situs), flush=True)
    locs = {}
    t0 = time.time()
    for i, st in enumerate(sorted(streets)):
        hits = json.loads(call("POST", f"/{slug}/getLookupResults", f"lookup/st_{safe(st)}.json", {"address_search": st.title()}) or b"[]")
        if len(hits) >= 100:
            for num in sorted(n for n in streets[st] if n):
                q = f"{num} {st.title()}"
                hits += json.loads(call("POST", f"/{slug}/getLookupResults", f"lookup/ad_{safe(q)}.json", {"address_search": q}) or b"[]")
        for h in hits:
            locs[h["location_id"]] = h["address"]
        if i % 25 == 0:
            print(f"  lookup {i}/{len(streets)} locations {len(locs)} {time.time()-t0:.0f}s", flush=True)
    json.dump(locs, open(f"{out}/locations.json", "w"))
    print(key, "locations", len(locs), flush=True)
    for i, lid in enumerate(sorted(locs)):
        call("POST", "/oac/home/getLocationModuleProjects", f"projects/{lid}_pi.json", {"module": "pi", "location_id": lid})
        if i % 500 == 0:
            print(f"  projects {i}/{len(locs)} {time.time()-t0:.0f}s", flush=True)
    print(key, "finished", flush=True)


for k in sys.argv[1:]:
    run(k)
