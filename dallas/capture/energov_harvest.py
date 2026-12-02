"""Tyler EnerGov CSS list-level permit harvest (one shared adapter for every tenant).

Global search (SearchModule=1) is capped at the 10,000-row Elasticsearch window and ignores
date filters, so the list is partitioned with the permit search (SearchModule=2,
FilterModule=1, PermitTypeId/PermitStatusId="none") by ApplyDate windows, split
recursively until each window has <= WINDOW_MAX rows. Rows with no ApplyDate are picked up by
IssueDate windows, then by global asc+desc sorts. Windows overlap by one day; rows are
deduplicated by CaseId downstream.

Every request is saved raw with a receipts.jsonl line (url, method, headers, params,
fetched_at, http_status, bytes, sha256, file, elapsed_s). A page whose file + receipt exist
is skipped, so the run resumes. One worker per host; back off on 429/5xx.

Usage: energov_harvest.py <key>        (key from TENANTS)
"""
import json, os, sys, time, hashlib, datetime, random
import requests

WD = os.environ["DALLAS_WORKDIR"]
TENANTS = {
    "mesquite": "https://energov.cityofmesquite.com/EnerGov_Prod/SelfService",
    "coppell": "https://energovcss.coppelltx.gov/EnerGovProd/SelfService",
    "cedar-hill-tx": "https://cedarhilltx-energovpub.tylerhost.net/apps/selfservice",
    "duncanville-tx": "https://selfservice.duncanville.com/energov_prod/selfservice",
    "addison": "https://egov.addisontx.gov/energov_prod/selfservice",
    "desoto-tx": "https://cityofdesototx-energovweb.tylerhost.net/apps/selfservice",
    "farmers-branch-energov": "https://egselfservice.farmersbranchtx.gov/EnerGov_Prod/SelfService",
    "grand-prairie-energov": "https://egov.gptx.org/EnerGov_Prod/SelfService",
    "dfw-airport": "https://dfwairporttx-energovpub.tylerhost.net/Apps/SelfService",
}
PAGE = 1000
WINDOW_MAX = 9000
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"

key = sys.argv[1]
# optional second worker on the same host (only after a throughput check): <key> <worker> <year_from> <year_to>
WORKER = sys.argv[2] if len(sys.argv) > 2 else ""
YFROM, YTO = (int(sys.argv[3]), int(sys.argv[4])) if len(sys.argv) > 4 else (None, None)
BASE = TENANTS[key]
OUT = f"{WD}/captures/permits/{key}/list_full"
os.makedirs(OUT, exist_ok=True)
REC = open(f"{OUT}/receipts{('_' + WORKER) if WORKER else ''}.jsonl", "a")
done = set()


def load_done():
    import glob as _g
    for rp in _g.glob(f"{OUT}/receipts*.jsonl"):
        for ln in open(rp):
            r = json.loads(ln)
            if r["http_status"] == 200 and os.path.exists(f"{OUT}/{r['file']}"):
                done.add(r["file"])


load_done()
S = requests.Session()
S.headers.update({"User-Agent": UA, "Accept": "application/json, text/plain, */*"})
delay = 0.5


def call(method, path, fn, body=None, headers=None):
    global delay
    if fn not in done and fn.startswith(("ApplyDate_", "IssueDate_")):
        load_done()   # another worker may have fetched it
    if fn in done:
        return json.load(open(f"{OUT}/{fn}"))
    url = BASE + path
    for attempt in range(8):
        time.sleep(delay)
        t = time.time()
        try:
            r = S.request(method, url, json=body, headers=headers, timeout=120)
            st = r.status_code
        except requests.RequestException as e:
            st, r = f"exc:{type(e).__name__}", None
        el = round(time.time() - t, 3)
        if st == 200 and path.endswith("/search") and b'"Success":false' in r.content[:400]:
            st = "api_error"
        if st == 200:
            b = r.content
            open(f"{OUT}/{fn}", "wb").write(b)
            REC.write(json.dumps({"url": url, "method": method, "headers": headers, "params": body,
                                  "fetched_at": datetime.datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%SZ"),
                                  "http_status": 200, "bytes": len(b), "sha256": hashlib.sha256(b).hexdigest(),
                                  "file": fn, "elapsed_s": el}) + "\n")
            REC.flush(); done.add(fn)
            delay = max(0.5, delay * 0.9)
            return json.loads(b)
        wait = min(900, 15 * 2 ** attempt) + random.random() * 5
        print(f"  {fn}: status {st} after {el}s, backoff {wait:.0f}s", flush=True)
        if st in (429, 503) or (isinstance(st, int) and st >= 500) or not isinstance(st, int):
            delay = min(10, delay * 2)
        time.sleep(wait)
    raise SystemExit(f"giving up on {fn}")


tl = call("GET", "/api/tenants/gettenantslist", "tenants.json")
ten = next(t for t in tl["Result"] if t.get("IsActive", True))
tname = ten.get("TenantName")
H = {"tenantId": str(ten.get("TenantID")), "tenantName": tname, "Tyler-TenantUrl": tname, "Tyler-Tenant-Culture": "en-US",
     "Content-Type": "application/json;charset=UTF-8"}
crit = call("GET", "/api/energov/search/criteria", "criteria.json", headers=H)["Result"]


def body(module, filt, pc=None, page=1, ps=PAGE, sort="IssueDate", asc=True):
    b = json.loads(json.dumps(crit))
    b.update(Keyword="", ExactMatch=True, SearchModule=module, FilterModule=filt, PageNumber=page, PageSize=ps,
             SortBy=sort, SortAscending=asc)
    if pc is not None:
        b["PermitCriteria"].update(pc)
        b["PermitCriteria"].update(PageNumber=page, PageSize=ps, SortBy=sort, SortAscending=asc)
    return b


def search(fn, b):
    j = call("POST", "/api/energov/search/search", fn, body=b, headers=H)
    res = j.get("Result") or {}
    return res.get("TotalFound") or 0, res.get("EntityResults") or []


total, _ = search("total_global.json", body(1, 2, ps=10))
print(key, "tenant", tname, "global permits", total, flush=True)

D = lambda d: d.strftime("%Y-%m-%d")


def harvest_window(field, a, b, depth=0):
    pc = {"PermitTypeId": "none", "PermitStatusId": "none", f"{field}From": D(a) + "T00:00:00.000Z",
          f"{field}To": D(b) + "T00:00:00.000Z"}
    tag = f"{field}_{D(a)}_{D(b)}"
    sort = "IssueDate" if field == "IssueDate" else "PermitNumber"   # SortBy=ApplyDate returns HTTP-500 bodies
    n, rows = search(f"{tag}_p1.json", body(2, 1, pc, sort=sort))
    if n > WINDOW_MAX and (b - a).days > 1:
        mid = a + (b - a) / 2
        mid = datetime.datetime(mid.year, mid.month, mid.day)
        harvest_window(field, a, mid, depth + 1)
        harvest_window(field, mid, b, depth + 1)   # one-day overlap at the split; dedupe by CaseId
        return
    pages = (min(n, 10000) + PAGE - 1) // PAGE
    for p in range(2, pages + 1):
        search(f"{tag}_p{p}.json", body(2, 1, pc, page=p, sort=sort))
    if n > 10000:   # single-day window above the ES cap: read the tail with the reverse sort
        for p in range(1, (min(n - 10000, 10000) + PAGE - 1) // PAGE + 1):
            search(f"{tag}_desc_p{p}.json", body(2, 1, pc, page=p, sort=sort, asc=False))
    print(f"  {tag}: {n} rows, {pages} pages", flush=True)


SEEN = set()


def union():
    for f in sorted(done):
        if f.startswith(("ApplyDate_", "IssueDate_")) and f not in SEEN:
            SEEN.add(f)
            for x in (json.load(open(f"{OUT}/{f}")).get("Result") or {}).get("EntityResults") or []:
                IDS.add(x["CaseId"])
    return len(IDS)


IDS = set()
for field in ("ApplyDate", "IssueDate"):
    if field == "IssueDate" and union() >= total:
        print("  ApplyDate windows cover the reported total; IssueDate pass skipped", flush=True)
        continue
    start = datetime.datetime(1900, 1, 1)
    yrs = [start, datetime.datetime(1990, 1, 1)] + [datetime.datetime(y, 1, 1) for y in range(1991, 2029)] + [datetime.datetime(2100, 1, 1)]
    for a, b in zip(yrs, yrs[1:]):
        if YFROM and not (YFROM <= a.year < YTO):
            continue
        harvest_window(field, a, b)
    if YFROM:
        break
if YFROM:
    print(key, WORKER, "range finished", flush=True); sys.exit(0)
# global sorts catch rows that have neither date
print("  union after date windows", union(), "of", total, flush=True)
for sort in (() if union() >= total else ("IssueDate", "PermitNumber")):
    for asc in (True, False):
        for p in range(1, 11):
            n, rows = search(f"global_{sort}_{'asc' if asc else 'desc'}_p{p}.json", body(1, 2, page=p, sort=sort, asc=asc))
            if len(rows) < PAGE:
                break
print(key, "finished", flush=True)
