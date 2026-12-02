"""Tampa Accela (aca-prod.accela.com/TAMPA) permit harvest, resumable.

list   : one general search per day (date = record opened), every result page; writes raw/tampa_accela/list/<YYYY-MM-DD>.json
detail : CapDetail page for each listed record that is a permit, not already in the HCPA copy; writes raw/tampa_accela/detail/<num>.html.gz

Usage: tampa_accela.py <H> list <from YYYY-MM-DD> <to YYYY-MM-DD>
       tampa_accela.py <H> detail
Polite: one request at a time per process, pause between requests, long back-off on 403/429 (Cloudflare).
"""
import datetime, glob, gzip, json, os, re, sys, time
import requests
from bs4 import BeautifulSoup

H = os.path.abspath(sys.argv[1]); MODE = sys.argv[2]
OUT = f"{H}/raw/tampa_accela"; os.makedirs(f"{OUT}/list", exist_ok=True); os.makedirs(f"{OUT}/detail", exist_ok=True)
BASE = "https://aca-prod.accela.com/TAMPA/Cap/CapHome.aspx?module=Building&TabName=Building"
HDR = {"Referer": BASE, "Origin": "https://aca-prod.accela.com"}
PAUSE = 2.5
LOG = open(f"{OUT}/{MODE}.log", "a")
STATS = {"requests": 0, "bytes": 0, "backoffs": 0}


def log(*a):
    print(time.strftime("%Y-%m-%d %H:%M:%S"), *a, file=LOG, flush=True)


def session():
    s = requests.Session(); s.headers["User-Agent"] = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15"
    return s


def call(s, method, url, **kw):
    wait = 600; blocks = 0
    while blocks < 12:
        try:
            r = s.request(method, url, timeout=180, **kw)
        except requests.RequestException as e:  # connection drops: retry forever, every minute
            log("network", type(e).__name__, "retry in 300s"); time.sleep(300); continue
        STATS["requests"] += 1; STATS["bytes"] += len(r.content)
        if r.status_code in (403, 429, 503) or "error code: 1015" in r.text[:200]:
            STATS["backoffs"] += 1
            blocks += 1
            log("blocked", r.status_code, f"backing off {wait}s"); time.sleep(wait); wait = min(wait * 2, 3600); continue
        time.sleep(PAUSE)
        if STATS["requests"] % 40 == 0:  # regular cool-down: stay well under Cloudflare's rolling window
            time.sleep(90)
        return r
    raise SystemExit(f"gave up after repeated blocks on {url}")


def fields(soup):
    form = soup.find("form"); f = {}
    for i in form.find_all("input"):
        n = i.get("name"); t = (i.get("type") or "text").lower()
        if n and t not in ("submit", "button", "image", "checkbox", "radio"):
            f[n] = i.get("value", "")
    for sel in form.find_all("select"):
        o = sel.find("option", selected=True) or sel.find("option")
        f[sel.get("name")] = o.get("value", "") if o else ""
    return f


def rows(soup):
    out = []
    for tr in soup.select("tr.ACA_TabRow_Odd, tr.ACA_TabRow_Even"):
        a = tr.find("a", href=re.compile("CapDetail"))
        cells = [re.sub(r"\s+", " ", td.get_text(" ")).strip() for td in tr.find_all("td")]
        cells = [c for c in cells if c]
        if not a:
            continue
        num = a.get_text(strip=True)
        i = cells.index(num) if num in cells else 1
        out.append({"number": num, "date": cells[0] if cells else None, "type": cells[i + 1] if i + 1 < len(cells) else None,
                    "address": cells[i + 2] if i + 2 < len(cells) else None, "cells": cells,
                    "href": a["href"].replace("&amp;", "&")})
    return out


def list_day(s, day):
    d = day.strftime("%m/%d/%Y")
    soup = BeautifulSoup(call(s, "GET", BASE).text, "html.parser"); f = fields(soup)
    p = "ctl00$PlaceHolderMain$generalSearchForm$"
    f[p + "txtGSStartDate"] = d; f[p + "txtGSEndDate"] = d
    f["__EVENTTARGET"] = "ctl00$PlaceHolderMain$btnNewSearch"; f["__EVENTARGUMENT"] = ""
    recs, pages, seen_pages = {}, 0, set()
    while True:
        r = call(s, "POST", BASE, data=f, headers=HDR); soup = BeautifulSoup(r.text, "html.parser"); pages += 1
        rs = rows(soup)
        txt = soup.get_text(" ")
        if not rs:
            if re.search(r"no records|returned no results", txt, re.I):
                break
            if "Record Details" in txt or "CapDetail" in r.url:  # a single hit opens its detail page directly
                m = re.search(r"Record\s+([A-Z][A-Z0-9\-]+)\s*:", txt)
                if m:
                    recs[m.group(1)] = {"number": m.group(1), "date": d, "type": None, "single_redirect": r.url}
                break
            raise RuntimeError(f"{day}: page {pages} has no rows and no 'no records' message")
        for x in rs:
            recs[x["number"]] = x
        nxt = [a for a in soup.find_all("a") if a.get_text(strip=True).startswith("Next")]
        if not nxt:
            break
        m = re.search(r"__doPostBack\('([^']+)','([^']*)'\)", nxt[0].get("href", "").replace("&#39;", "'"))
        if not m or (m.group(1), m.group(2)) in seen_pages and pages > 1 and len(rs) == 0:
            break
        f = fields(soup); f["__EVENTTARGET"], f["__EVENTARGUMENT"] = m.group(1), m.group(2)
        if pages > 400:
            raise RuntimeError(f"{day}: more than 400 pages")
    showing = re.search(r"Showing [\d\-]+ of ([\d,+]+)", BeautifulSoup(r.text, "html.parser").get_text(" "))
    return list(recs.values()), pages


def do_list(a, b):
    s = session(); day = datetime.date.fromisoformat(a); end = datetime.date.fromisoformat(b)
    while day <= end:
        path = f"{OUT}/list/{day}.json"
        if not os.path.exists(path):
            t0 = time.time()
            try:
                recs, pages = list_day(s, day)
            except RuntimeError as e:
                log("ERROR", e); s = session(); time.sleep(30); continue
            json.dump({"day": str(day), "pages": pages, "records": recs, "fetched_at": datetime.datetime.utcnow().isoformat() + "Z"}, open(path + ".tmp", "w"))
            os.replace(path + ".tmp", path)
            log(day, "records", len(recs), "pages", pages, f"{time.time() - t0:.0f}s", "req", STATS["requests"], "MB", round(STATS["bytes"] / 1e6, 1))
        day += datetime.timedelta(days=1)
    log("LIST DONE", a, b, json.dumps(STATS))


SKIP_TYPE = re.compile(r"Add Contractor|Add Contact|Extension|Plan Revision|Revision to|Certificate of Occupancy|Certificate of Completion", re.I)
SKIP_PREFIX = ("BLDLP-", "BLDEXT-", "BLDCO-", "BLDCC-")


def hcpa_tampa_numbers():
    txt = f"{H}/hcpa_tampa_numbers.txt"
    if os.path.exists(txt):
        return {l.strip() for l in open(txt) if l.strip()}
    nums = set()
    for f in glob.glob(f"{H}/raw/permits/pages/*"):
        for ft in json.loads(gzip.open(f).read())["features"]:
            a = ft["attributes"]
            if a.get("AGENCY_ID") == "A" and a.get("PERMIT_NUM"):
                nums.add(a["PERMIT_NUM"].strip().upper())
    return nums


def do_detail():
    have = hcpa_tampa_numbers(); log("HCPA Tampa numbers", len(have))
    s = session(); idle = 0
    while True:
        todo = []
        for p in sorted(glob.glob(f"{OUT}/list/*.json")):
            for r in json.load(open(p))["records"]:
                n = r["number"].upper()
                if n in have or n.startswith(SKIP_PREFIX) or SKIP_TYPE.search(r.get("type") or ""):
                    continue
                if os.path.exists(f"{OUT}/detail/{n}.html.gz"):
                    continue
                todo.append(r)
        if not todo:
            if os.path.exists(f"{OUT}/list.done"):
                log("DETAIL DONE", json.dumps(STATS)); return
            idle += 1; time.sleep(300); continue
        if len(sys.argv) > 3:
            k, n = map(int, sys.argv[3].split("/"))
            import zlib
            todo = [r for r in todo if zlib.crc32(r["number"].upper().encode()) % n == k]
        for r in todo:
            url = requests.compat.urljoin(BASE, r.get("href") or r.get("single_redirect"))
            resp = call(s, "GET", url, headers={"Referer": BASE})
            if r["number"].upper() not in resp.text.upper():
                log("detail mismatch", r["number"]); continue
            soup = BeautifulSoup(resp.text, "html.parser")
            main = soup.find(id="ctl00_PlaceHolderMain_dvContent") or soup.find(id="mainContent") or soup.body
            for t in main.find_all(["script", "style"]):
                t.decompose()
            head = soup.find(id="ctl00_PlaceHolderMain_lblPermitNumber")
            keep = f"<!-- {url} fetched {datetime.datetime.utcnow().isoformat()}Z -->\n" + str(main)
            with gzip.open(f"{OUT}/detail/{r['number'].upper()}.html.gz.tmp", "wt") as g:
                g.write(keep)
            os.replace(f"{OUT}/detail/{r['number'].upper()}.html.gz.tmp", f"{OUT}/detail/{r['number'].upper()}.html.gz")
            if STATS["requests"] % 500 == 0:
                log("details", STATS["requests"], "MB", round(STATS["bytes"] / 1e6, 1))


def wanted(r, have):
    n = r["number"].upper()
    return not (n in have or n.startswith(SKIP_PREFIX) or SKIP_TYPE.search(r.get("type") or "")
                or os.path.exists(f"{OUT}/detail/{n}.html.gz"))


def fetch_detail(s, r):
    url = requests.compat.urljoin(BASE, r.get("href") or r.get("single_redirect"))
    resp = call(s, "GET", url, headers={"Referer": BASE})
    n = r["number"].upper()
    if n not in resp.text.upper():
        log("detail mismatch", n); return
    soup = BeautifulSoup(resp.text, "html.parser")
    main = soup.find(id="ctl00_PlaceHolderMain_dvContent") or soup.find(id="mainContent") or soup.body
    for t in main.find_all(["script", "style"]):
        t.decompose()
    with gzip.open(f"{OUT}/detail/{n}.html.gz.tmp", "wt") as g:
        g.write(f"<!-- {url} fetched {datetime.datetime.utcnow().isoformat()}Z -->\n" + str(main))
    os.replace(f"{OUT}/detail/{n}.html.gz.tmp", f"{OUT}/detail/{n}.html.gz")


def do_both(a, b):
    """One polite process: list a day, then fetch that day's missing permit details."""
    have = hcpa_tampa_numbers(); log("HCPA Tampa numbers", len(have))
    s = session(); day = datetime.date.fromisoformat(a); end = datetime.date.fromisoformat(b)
    while day <= end:
        path = f"{OUT}/list/{day}.json"
        if not os.path.exists(path):
            try:
                recs, pages = list_day(s, day)
            except RuntimeError as e:
                log("ERROR", e); s = session(); time.sleep(60); continue
            json.dump({"day": str(day), "pages": pages, "records": recs, "fetched_at": datetime.datetime.utcnow().isoformat() + "Z"}, open(path + ".tmp", "w"))
            os.replace(path + ".tmp", path)
        recs = json.load(open(path))["records"]
        todo = [r for r in recs if wanted(r, have)]
        t0 = time.time()
        for r in todo:
            fetch_detail(s, r)
        log(day, "records", len(recs), "details", len(todo), f"{time.time() - t0:.0f}s", "req", STATS["requests"], "MB", round(STATS["bytes"] / 1e6, 1), "backoffs", STATS["backoffs"])
        day += datetime.timedelta(days=1)
    log("BOTH DONE", a, b, json.dumps(STATS))


if MODE == "both":
    do_both(sys.argv[3], sys.argv[4])
elif MODE == "list":
    do_list(sys.argv[3], sys.argv[4])
    if len(sys.argv) > 5 and sys.argv[5] == "--mark-done":
        open(f"{OUT}/list.done", "w").write("1")
elif MODE == "detail":
    do_detail()
