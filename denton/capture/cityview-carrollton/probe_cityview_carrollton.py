#!/usr/bin/env python3
"""Carrollton CityView portal probe + benchmark (discovery phase, NOT a harvest).

Anonymous, polite: one request at a time (concurrency 1), >= MIN_GAP seconds
between requests, no login, no CAPTCHA handling. Stdlib only.

Routes used (all anonymous GET except autocomplete, which is a same-origin POST
carrying the page's anti-forgery token exactly as the browser does):
  GET  /CityViewPortal/Permit/Locator                         -> cookies + __RequestVerificationToken
  POST /CityViewPortal/Permit/PermitSearch  (term=...)         -> autocomplete JSON list
  GET  /CityViewPortal/Permit/LocatorResults?searchValue=...   -> {View(html list) | RedirectUrl}
  GET  /CityViewPortal/Property/PropertyReview?searchKey=desc&searchValue=<DCAD pID>
                                                              -> property page with ALL permit applications
  GET  /CityViewPortal/Permit/StatusReference?referenceNumber=<app no>
                                                              -> permit detail (redirects to Status?permitId=)

Usage:
  python3 -I probe_cityview_carrollton.py samples <samples.json> <out_dir>
      samples.json: [{"pID":..,"permitNumber":..,"issueDate":..,"permitType":..}, ...]
  python3 -I probe_cityview_carrollton.py one <pID> <out_dir>
Writes raw HTML (by sha256), extracted JSON per sample, and benchmark.json.
"""
import hashlib
import html as htmlmod
import http.cookiejar
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request

BASE = "https://cityserve.cityofcarrollton.com/CityViewPortal"
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36"
MIN_GAP = 1.1  # seconds between requests


class Client:
    def __init__(self, out_dir):
        self.cj = http.cookiejar.CookieJar()
        self.op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.cj))
        self.last = 0.0
        self.token = None
        self.log = []  # per-request timings
        self.out_dir = out_dir
        os.makedirs(os.path.join(out_dir, "raw"), exist_ok=True)

    def _req(self, kind, url, data=None, headers=None):
        wait = MIN_GAP - (time.time() - self.last)
        if wait > 0:
            time.sleep(wait)
        h = {"User-Agent": UA, "Accept": "*/*"}
        if headers:
            h.update(headers)
        req = urllib.request.Request(url, data=data, headers=h)
        t0 = time.time()
        status, body, final = None, b"", url
        err = None
        for attempt in range(3):
            try:
                with self.op.open(req, timeout=60) as r:
                    status, body, final = r.status, r.read(), r.geturl()
                err = None
                break
            except urllib.error.HTTPError as e:
                status, body, err = e.code, e.read(), f"HTTP {e.code}"
                if e.code < 500 and e.code != 429:
                    break
            except Exception as e:  # timeouts / resets: retry with backoff
                err = repr(e)
            time.sleep(2 ** attempt * 2)
        dt = time.time() - t0
        self.last = time.time()
        self.log.append({"kind": kind, "status": status, "seconds": round(dt, 3), "bytes": len(body), "error": err})
        return status, body, final

    def save_raw(self, body):
        d = hashlib.sha256(body).hexdigest()
        p = os.path.join(self.out_dir, "raw", d + ".html")
        if not os.path.exists(p):
            open(p, "wb").write(body)
        return d

    def bootstrap(self):
        s, b, _ = self._req("bootstrap", BASE + "/Permit/Locator")
        m = re.search(rb'name="__RequestVerificationToken" type="hidden" value="([^"]+)"', b)
        self.token = m.group(1).decode() if m else None
        return s, bool(self.token), b

    def autocomplete(self, term):
        data = urllib.parse.urlencode({"term": term, "returnInactiveAddresses": "false", "module": "",
                                       "appealPeriodStatusesOnly": "false", "returnParksRoadsAndTrails": "false",
                                       "locationCodeToAutosuggest": "", "isIntermentSearch": "false"}).encode()
        s, b, _ = self._req("autocomplete", BASE + "/Permit/PermitSearch", data=data,
                            headers={"__RequestVerificationToken": self.token or "",
                                     "X-Requested-With": "XMLHttpRequest",
                                     "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8"})
        try:
            v = json.loads(b)
            if isinstance(v, str):
                v = json.loads(v)
            return s, v
        except Exception:
            return s, None

    def locator(self, value, page=0):
        q = urllib.parse.urlencode({"searchValue": value, "jurisdictionFilter": "", "category": "",
                                    "appealPeriodStatusesOnly": "False", "isInspectionSearch": "False",
                                    "pageNumber": str(page)})
        s, b, _ = self._req("locator", BASE + "/Permit/LocatorResults?" + q, headers={"X-Requested-With": "XMLHttpRequest"})
        try:
            return s, json.loads(b)
        except Exception:
            return s, None

    def property(self, pid):
        url = BASE + "/Property/PropertyReview?searchKey=desc&searchValue=" + urllib.parse.quote(str(pid))
        s, b, final = self._req("property", url)
        return s, b, url

    def detail(self, ref):
        url = BASE + "/Permit/StatusReference?referenceNumber=" + urllib.parse.quote(ref)
        s, b, final = self._req("detail", url)
        return s, b, url, final


def text_of(fragment):
    t = re.sub(r"<br\s*/?>", "\n", fragment)
    t = re.sub(r"<[^>]+>", " ", t)
    return re.sub(r"[ \t\r\f\v]+", " ", htmlmod.unescape(t)).strip()


def parse_property(b):
    s = b.decode("utf-8", "replace")
    out = {"parcelNumber": None, "permitApplications": [], "rentalApplications": [], "fields": {}}
    m = re.search(r"Parcel Number:\s*([^<]+)</", s)
    out["parcelNumber"] = m.group(1).strip() if m else None
    for lab, val in re.findall(r'<label[^>]*>([^<]+)</label>\s*</div>\s*<div class="right1">\s*<div class="cv-input-wrapper">\s*<div[^>]*>(.*?)</div>', s, re.S):
        out["fields"][lab.strip().rstrip(":").strip()] = text_of(val)
    refs = re.findall(r'/CityViewPortal/Permit/StatusReference\?referenceNumber=([^"&]+)', s)
    seen = []
    for r in refs:
        r = urllib.parse.unquote(htmlmod.unescape(r))
        if r not in seen:
            seen.append(r)
    out["permitApplications"] = seen
    out["rentalApplications"] = sorted(set(re.findall(r'RentalHousing/StatusReference\?referenceNumber=([^"&]+)', s)))
    out["noResultsFound"] = "No records were found" in s and not seen
    return out


def parse_detail(b):
    s = b.decode("utf-8", "replace")
    out = {"summary": {}, "locations": {}, "subPermits": [], "sections": [], "signedInNotice": None}
    out["sections"] = [text_of(x) for x in re.findall(r"<legend[^>]*>\s*<h3>(.*?)</h3>", s, re.S)]
    for fid, lab, val in re.findall(r'<label id="l_([^"]+)"[^>]*>([^<]+)</label>\s*</div>\s*<div class="right1">\s*<div class="cv-input-wrapper">\s*<div[^>]*>(.*?)</div>', s, re.S):
        out["summary"][lab.strip().rstrip(":").strip()] = text_of(val)
    loc = re.search(r"id='locations'[^>]*>(.*?)</div>", s, re.S)
    if loc:
        blk = loc.group(1)
        out["locations"]["propertyIds"] = re.findall(r"PropertyReview\?searchKey=desc&amp;searchValue=(\d+)\"", blk)
        out["locations"]["text"] = text_of(blk)
    sp = s.find("cv-applicationstatussubpermits-content")
    if sp > 0:
        chunk = s[sp: s.find("</fieldset>", sp)]
        out["subPermits"] = [text_of(x) for x in re.split(r"Permit Number:", text_of(chunk)) if x.strip()][0:50]
    m = re.search(r"In order to view ([^<]+?) you need to be signed in", s)
    out["signedInNotice"] = m.group(0) if m else None
    return out


def dcad_to_portal_candidates(pn):
    """Lossless, reversible candidates for the DCAD -> portal number. Returned as
    candidates only; a match must be confirmed on the parcel's own property page."""
    if not pn:
        return []
    pn = pn.strip()
    c = [pn]
    m = re.match(r"^(\d{2})-0*(\d+)$", pn)  # 15-00003953 / 23-1838 / 17-0001719 -> PR15-3953
    if m:
        c.append(f"PR{m.group(1)}-{int(m.group(2))}")
    return c


def run_samples(samples, out_dir):
    cl = Client(out_dir)
    t0 = time.time()
    bs = cl.bootstrap()
    results = []
    for smp in samples:
        pid, pn = smp["pID"], smp.get("permitNumber")
        rec = {"dcad": smp, "candidates": dcad_to_portal_candidates(pn)}
        ts = time.time()
        s, b, url = cl.property(pid)
        rec["propertyUrl"], rec["propertyStatus"] = url, s
        rec["propertySha256"] = cl.save_raw(b)
        prop = parse_property(b)
        rec["property"] = {k: prop[k] for k in ("parcelNumber", "noResultsFound")}
        rec["propertyPermitCount"] = len(prop["permitApplications"])
        rec["propertyPermits"] = prop["permitApplications"]
        hit = next((c for c in rec["candidates"] if c in prop["permitApplications"]), None)
        rec["matchOnProperty"] = hit
        ref = hit
        detail_url = None
        if not hit and pn:
            ls, lj = cl.locator(pn)
            rec["locatorStatus"] = ls
            if lj and lj.get("RedirectUrl"):
                rec["locatorRedirect"] = lj["RedirectUrl"]
                detail_url = "https://cityserve.cityofcarrollton.com" + lj["RedirectUrl"]
            elif lj:
                rec["locatorListHits"] = re.findall(r'referenceNumber=([^"&\\]+)', lj.get("View") or "")[:20]
        if ref or detail_url:
            if ref:
                ds, db, durl, final = cl.detail(ref)
            else:
                ds, db, final = cl._req("detail", detail_url)
                durl = detail_url
            rec["detailUrl"], rec["detailFinal"], rec["detailStatus"] = durl, final, ds
            rec["detailSha256"] = cl.save_raw(db)
            d = parse_detail(db)
            rec["detail"] = d
            rec["detailLinksRequestedParcel"] = str(pid) in d["locations"].get("propertyIds", [])
        rec["seconds"] = round(time.time() - ts, 3)
        results.append(rec)
        print(json.dumps({"pID": pid, "dcad": pn, "match": hit, "permitsOnProperty": rec["propertyPermitCount"],
                          "linked": rec.get("detailLinksRequestedParcel"), "s": rec["seconds"]}), flush=True)
    json.dump(results, open(os.path.join(out_dir, "sample-results.json"), "w"), indent=1)
    kinds = {}
    for e in cl.log:
        k = kinds.setdefault(e["kind"], {"n": 0, "seconds": [], "bytes": 0, "errors": 0})
        k["n"] += 1
        k["seconds"].append(e["seconds"])
        k["bytes"] += e["bytes"]
        k["errors"] += 1 if (e["error"] or (e["status"] or 0) >= 400) else 0
    for k in kinds.values():
        sec = sorted(k.pop("seconds"))
        k["meanSeconds"] = round(sum(sec) / len(sec), 3)
        k["p50Seconds"] = sec[len(sec) // 2]
        k["p95Seconds"] = sec[min(len(sec) - 1, int(len(sec) * 0.95))]
    bench = {"bootstrapStatus": bs[0], "tokenFound": bs[1], "requests": len(cl.log), "wallSeconds": round(time.time() - t0, 1),
             "minGapSeconds": MIN_GAP, "concurrency": 1, "byKind": kinds}
    json.dump(bench, open(os.path.join(out_dir, "probe-benchmark-raw.json"), "w"), indent=1)
    return results, bench


if __name__ == "__main__":
    mode = sys.argv[1]
    if mode == "samples":
        run_samples(json.load(open(sys.argv[2])), sys.argv[3])
    elif mode == "one":
        run_samples([{"pID": sys.argv[2], "permitNumber": None}], sys.argv[3])
