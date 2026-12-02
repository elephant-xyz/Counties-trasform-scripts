"""Accela Citizen Access bulk listing via the portal's own "Download results" export (one CSV per month).

Per month: GET search page, POST date-range search, async POST the export button, GET Export2CSV.ashx.
Writes raw/<agency>_accela/export/<YYYY-MM>.csv. Resumable; polite (pause between requests, long back-off on blocks).
Usage: accela_export.py <H> <AGENCY> <from YYYY-MM> <to YYYY-MM>
"""
import calendar, csv, io, os, re, sys, time
import requests
from bs4 import BeautifulSoup

H = os.path.abspath(sys.argv[1]); AG = sys.argv[2]
OUT = f"{H}/raw/{AG.lower()}_accela/export"; os.makedirs(OUT, exist_ok=True)
BASE = f"https://aca-prod.accela.com/{AG}/Cap/CapHome.aspx?module=Building&TabName=Building"
HDR = {"Referer": BASE, "Origin": "https://aca-prod.accela.com"}
EXPORT = "ctl00$PlaceHolderMain$dgvPermitList$gdvPermitList$gdvPermitListtop4btnExport"
LOG = open(f"{OUT}/run.log", "a")
PAUSE = 4


def log(*a):
    print(time.strftime("%Y-%m-%d %H:%M:%S"), *a, file=LOG, flush=True)


def call(s, method, url, **kw):
    wait = 600
    for _ in range(12):
        try:
            r = s.request(method, url, timeout=600, **kw)
        except requests.RequestException as e:
            log("network", type(e).__name__, "retry in 300s"); time.sleep(300); continue
        if r.status_code in (403, 429, 503) or "error code: 1015" in r.text[:200]:
            log("blocked", r.status_code, f"backing off {wait}s"); time.sleep(wait); wait = min(wait * 2, 3600); continue
        time.sleep(PAUSE)
        return r
    raise SystemExit("gave up after repeated blocks")


def fields(html):
    form = BeautifulSoup(html, "html.parser").find("form"); f = {}
    for i in form.find_all("input"):
        n = i.get("name"); t = (i.get("type") or "text").lower()
        if n and t not in ("submit", "button", "image", "checkbox", "radio"):
            f[n] = i.get("value", "")
    for sel in form.find_all("select"):
        o = sel.find("option", selected=True) or sel.find("option")
        f[sel.get("name")] = o.get("value", "") if o else ""
    return f


def export(start, end):
    s = requests.Session(); s.headers["User-Agent"] = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)"
    f = fields(call(s, "GET", BASE).text)
    p = "ctl00$PlaceHolderMain$generalSearchForm$"
    f[p + "txtGSStartDate"] = start; f[p + "txtGSEndDate"] = end
    f["__EVENTTARGET"] = "ctl00$PlaceHolderMain$btnNewSearch"; f["__EVENTARGUMENT"] = ""
    r = call(s, "POST", BASE, data=f, headers=HDR)
    txt = BeautifulSoup(r.text, "html.parser").get_text(" ")
    if re.search(r"no records|returned no results", txt, re.I) and "Showing" not in txt:
        return "", 0
    f = fields(r.text)
    f["ctl00$ScriptManager1"] = "ctl00$PlaceHolderMain$dgvPermitList$updatePanel|" + EXPORT
    f["__EVENTTARGET"] = EXPORT; f["__EVENTARGUMENT"] = ""; f["__ASYNCPOST"] = "true"
    call(s, "POST", BASE, data=f, headers=dict(HDR, **{"X-MicrosoftAjax": "Delta=true", "X-Requested-With": "XMLHttpRequest"}))
    c = call(s, "GET", f"https://aca-prod.accela.com/{AG}/Export2CSV.ashx?flag={int(time.time()) % 10000}", headers={"Referer": BASE})
    if not c.headers.get("content-type", "").startswith("text/csv") or c.text.startswith("an error"):
        raise RuntimeError(f"export failed {start}-{end}: {c.text[:120]}")
    rows = list(csv.reader(io.StringIO(c.text)))
    return c.text, len(rows) - 1


y, m = map(int, sys.argv[3].split("-")); ey, em = map(int, sys.argv[4].split("-"))
while (y, m) <= (ey, em):
    path = f"{OUT}/{y}-{m:02d}.csv"
    if not os.path.exists(path):
        last = calendar.monthrange(y, m)[1]
        try:
            text, n = export(f"{m:02d}/01/{y}", f"{m:02d}/{last}/{y}")
        except RuntimeError as e:
            log("ERROR", e); time.sleep(120); continue
        open(path + ".tmp", "w").write(text); os.replace(path + ".tmp", path)
        log(f"{y}-{m:02d}", "rows", n)
    m += 1
    if m == 13:
        y, m = y + 1, 1
log("DONE", sys.argv[3], sys.argv[4])
