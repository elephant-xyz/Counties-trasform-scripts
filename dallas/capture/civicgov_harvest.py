"""Balch Springs (CivicPlus CivicGov 4.0 Citizen Portal) permit harvest, anonymous routes only.

  GET index.php?r=permits/index&Permits_page=N   -> 10 rows/page: id, DCAD parcel, application #, permit #, status, date
  GET index.php?r=permits/view&id=N              -> permit #, application #, status, parcel, location, permit type,
                                                    file/issued/expiration/renew dates, contractor business name
The search and inspection routes need a login and are not used. Records start 2026 (system go-live).
Raw HTML + receipts.jsonl under captures/permits/balch-springs/. Resumable; one worker.

Usage: civicgov_harvest.py           (harvest)
       civicgov_harvest.py parse     (write parsed.jsonl from the saved pages)
"""
import datetime, hashlib, html, json, os, re, sys, time
import requests

WD = os.environ["DALLAS_WORKDIR"]
BASE = "https://www.civicgov4.com/tx_balchsprings/portal/index.php"
OUT = f"{WD}/captures/permits/balch-springs"
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
DELAY = 0.5


def now():
    return datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def harvest():
    for d in ("list", "detail"):
        os.makedirs(f"{OUT}/{d}", exist_ok=True)
    recp = f"{OUT}/receipts.jsonl"
    done = set()
    if os.path.exists(recp):
        for ln in open(recp):
            r = json.loads(ln)
            if r["http_status"] == 200 and os.path.exists(f"{OUT}/{r['file']}"):
                done.add(r["file"])
    rec = open(recp, "a")
    s = requests.Session(); s.headers["User-Agent"] = UA

    def get(params, fn):
        if fn in done:
            return open(f"{OUT}/{fn}", encoding="utf-8").read()
        for attempt in range(5):
            t = time.time()
            try:
                r = s.get(BASE, params=params, timeout=60)
            except requests.RequestException:
                time.sleep(10 * (attempt + 1)); continue
            if r.status_code == 200:
                break
            time.sleep(10 * (attempt + 1))
        b = r.content
        if r.status_code == 200:
            open(f"{OUT}/{fn}", "wb").write(b)
        rec.write(json.dumps({"url": BASE, "method": "GET", "params": params, "fetched_at": now(),
                              "http_status": r.status_code, "bytes": len(b), "sha256": hashlib.sha256(b).hexdigest(),
                              "file": fn, "elapsed_s": round(time.time() - t, 3)}) + "\n"); rec.flush()
        time.sleep(DELAY)
        r.raise_for_status()
        return r.text

    first = get({"r": "permits/index", "Permits_page": "1"}, "list/page_0001.html")
    total = int(re.search(r"of\s+(\d+)\s+results", first).group(1))
    pages = (total + 9) // 10
    print("results", total, "pages", pages, flush=True)
    ids = []
    for p in range(1, pages + 1):
        t = get({"r": "permits/index", "Permits_page": str(p)}, f"list/page_{p:04d}.html")
        ids += re.findall(r"r=permits/view&(?:amp;)?id=(\d+)", t)
    ids = sorted(set(map(int, ids)))
    print("ids", len(ids), flush=True)
    for n, i in enumerate(ids, 1):
        get({"r": "permits/view", "id": str(i)}, f"detail/{i:06d}.html")
        if n % 200 == 0:
            print("detail", n, "of", len(ids), flush=True)
    print("done")


def text(h):
    h = re.sub(r"(?is)<(script|style).*?</\1>", " ", h)
    return html.unescape(re.sub(r"<[^>]+>", "\n", h))


LIST_F = ["ID", "Parcel Number", "Unit ID", "Application Number", "Permit Number", "Status", "Permit Date"]
DET_F = ["Permit #", "Application #", "Status", "Parcel #", "Location", "City", "State", "Zip", "Permit Type",
         "File Date", "Issued Date", "Expiration Date", "Renew Date", "Contractor Business Name"]


def fields(t, names):
    """Label/value pairs from page text; value is the text up to the next known label."""
    lines = [l.strip() for l in t.split("\n") if l.strip()]
    out, cur = [], None
    for l in lines:
        m = re.match(r"^(" + "|".join(re.escape(n) for n in names) + r")\s*:\s*(.*)$", l)
        if m:
            cur = m.group(1)
            if cur == names[0]:
                out.append({})
            if out:
                out[-1][cur] = m.group(2).strip() or None
        elif cur and out and out[-1].get(cur) is None and not re.match(r"^(Go to page|Community Development)", l):
            out[-1][cur] = l
            cur = None
        else:
            cur = None
    return out


def parse():
    recs = {json.loads(l)["file"]: json.loads(l) for l in open(f"{OUT}/receipts.jsonl") if json.loads(l)["http_status"] == 200}
    lst = {}
    for fn in sorted(f for f in recs if f.startswith("list/")):
        for row in fields(text(open(f"{OUT}/{fn}", encoding="utf-8").read()), LIST_F):
            if row.get("ID"):
                lst[int(row["ID"])] = row
    n = 0
    with open(f"{OUT}/parsed.jsonl", "w") as o:
        for fn in sorted(f for f in recs if f.startswith("detail/")):
            i = int(fn.split("/")[1].split(".")[0])
            t = text(open(f"{OUT}/{fn}", encoding="utf-8").read())
            body = t[t.find("Details"):] if "Details" in t else t
            d = (fields(body, DET_F) or [{}])[0]
            r = recs[fn]
            o.write(json.dumps({"id": i, "list": lst.get(i), "detail": d,
                                "req": {"method": "GET", "url": r["url"], "params": r["params"]}}) + "\n")
            n += 1
    print("parsed", n, "list rows", len(lst))


if __name__ == "__main__":
    parse() if sys.argv[1:] == ["parse"] else harvest()
