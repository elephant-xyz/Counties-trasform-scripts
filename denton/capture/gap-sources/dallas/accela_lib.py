"""Dallas Accela Citizen Access (anonymous) global search + record list parse. python3 -I; 1 request at a time."""
import hashlib, html, http.cookiejar, re, time, urllib.parse, urllib.request
BASE = "https://aca-prod.accela.com/DALLASTX"
UA = "Mozilla/5.0 (Macintosh) public-records-research"
GAP = 1.5
_cj = http.cookiejar.CookieJar()
_op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(_cj))
_last = [0.0]


def fetch(url):
    w = GAP - (time.time() - _last[0])
    if w > 0:
        time.sleep(w)
    for i in range(4):
        try:
            _last[0] = time.time()
            b = _op.open(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=120).read()
            return b
        except Exception as e:  # noqa: BLE001
            print("retry", i, url, e, flush=True); time.sleep(10 * (i + 1))
    raise RuntimeError("failed " + url)


def text(b):
    s = b.decode("utf-8", "replace")
    s = re.sub(r"<script.*?</script>|<style.*?</style>", "", s, flags=re.S)
    return s


def search(q):
    url = BASE + "/Cap/GlobalSearchResults.aspx?QueryText=" + urllib.parse.quote(q)
    b = fetch(url)
    s = text(b)
    rows = []
    for tr in re.findall(r"<tr[^>]*ACA_TabRow[^>]*>(.*?)</tr>", s, flags=re.S):
        href = re.search(r'href="([^"]*CapDetail\.aspx[^"]*)"', tr)
        cells = [html.unescape(re.sub(r"\s+", " ", re.sub("<[^>]+>", " ", c))).strip() for c in re.findall(r"<td[^>]*>(.*?)</td>", tr, flags=re.S)]
        cells = [c for c in cells if c]
        rows.append({"cells": cells, "detail": html.unescape(href.group(1)) if href else None})
    m = re.search(r"Showing (\d+)-(\d+) of (\d+)", s)
    return {"url": url, "sha256": hashlib.sha256(b).hexdigest(), "bytes": len(b), "rows": rows,
            "total": int(m.group(3)) if m else (0 if "returned no results" in s else None), "raw": b}


def detail(href):
    url = href if href.startswith("http") else "https://aca-prod.accela.com" + href
    b = fetch(url)
    s = text(b)
    t = html.unescape(re.sub(r"\s+", " ", re.sub("<[^>]+>", " ", s)))
    parcel = re.findall(r"Parcel Number:?\s*([A-Z]{3}-\d+)", t)
    addr = re.search(r"Work Location\s+(.{5,120}?)\s+(?:Record Details|Parcel|Applicant|Project Description|More Details)", t)
    return {"url": url, "sha256": hashlib.sha256(b).hexdigest(), "parcels": sorted(set(parcel)),
            "workLocation": addr.group(1).strip() if addr else None, "raw": b}
