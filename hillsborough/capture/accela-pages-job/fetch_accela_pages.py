"""Fetch Accela record pages (City of Tampa and Hillsborough County permits) for the numbers in records.tsv.

Each page is reached through the portal's public global search by record number:
  GET https://aca-prod.accela.com/<AGENCY>/Cap/GlobalSearchResults.aspx?QueryText=<number>
(redirects to the record page; when several records share the prefix, the exact one is opened from the list).
The record section of each page is saved to out/<AGENCY>/<number>.html.gz. Resumable: saved records are skipped.

The portal is behind Cloudflare and rate-limits: ONE process per public IP address, never on a VPN (VPN addresses
are blocked). On a block it waits (10 minutes, doubling up to 1 hour) and continues by itself.

Usage:
  python3 fetch_accela_pages.py --test            fetch 3 records, print what was saved, stop
  python3 fetch_accela_pages.py                   fetch every record in records.tsv
  python3 fetch_accela_pages.py --part 1/2        fetch only part 1 of 2 (another machine takes 2/2)
Requires: Python 3.8+, requests, beautifulsoup4 (pip3 install requests beautifulsoup4).
"""
import datetime, gzip, os, re, sys, time
import requests
from bs4 import BeautifulSoup

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out"); LOGF = os.path.join(HERE, "fetch.log")
PAUSE, COOL_EVERY, COOL = 2.5, 40, 75
TEST = "--test" in sys.argv
part = next((a for a in sys.argv[1:] if re.fullmatch(r"\d+/\d+", a)), "1/1")
K, N = map(int, part.split("/"))
n_req = 0


def log(*a):
    line = " ".join([time.strftime("%Y-%m-%d %H:%M:%S")] + [str(x) for x in a])
    print(line, flush=True); open(LOGF, "a").write(line + "\n")


def get(s, url):
    global n_req
    wait = 600
    while True:
        try:
            r = s.get(url, timeout=180)
        except requests.RequestException as e:
            log("network", type(e).__name__, "retry in 300s"); time.sleep(300); continue
        n_req += 1
        if r.status_code in (403, 429, 503) or "error code: 1015" in r.text[:200]:
            log("blocked", r.status_code, f"waiting {wait}s"); time.sleep(wait); wait = min(wait * 2, 3600); continue
        time.sleep(PAUSE)
        if n_req % COOL_EVERY == 0:
            time.sleep(COOL)
        return r


rows = [l.rstrip("\n").split("\t") for l in open(os.path.join(HERE, "records.tsv"))][1:]
rows = [r for i, r in enumerate(rows) if i % N == K - 1]
path = lambda ag, n: os.path.join(OUT, ag, n + ".html.gz")
todo = [(ag, n) for ag, n, _ in rows if not os.path.exists(path(ag, n))]
if TEST:
    todo = todo[:3]
log("part", part, "records", len(rows), "to fetch", len(todo))
s = requests.Session(); s.headers["User-Agent"] = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)"
done = missing = 0
for ag, n in todo:
    os.makedirs(os.path.join(OUT, ag), exist_ok=True)
    r = get(s, f"https://aca-prod.accela.com/{ag}/Cap/GlobalSearchResults.aspx?QueryText={n}")
    if "CapDetail" not in r.url:
        link = None
        for a in BeautifulSoup(r.text, "html.parser").find_all("a", href=re.compile("CapDetail")):
            if a.get_text(strip=True).upper() == n:
                link = requests.compat.urljoin(r.url, a["href"]); break
        if not link:
            log("record not found", ag, n); missing += 1
            open(os.path.join(HERE, "not_found.tsv"), "a").write(f"{ag}\t{n}\n"); continue
        r = get(s, link)
    if n not in r.text.upper():
        log("record page mismatch", ag, n, r.url[:120]); missing += 1
        open(os.path.join(HERE, "not_found.tsv"), "a").write(f"{ag}\t{n}\n"); continue
    main = BeautifulSoup(r.text, "html.parser")
    main = main.find(id="ctl00_PlaceHolderMain_dvContent") or main.find(id="mainContent") or main.body
    for t in main.find_all(["script", "style"]):
        t.decompose()
    tmp = path(ag, n) + ".tmp"
    with gzip.open(tmp, "wt") as g:
        g.write(f"<!-- {r.url} fetched {datetime.datetime.utcnow().isoformat()}Z -->\n" + str(main))
    os.replace(tmp, path(ag, n))
    done += 1
    if TEST:
        txt = re.sub(r"\s+", " ", main.get_text(" "))
        log("saved", ag, n, "| parcel shown:", bool(re.search(r"Parcel", txt, re.I)), "|", txt[:160])
    elif done % 250 == 0:
        log("fetched", done, "of", len(todo), "not found", missing)
log("DONE" if not TEST else "TEST DONE", done, "saved,", missing, "not found")
