#!/usr/bin/env python3
"""Carrollton CityView property-page harvest (Denton County, FIPS 48121).

Property-page pass ONLY: one anonymous GET per DCAD pID of
  /CityViewPortal/Property/PropertyReview?searchKey=desc&searchValue=<pID>
No detail pages, no search, no login, no CAPTCHA handling.

Per pID it writes (stable keys = the pID, digits only):
  raw/<sha256>.html          raw page bytes, content-addressed
  extracted/<pID>.json       every permit row on the page + the other page sections
  status/<pID>.json          done (N permits, all linked) | no_page | parcel_mismatch | failed

Resume: pIDs whose status is terminal (done, no_page, parcel_mismatch) are skipped;
failed pIDs are tried again on the next run.

Politeness / safety:
  - at most 2 workers; each worker waits >= MIN_GAP s between its own requests
  - timeouts, connection errors and 5xx retried with exponential backoff, 5 tries total
  - the whole run stops (STOPPED.txt) on any 403/429, on any bot-challenge page, or
    when more than 10% of the last 200 requests were errors (evaluated once the window
    holds >= 50 requests)

Usage:
  python3 -I harvest.py --seed seed.csv --out . [--pids-file pilot-pids.txt] [--workers 2]
"""
import argparse
import collections
import csv
import datetime
import hashlib
import html as htmlmod
import http.cookiejar
import json
import os
import queue
import re
import socket
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from zoneinfo import ZoneInfo

BASE = "https://cityserve.cityofcarrollton.com/CityViewPortal"
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36"
MIN_GAP = 1.1
MAX_TRIES = 5
TIMEOUT = 60
WINDOW = 200
WINDOW_MIN = 50
MAX_ERROR_RATE = 0.10
PROGRESS_EVERY = 500
PARSER_VERSION = "cityview-carrollton-property/1"
TERMINAL = {"done", "no_page", "parcel_mismatch"}
LEDGER = {"done": "ready", "no_page": "dead", "parcel_mismatch": "dead", "failed": "failed"}
PT = ZoneInfo("America/Los_Angeles")
CHALLENGE_MARKERS = [b"captcha", b"cf-chl", b"challenge-platform", b"incapsula", b"access denied",
                     b"request rejected", b"unusual traffic", b"are you a robot", b"turnstile",
                     b"distil_r_captcha", b"_pxcaptcha", b"bot detection"]


def utcnow():
    return datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def pt(ts):
    return datetime.datetime.fromtimestamp(ts, PT).strftime("%Y-%m-%d %H:%M %Z")


def write_json(path, obj):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(obj, f, indent=1, ensure_ascii=False)
    os.replace(tmp, path)


def text_of(fragment):
    t = re.sub(r"<br\s*/?>", "\n", fragment)
    t = re.sub(r"<[^>]+>", " ", t)
    t = htmlmod.unescape(t)
    t = re.sub(r"[ \t\r\f\v]+", " ", t)
    t = re.sub(r" *\n *", "\n", t)
    return t.strip()


# ---------------------------------------------------------------- parsing

def section(s, content_id):
    """HTML of a collapsible section: from its content div to the next <legend."""
    i = s.find('id="%s"' % content_id)
    if i < 0:
        return None
    j = s.find("<legend", i)
    return s[i: j if j > 0 else len(s)]


def parse_table(block, table_id):
    """Generic CityView activities/wide table -> list of rows.
    Each cv-tr-top row becomes a dict keyed by header text; the following
    cv-tr-details row's <label>X</label>: <span>value</span> pairs go to 'details'."""
    m = re.search(r'<table id="%s"[^>]*>(.*?)</table>' % re.escape(table_id), block, re.S)
    if not m:
        return None
    t = m.group(1)
    heads = {}
    order = []
    for cls, lab in re.findall(r'<th scope="col" class="([^"]+)"[^>]*>(.*?)</th>', t, re.S):
        heads[cls] = text_of(lab)
        order.append(cls)
    rows = []
    for cls, body in re.findall(r'<tr(?:\s+class="([^"]*)")?[^>]*>(.*?)</tr>', t, re.S):
        if "cv-tr-details" in cls:
            det = collections.OrderedDict()
            for lab, val in re.findall(r"<label>([^<]*)</label>\s*:\s*<span[^>]*>(.*?)</span>", body, re.S):
                k = lab.strip()
                v = text_of(val)
                if k in det:
                    det[k] = det[k] + "\n" + v
                else:
                    det[k] = v
            if rows:
                rows[-1]["details"].update(det)
            continue
        cells = collections.OrderedDict()
        link = None
        for ccls, cval in re.findall(r'<td(?:\s+class="([^"]*)")?[^>/]*>(.*?)</td>', body, re.S):
            ccls = ccls or "col%d" % len(cells)
            key = heads.get(ccls, ccls)
            cells[key] = text_of(cval)
            a = re.search(r'href="([^"]+)"', cval)
            if a and link is None:
                link = htmlmod.unescape(a.group(1))
        if not cells:
            continue
        rows.append({"cells": cells, "link": link, "details": collections.OrderedDict()})
    return {"headers": [heads[c] for c in order], "rows": rows}


def parse_property_page(body):
    """Returns (kind, data). kind: 'property' | 'not_found' | 'unrecognized'."""
    s = body.decode("utf-8", "replace")
    h2 = re.search(r'<h2 class="tabTitle">([^<]*)</h2>', s)
    title = h2.group(1).strip() if h2 else None
    if title == "Property Not Found":
        msg = re.search(r'<h2 class="tabTitle">Property Not Found</h2>\s*<br />\s*<p class="basicText">(.*?)<br', s, re.S)
        return "not_found", {"pageTitle": title, "message": text_of(msg.group(1)) if msg else None}
    if title != "Property Review":
        return "unrecognized", {"pageTitle": title}
    out = {"pageTitle": title}
    m = re.search(r'<div id="parcelId"[^>]*>([^<]*)</div>', s)
    out["parcelNumber"] = htmlmod.unescape(m.group(1)).strip() if m else None
    m = re.search(r'<p class="tabSubTitle">Parcel Number:\s*([^<]*)</p>', s)
    out["subtitleParcelNumber"] = htmlmod.unescape(m.group(1)).strip() if m else None
    m = re.search(r'<input id="googleLocation"[^>]*value="([^"]*)"', s)
    out["googleLocation"] = htmlmod.unescape(m.group(1)).replace("+", " ") if m else None
    fields = collections.OrderedDict()
    det = section(s, "cv-propertydetails-content") or ""
    for lab, val in re.findall(r'<label id="l_[^"]*"[^>]*>([^<]+)</label>\s*</div>\s*<div class="right1">\s*<div class="cv-input-wrapper">\s*<div[^>]*>(.*?)</div>', det, re.S):
        fields[lab.strip().rstrip(":").strip()] = text_of(val)
    out["propertyDetails"] = fields
    sections = [text_of(x) for x in re.findall(r"<legend[^>]*>\s*<h3>(.*?)</h3>", s, re.S)]
    out["sections"] = sections
    # permit applications
    psec = section(s, "cv-propertyrelatedpermits-content")
    if psec is None:
        out["permitSection"] = "missing"
        out["permitTable"] = None
    else:
        tbl = parse_table(psec, "propertyPermits")
        if tbl is not None:
            out["permitSection"] = "table"
        elif "cv-status-noitems" in psec:
            out["permitSection"] = "no_records"
        else:
            out["permitSection"] = "unparsed"
        out["permitTable"] = tbl
    # other sections, kept whole (not permits)
    other = collections.OrderedDict()
    for cid, tid in [("cv-propertyaddresses-content", "propertyAddresses"),
                     ("cv-propertycontacts-content", "propertyContacts"),
                     (None, "propertyPlanning"), (None, "propertyRentalHousing"), (None, "propertyLicenses")]:
        blk = section(s, cid) if cid else s
        if blk is None:
            blk = s
        tb = parse_table(blk, tid)
        if tb is not None:
            other[tid] = tb
    out["otherTables"] = other
    return "property", out


def permit_records(tbl):
    recs = []
    if not tbl:
        return recs
    for i, r in enumerate(tbl["rows"]):
        c = r["cells"]
        link = r["link"] or ""
        ref = None
        mm = re.search(r"referenceNumber=([^&]+)", link)
        if mm:
            ref = urllib.parse.unquote(mm.group(1))
        num = c.get("Application Number") or ref
        d = r["details"]
        recs.append({
            "rowIndex": i,
            "permitNumber": num,
            "linkReferenceNumber": ref,
            "type": c.get("Type"),
            "workClass": c.get("Work Class"),
            "status": c.get("Status"),
            "dateIssuedRaw": c.get("Date Issued"),
            "subType": d.get("Permits"),
            "description": d.get("Description"),
            "detailPath": link or None,
            "cells": c,
            "details": d,
        })
    return recs


# ---------------------------------------------------------------- run control

class Stop(Exception):
    pass


class Monitor:
    def __init__(self, out):
        self.out = out
        self.lock = threading.Lock()
        self.window = collections.deque(maxlen=WINDOW)
        self.stop = threading.Event()
        self.reason = None
        self.requests = 0
        self.errors = 0

    def record(self, ok, note=""):
        with self.lock:
            self.requests += 1
            if not ok:
                self.errors += 1
            self.window.append(0 if ok else 1)
            n = len(self.window)
            if n >= WINDOW_MIN:
                rate = sum(self.window) / n
                if rate > MAX_ERROR_RATE:
                    self._halt("error rate %.1f%% over last %d requests exceeds 10%% (last: %s)" % (rate * 100, n, note))

    def _halt(self, reason):
        if self.stop.is_set():
            return
        self.reason = reason
        self.stop.set()
        with open(os.path.join(self.out, "STOPPED.txt"), "w") as f:
            f.write("STOPPED %s (%s)\nreason: %s\nrequests this run: %d, errors: %d\n"
                    % (utcnow(), pt(time.time()), reason, self.requests, self.errors))
        print("STOPPED: " + reason, flush=True)

    def halt(self, reason):
        with self.lock:
            self._halt(reason)


class Worker:
    def __init__(self, mon):
        self.mon = mon
        self.op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
        self.last = 0.0

    def get(self, url):
        """Returns (status, body, final_url, tries). Raises Stop on a stop condition."""
        last_err = None
        for attempt in range(MAX_TRIES):
            if self.mon.stop.is_set():
                raise Stop()
            wait = MIN_GAP - (time.time() - self.last)
            if wait > 0:
                time.sleep(wait)
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "text/html,application/xhtml+xml,*/*"})
            status, body, final = None, b"", url
            try:
                with self.op.open(req, timeout=TIMEOUT) as r:
                    status, body, final = r.status, r.read(), r.geturl()
            except urllib.error.HTTPError as e:
                status = e.code
                try:
                    body = e.read()
                except Exception:
                    body = b""
            except (socket.timeout, TimeoutError, urllib.error.URLError, ConnectionError, OSError) as e:
                last_err = repr(e)[:300]
            finally:
                self.last = time.time()
            if status in (403, 429):
                self.mon.record(False, "HTTP %d" % status)
                self.mon.halt("HTTP %d on %s" % (status, url))
                raise Stop()
            known = (b'<h2 class="tabTitle">Property Review</h2>' in body
                     or b'<h2 class="tabTitle">Property Not Found</h2>' in body)
            low = body[:200000].lower()
            if status and not known and any(mk in low for mk in CHALLENGE_MARKERS):
                self.mon.record(False, "challenge")
                self.mon.halt("bot-challenge marker on %s (HTTP %s)" % (url, status))
                raise Stop()
            if status == 200:
                self.mon.record(True)
                return status, body, final, attempt + 1
            if status is not None and status < 500:
                self.mon.record(False, "HTTP %d" % status)
                return status, body, final, attempt + 1
            self.mon.record(False, last_err or "HTTP %s" % status)
            last_err = last_err or "HTTP %s" % status
            if self.mon.stop.is_set():
                raise Stop()
            if attempt < MAX_TRIES - 1:
                time.sleep(2 ** (attempt + 1))  # 2, 4, 8, 16 s
        return None, last_err, url, MAX_TRIES


def harvest_one(w, pid, out):
    url = BASE + "/Property/PropertyReview?searchKey=desc&searchValue=" + urllib.parse.quote(pid)
    status_path = os.path.join(out, "status", pid + ".json")
    t0 = time.time()
    st = {"pID": pid, "jurisdictionKey": "carrollton", "route": "cityview/property-review",
          "sourceUrl": url, "parserVersion": PARSER_VERSION}
    status, body, final, tries = w.get(url)
    st["capturedAt"] = utcnow()
    st["tries"] = tries
    st["seconds"] = round(time.time() - t0, 3)
    if status is None:
        st.update(status="failed", reason="no response after %d tries: %s" % (tries, body))
    elif status != 200:
        st.update(status="failed", httpStatus=status, reason="HTTP %d" % status)
    else:
        st["httpStatus"] = status
        st["finalUrl"] = final
        sha = hashlib.sha256(body).hexdigest()
        rp = os.path.join(out, "raw", sha + ".html")
        if not os.path.exists(rp):
            tmp = rp + ".tmp"
            with open(tmp, "wb") as f:
                f.write(body)
            os.replace(tmp, rp)
        st["rawSha256"] = sha
        st["rawBytes"] = len(body)
        kind, data = parse_property_page(body)
        ext = {"pID": pid, "jurisdictionKey": "carrollton", "sourceUrl": url, "finalUrl": final,
               "capturedAt": st["capturedAt"], "rawSha256": sha, "parserVersion": PARSER_VERSION,
               "pageKind": kind}
        if kind == "not_found":
            ext.update(data)
            ext["permits"] = []
            st.update(status="no_page", reason="portal returned 'Property Not Found' for this pID: %s" % (data.get("message") or ""),
                      permitCount=0)
        elif kind == "unrecognized":
            ext.update(data)
            ext["permits"] = []
            st.update(status="failed", reason="unrecognized page (title %r)" % data.get("pageTitle"))
        else:
            permits = permit_records(data.get("permitTable"))
            ext.update({k: v for k, v in data.items() if k != "permitTable"})
            ext["permitTableHeaders"] = (data.get("permitTable") or {}).get("headers")
            ext["permits"] = permits
            page_parcel = data.get("parcelNumber")
            if page_parcel != pid:
                st.update(status="parcel_mismatch", permitCount=len(permits), pageParcelNumber=page_parcel,
                          reason="page parcel %r != requested pID %r; %d permits left unlinked" % (page_parcel, pid, len(permits)),
                          permits=[{"permitNumber": p["permitNumber"], "rowIndex": p["rowIndex"], "link": "unlinked",
                                    "reason": "page parcel does not equal requested pID"} for p in permits])
            elif data.get("permitSection") in ("missing", "unparsed"):
                st.update(status="failed", reason="permit section %s on property page" % data.get("permitSection"))
            else:
                st.update(status="done", permitCount=len(permits), pageParcelNumber=page_parcel,
                          permitSection=data.get("permitSection"),
                          permits=[{"permitNumber": p["permitNumber"], "rowIndex": p["rowIndex"], "link": "linked",
                                    "evidence": "listed on the requested parcel's own property page", "rawSha256": sha}
                                   for p in permits])
        write_json(os.path.join(out, "extracted", pid + ".json"), ext)
    st["ledgerStatus"] = LEDGER[st["status"]]
    write_json(status_path, st)
    return st


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--seed", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--pids-file")
    ap.add_argument("--workers", type=int, default=2)
    a = ap.parse_args()
    workers = max(1, min(3, a.workers))
    out = os.path.abspath(a.out)
    for d in ("raw", "extracted", "status"):
        os.makedirs(os.path.join(out, d), exist_ok=True)
    if os.path.exists(os.path.join(out, "STOPPED.txt")):
        print("STOPPED.txt exists in %s; review and remove it before resuming." % out, flush=True)
        sys.exit(2)
    with open(a.seed, newline="") as f:
        seed = [r["pID"].strip() for r in csv.DictReader(f) if r["pID"].strip().isdigit()]
    if a.pids_file:
        want = [x.strip() for x in open(a.pids_file) if x.strip()]
        sset = set(seed)
        todo_all = [p for p in want if p in sset]
    else:
        todo_all = seed
    todo = []
    skipped = 0
    for p in todo_all:
        sp = os.path.join(out, "status", p + ".json")
        if os.path.exists(sp):
            try:
                if json.load(open(sp)).get("status") in TERMINAL:
                    skipped += 1
                    continue
            except Exception:
                pass
        todo.append(p)
    start = time.time()
    print("START %s (%s) selected=%d skipped_terminal=%d todo=%d workers=%d min_gap=%.1fs"
          % (utcnow(), pt(start), len(todo_all), skipped, len(todo), workers, MIN_GAP), flush=True)
    mon = Monitor(out)
    q = queue.Queue()
    for p in todo:
        q.put(p)
    lock = threading.Lock()
    tally = collections.Counter()
    permits = [0]
    finished = [0]

    def run():
        w = Worker(mon)
        while not mon.stop.is_set():
            try:
                p = q.get_nowait()
            except queue.Empty:
                return
            try:
                st = harvest_one(w, p, out)
            except Stop:
                return
            except Exception as e:  # parser bug etc.: record as failed, keep going
                st = {"pID": p, "status": "failed", "reason": "harvester exception: %r" % e, "capturedAt": utcnow(),
                      "ledgerStatus": "failed"}
                write_json(os.path.join(out, "status", p + ".json"), st)
                mon.record(False, "exception")
            with lock:
                tally[st["status"]] += 1
                permits[0] += st.get("permitCount", 0) if st["status"] == "done" else 0
                finished[0] += 1
                n = finished[0]
                if n % PROGRESS_EVERY == 0 or n == len(todo):
                    el = time.time() - start
                    rate = n / el if el else 0
                    left = len(todo) - n
                    eta = time.time() + (left / rate if rate else 0)
                    print("PROGRESS %s | %d/%d this run (+%d already done) | done=%d permits=%d no_page=%d mismatch=%d failed=%d | %.2f parcels/min | ETA %s"
                          % (pt(time.time()), n, len(todo), skipped, tally["done"], permits[0], tally["no_page"],
                             tally["parcel_mismatch"], tally["failed"], rate * 60, pt(eta)), flush=True)

    ths = [threading.Thread(target=run, daemon=True) for _ in range(workers)]
    for t in ths:
        t.start()
        time.sleep(MIN_GAP / workers)
    for t in ths:
        t.join()
    end = time.time()
    summ = {"finishedAt": utcnow(), "finishedAtPT": pt(end), "stopped": mon.stop.is_set(), "stopReason": mon.reason,
            "processedThisRun": finished[0], "byStatus": dict(tally), "permitsDone": permits[0],
            "requests": mon.requests, "requestErrors": mon.errors, "wallSeconds": round(end - start, 1),
            "remaining": q.qsize()}
    print("END " + json.dumps(summ), flush=True)
    write_json(os.path.join(out, "last-run.json"), summ)
    sys.exit(3 if mon.stop.is_set() else 0)


if __name__ == "__main__":
    main()
