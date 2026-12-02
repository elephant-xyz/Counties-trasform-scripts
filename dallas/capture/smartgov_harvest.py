"""Sachse (Granicus SmartGov) permit harvest through the anonymous parcel route, seeded from DCAD.

Per Dallas-County Sachse account (DCAD ACCOUNT_NUM, which SmartGov uses as its parcel number):
  GET /Parcels/ParcelSearch?query=<account>      -> result rows (parcel number + detail GUID)
  GET /Parcels/ParcelDetail/Index/<guid>         -> applications (number, type, status,
                                                    submitted/issued/closed, description)
The detail GUID is taken only from the result row whose parcel number equals the account.
Raw responses + receipts.jsonl under captures/permits/sachse/full/. Resumable; one worker.
The application search needs a login and is not used.

Usage: smartgov_harvest.py            (harvest)
       smartgov_harvest.py parse      (write full/parsed.jsonl from the saved detail pages)
"""
import json, os, sys, time, hashlib, datetime, re, html
import requests, duckdb

WD = os.environ["DALLAS_WORKDIR"]
HOST = "https://ci-sachse-tx.smartgovcommunity.com"
OUT = f"{WD}/captures/permits/sachse/full"
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
DELAY = 1.0


def now():
    return datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def harvest():
    os.makedirs(f"{OUT}/search", exist_ok=True); os.makedirs(f"{OUT}/detail", exist_ok=True)
    recp = f"{OUT}/receipts.jsonl"
    done = {}
    if os.path.exists(recp):
        for ln in open(recp):
            r = json.loads(ln)
            if r["http_status"] == 200 and os.path.exists(f"{OUT}/{r['file']}"):
                done[r["file"]] = r
    rec = open(recp, "a")
    s = requests.Session(); s.headers["User-Agent"] = UA

    def get(path, fn):
        if fn in done:
            return open(f"{OUT}/{fn}", "rb").read()
        backoff = 5
        for attempt in range(7):
            time.sleep(DELAY)
            t = time.time()
            try:
                r = s.get(HOST + path, timeout=90); st = r.status_code
            except requests.RequestException as e:
                st, r = f"exc:{type(e).__name__}", None
            if st == 200:
                b = r.content
                open(f"{OUT}/{fn}", "wb").write(b)
                rr = {"url": HOST + path, "method": "GET", "fetched_at": now(), "http_status": 200, "bytes": len(b),
                      "sha256": hashlib.sha256(b).hexdigest(), "elapsed_s": round(time.time() - t, 3), "file": fn}
                rec.write(json.dumps(rr) + "\n"); rec.flush(); done[fn] = rr
                return b
            print(f"  {fn}: {st}, backoff {backoff}s", flush=True)
            time.sleep(backoff); backoff = min(backoff * 2, 600)
        print(f"giving up on {fn}", flush=True)
        return None

    accts = [r[0] for r in duckdb.sql(f"""select distinct ACCOUNT_NUM from read_csv('{WD}/captures/dcad/x2026cur/ACCOUNT_INFO.CSV', all_varchar=true)
        where PROPERTY_CITY like 'SACHSE%' and DIVISION_CD in ('RES','COM') order by 1""").fetchall()]
    print("accounts", len(accts), flush=True)
    t0 = time.time(); found = 0
    for i, a in enumerate(accts):
        b = get(f"/Parcels/ParcelSearch?query={a}", f"search/{a}.html")
        if b:
            # each result row: <parcel number> ... submitAction( 'Detail/<guid>' )
            m = re.search(re.escape(a) + r".{0,2000}?Detail/([0-9a-f-]{36})", b.decode("utf-8", "replace"), re.S)
            if m:
                found += 1
                get(f"/Parcels/ParcelDetail/Index/{m.group(1)}", f"detail/{a}.html")
        if i % 250 == 0:
            print(f"  {i}/{len(accts)} found {found} {time.time()-t0:.0f}s", flush=True)
    print("sachse finished", found, flush=True)


def text(b):
    t = re.sub(r"<script.*?</script>|<style.*?</style>", " ", b, flags=re.S)
    return html.unescape(re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", t))).strip()


APP = re.compile(r"<a href='(/PermittingPublic/PermitLandingPagePublic/Index/[0-9a-f-]{36})' aria-label='View case [^']*'>(.*?)</a></div>\s*"
                 r"<div>(.*?)</div>\s*<div>(.*?)</div>\s*</div>\s*<div class='col-lg-3'>\s*"
                 r"<div class='row text-warning'>Submitted:(.*?)</div>\s*<div class='row text-warning'>Issued:(.*?)</div>\s*"
                 r"<div class='row text-warning'>Closed:(.*?)</div>(.*?)(?=<div class='row'>\s*<div class='col-lg-7'>|</section>)", re.S)


def mdy(v):
    v = html.unescape(v or "").strip()
    try:
        return datetime.datetime.strptime(v, "%m/%d/%Y").strftime("%Y-%m-%d")
    except ValueError:
        return None


def parse():
    rec = {json.loads(l)["file"]: json.loads(l) for l in open(f"{OUT}/receipts.jsonl")}
    n = 0
    with open(f"{OUT}/parsed.jsonl", "w") as f:
        for fn in sorted(os.listdir(f"{OUT}/detail")):
            acct = fn[:-5]
            raw = open(f"{OUT}/detail/{fn}", encoding="utf-8", errors="replace").read()
            t = text(raw)
            addr = re.search(r"Address:\s*(.*?)\s+SACHSE", t)
            for m in APP.finditer(raw):
                desc = re.search(r"Project Description</h5>\s*</div>\s*<div class='col-lg-12'>(.*?)</div>", m.group(8), re.S)
                f.write(json.dumps({"account": acct, "address": addr.group(1) if addr else None,
                                    "number": text(m.group(2)), "type": text(m.group(3)), "status": text(m.group(4)),
                                    "submitted": mdy(m.group(5)), "issued": mdy(m.group(6)), "closed": mdy(m.group(7)),
                                    "description": text(desc.group(1)) if desc else None, "case_url": HOST + m.group(1),
                                    "request": {"url": rec[f"detail/{fn}"]["url"], "method": "GET"}}) + "\n")
                n += 1
    print("parsed applications", n)


if __name__ == "__main__":
    parse() if sys.argv[1:] == ["parse"] else harvest()
