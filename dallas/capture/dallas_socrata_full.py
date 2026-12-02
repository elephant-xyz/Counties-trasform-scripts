"""Capture the full City of Dallas Building Permits dataset (Socrata e7gq-4sah, 2018+) with receipts.

Pages of 50,000 rows ordered by :id. Each body is stored gzipped (page_NN.json.gz) because the
workstation disk is nearly full; the receipt's sha256 and bytes are of the uncompressed body as
served. Resumable: a page with a 200 receipt and its file present is skipped.

Usage: dallas_socrata_full.py
"""
import datetime, gzip, hashlib, json, os, time
import requests

WD = os.environ["DALLAS_WORKDIR"]
OUT = f"{WD}/captures/permits/dallas-city-full"
URL = "https://www.dallasopendata.com/resource/e7gq-4sah.json"
PAGE = 50000
os.makedirs(OUT, exist_ok=True)
recp = f"{OUT}/receipts.jsonl"
done = set()
if os.path.exists(recp):
    for ln in open(recp):
        r = json.loads(ln)
        if r["http_status"] == 200 and os.path.exists(f"{OUT}/{r['file']}"):
            done.add(r["file"])

s = requests.Session()
s.headers["User-Agent"] = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0 Safari/537.36"
total = int(s.get(URL, params={"$select": "count(*)"}, timeout=60).json()[0]["count"])
print("source rows", total, flush=True)
got = 0
for i in range((total + PAGE - 1) // PAGE + 1):
    fn = f"page_{i:02d}.json.gz"
    if fn in done:
        got += len(json.loads(gzip.open(f"{OUT}/{fn}").read()))
        continue
    params = {"$select": ":*, *", "$order": ":id", "$limit": str(PAGE), "$offset": str(i * PAGE)}
    for attempt in range(5):
        t = time.time()
        r = s.get(URL, params=params, timeout=300)
        if r.status_code == 200:
            break
        time.sleep(10 * (attempt + 1))
    r.raise_for_status()
    b = r.content
    rows = json.loads(b)
    if not rows:
        break
    with gzip.open(f"{OUT}/{fn}", "wb") as f:
        f.write(b)
    rec = {"url": URL, "method": "GET", "params": params,
           "fetched_at": datetime.datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%SZ"), "http_status": 200,
           "bytes": len(b), "sha256": hashlib.sha256(b).hexdigest(), "file": fn, "encoding_on_disk": "gzip",
           "rows": len(rows), "elapsed_s": round(time.time() - t, 3)}
    with open(recp, "a") as f:
        f.write(json.dumps(rec) + "\n")
    got += len(rows)
    print(fn, len(rows), "cumulative", got, flush=True)
print("captured", got, "of", total)
