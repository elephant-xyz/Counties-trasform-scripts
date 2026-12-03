"""Shared pieces for the CentralSquare eTRAKiT harvesters (Denton County, TX, FIPS 48121).

Standard library only. Run the entry scripts with `python3 -I`.

Politeness and safety rules built in here:
- anonymous GET/POST of the public Search/permit.aspx page only; no logins, no challenge scripts;
- one session per worker, at least MIN_GAP seconds between that worker's requests;
- timeouts and 5xx retry with backoff; 403/429/bot-check pages back off (host-wide) and start
  a fresh session; never execute or answer a challenge;
- a rolling error budget: more than 10% failed attempts over the last 200 requests stops the run
  and writes STOPPED.txt.
"""
import csv
import gzip
import hashlib
import html as htmllib
import http.client
import http.cookiejar
import io
import json
import os
import random
import re
import socket
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import zlib
from collections import deque
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

PT = ZoneInfo("America/Los_Angeles")
# Copied from permit-portals/etrakit/harvest/etrakit_lib.py on 2026-11-29 for the City of Denton run.
HARVEST_DIR = "~/oracle-jobs/tx-denton/permit-portals/denton-city-etrakit"
PERMIT_PORTALS_DIR = os.path.dirname(HARVEST_DIR)
DCAD_PERMITS = "~/oracle-jobs/tx-denton/downloads/dcad-certified-json/dcad-permits-2026.jsonl"

MIN_GAP = 1.2
PAGE_SIZE = 20
UA = ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36")

PORTALS = {
    "denton": {
        "url": "https://dntn.csqrcloud.com/community-etrakit/Search/permit.aspx",
        "cap": 50, "issuer": "C05", "jurisdictionKey": "city-of-denton-etrakit", "parcel_prefix": None,
        "name": "City of Denton",
    },
    "frisco": {
        "url": "https://etrakit.friscotexas.gov/etrakit/Search/permit.aspx",
        "cap": 1000, "issuer": "C32", "jurisdictionKey": "frisco", "parcel_prefix": "D",
        "name": "City of Frisco",
    },
    "flower-mound": {
        "url": "https://flmd.csqrcloud.com/community-etrakit/Search/permit.aspx",
        "cap": 100, "issuer": "C07", "jurisdictionKey": "flower-mound", "parcel_prefix": "R",
        "name": "Town of Flower Mound",
    },
    "the-colony": {
        "url": "https://tcol-trk.aspgov.com/eTRAKiT/Search/permit.aspx",
        "cap": 300, "issuer": "C03", "jurisdictionKey": "the-colony", "parcel_prefix": None,
        "name": "City of The Colony", "page_size": 10,
    },
}
COUNTY_FIPS = "48121"
ADAPTER_KEY = "centralsquare-etrakit"
NORMALIZATION_VERSION = "etrakit-norm-v1"

CHALLENGE_RE = re.compile(r'window\["bobcmn"\]|/TSPD/|The requested URL was rejected|cf-chl|'
                          r'g-recaptcha"|captcha-container|_Incapsula_Resource|Access Denied</title>', re.I)


# ----------------------------------------------------------------- small helpers
def now_pt():
    return datetime.now(PT)


def iso_pt(ts=None):
    d = datetime.fromtimestamp(ts, PT) if ts is not None else now_pt()
    return d.isoformat(timespec="seconds")


def fmt_pt(ts):
    return datetime.fromtimestamp(ts, PT).strftime("%a %Y-%m-%d %H:%M %Z")


def sha256_bytes(b):
    return hashlib.sha256(b).hexdigest()


def clean(s):
    s = re.sub(r"<br\s*/?>", " ", s or "", flags=re.I)
    s = re.sub(r"<[^>]+>", " ", s)
    return " ".join(htmllib.unescape(s).replace("\xa0", " ").split())


def hidden_fields(h):
    out = {}
    for m in re.finditer(r"<input[^>]*type=\"hidden\"[^>]*>", h):
        tag = m.group(0)
        n = re.search(r'name="([^"]+)"', tag)
        v = re.search(r'value="([^"]*)"', tag)
        if n:
            out[n.group(1)] = htmllib.unescape(v.group(1)) if v else ""
    return out


def safe_key(s):
    k = re.sub(r"[^A-Za-z0-9._-]", "_", s)
    if k != s:
        k += "~" + hashlib.sha1(s.encode()).hexdigest()[:8]
    return k


def shard_of(permit_key):
    m = re.match(r"[A-Z]*\d{0,2}", permit_key)
    s = (m.group(0) if m else "") or permit_key[:2]
    return safe_key(s or "_")


def write_json(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".tmp%d" % threading.get_ident()
    with open(tmp, "w") as f:
        json.dump(obj, f, sort_keys=True, indent=1)
    os.replace(tmp, path)


def write_bytes(path, b):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".tmp%d" % threading.get_ident()
    with open(tmp, "wb") as f:
        f.write(b)
    os.replace(tmp, path)


def read_json(path, default=None):
    try:
        with open(path) as f:
            return json.load(f)
    except (FileNotFoundError, json.JSONDecodeError):
        return default


# ----------------------------------------------------------------- normalisation
def norm_permit(pn):
    """Dedupe key: upper-case, no whitespace; `UMB-13-01284` -> `UMB13-01284` (letters-year hyphen)."""
    s = re.sub(r"\s+", "", (pn or "").upper())
    s = re.sub(r"^([A-Z]+)-(\d{2})-(\d)", r"\1\2-\3", s)
    return s


def split_amp(pn):
    """DCAD style `SH20-03949&50` -> [`SH20-03949`, `SH20-03950`] (only used for sample checks)."""
    pn = (pn or "").strip()
    if "&" not in pn:
        return [pn]
    head, *tails = pn.split("&")
    out = [head]
    for t in tails:
        t = t.strip()
        if t.isdigit() and len(t) < len(head):
            out.append(head[: len(head) - len(t)] + t)
    return out


SUFFIX = {"DRIVE": "DR", "STREET": "ST", "AVENUE": "AVE", "AV": "AVE", "ROAD": "RD", "LANE": "LN",
          "COURT": "CT", "CIRCLE": "CIR", "BOULEVARD": "BLVD", "PARKWAY": "PKWY", "PKY": "PKWY",
          "PLACE": "PL", "TRAIL": "TRL", "TR": "TRL", "TERRACE": "TER", "HIGHWAY": "HWY", "COVE": "CV",
          "POINT": "PT", "SQUARE": "SQ", "CROSSING": "XING", "BEND": "BND", "RIDGE": "RDG",
          "GROVE": "GRV", "VIEW": "VW", "HOLLOW": "HOLW", "GLEN": "GLN", "CREEK": "CRK",
          "MEADOW": "MDW", "MEADOWS": "MDWS", "HILL": "HL", "HILLS": "HLS", "PLAZA": "PLZ",
          "EXPRESSWAY": "EXPY", "FREEWAY": "FWY", "ALLEY": "ALY", "CROSSROAD": "XRD", "HEIGHTS": "HTS",
          "ESTATES": "EST", "LANDING": "LNDG", "PARK": "PARK", "SPRINGS": "SPGS", "VALLEY": "VLY"}
DIRS = {"NORTH": "N", "SOUTH": "S", "EAST": "E", "WEST": "W"}
UNIT_RE = re.compile(r"\s(?:#|APT\b|UNIT\b|STE\b|SUITE\b|BLDG\b|BUILDING\b|SPC\b|SPACE\b|LOT\b|"
                     r"RM\b|ROOM\b|FL\b|FLOOR\b).*$")


def norm_address(a):
    """Exact-match key for candidate SELECTION only (never a link): number + street, units dropped."""
    s = (a or "").upper().replace(".", " ").replace(",", " ")
    s = " ".join(s.split())
    s = re.sub(r"#\s*\S+", " #X", s)  # attach '#' units so UNIT_RE removes them
    s = UNIT_RE.sub("", " " + s).strip()
    toks = s.split()
    if len(toks) < 2 or not re.fullmatch(r"\d+[A-Z]?", toks[0]):
        return None
    if toks[1] in DIRS:
        toks[1] = DIRS[toks[1]]
    if toks[-1] in SUFFIX and len(toks) > 2:
        toks[-1] = SUFFIX[toks[-1]]
    return " ".join(toks)


def dcad_situs_set(issuer):
    out = set()
    with open(DCAD_PERMITS) as f:
        for line in f:
            if ('"issuer": "%s"' % issuer) not in line:
                continue
            r = json.loads(line)
            if r.get("issuer") != issuer:
                continue
            parts = [(r.get(k) or "").strip() for k in ("situsStreetNum", "situsPrefix", "situsStreet",
                                                        "situsStreetSuffix")]
            k = norm_address(" ".join(p for p in parts if p))
            if k:
                out.add(k)
    return out


def dcad_permit_set(issuer):
    """Normalized DCAD permit numbers for an issuer (selection only, never the link)."""
    out = set()
    with open(DCAD_PERMITS) as f:
        for line in f:
            if ('"issuer": "%s"' % issuer) not in line:
                continue
            r = json.loads(line)
            if r.get("issuer") != issuer:
                continue
            for pn in split_amp(r.get("permitNumber")):
                k = norm_permit(pn)
                if k:
                    out.add(k)
    return out


# ----------------------------------------------------------------- dates
DATE_RE = re.compile(r"(\d{1,2})/(\d{1,2})/(\d{4})")


def permit_number_year(pn):
    s = (pn or "").upper()
    m = re.match(r"^[A-Z]+(\d{4})-", s)
    if m:
        return int(m.group(1))
    m = re.match(r"^[A-Z]+-?(\d{2})-\d", s)
    if m:
        yy = int(m.group(1))
        return 1900 + yy if yy >= 50 else 2000 + yy
    return None


def check_date(raw, label, permit_no, observed_on, detail_seen, source):
    """Evidence state for one labelled date. Never synthesises a value."""
    out = {"label": label, "raw": raw, "source": source, "value": None}
    v = (raw or "").strip()
    if not v:
        # A blank DETAIL field (labelled span present) is confirmed_empty; a blank list cell is not.
        out["state"] = "confirmed_empty" if detail_seen else "unknown"
        return out
    m = DATE_RE.fullmatch(v)
    if not m:
        out.update(state="invalid_quarantined", reason="unparseable")
        return out
    mo, d, y = map(int, m.groups())
    try:
        dt = date(y, mo, d)
    except ValueError:
        out.update(state="invalid_quarantined", reason="impossible_calendar_date")
        return out
    if dt == date(1899, 12, 30):
        out.update(state="invalid_quarantined", reason="placeholder_1899_12_30")
        return out
    if y < 1990:
        out.update(state="invalid_quarantined", reason="before_source_history")
        return out
    if "Expiration" not in label and dt > observed_on + timedelta(days=1):
        out.update(state="invalid_quarantined", reason="future_date")
        return out
    py = permit_number_year(permit_no)
    if py and "Expiration" not in label and y < py - 1:
        out.update(state="invalid_quarantined", reason="before_permit_number_year")
        return out
    out.update(state="confirmed_present", value=dt.isoformat())
    return out


# ----------------------------------------------------------------- detail parsing
FIELD_SPANS = {
    "lblPermitType": "Type", "lblPermitSubtype": "Subtype", "lblPermitDesc": "Short Description",
    "lblPermitStatus": "Status", "lblPermitAppliedDate": "Applied Date",
    "lblPermitApprovedDate": "Approved Date", "lblPermitIssuedDate": "Issued Date",
    "lblPermitFinaledDate": "Finaled Date", "lblPermitExpirationDate": "Expiration Date",
    "lblPermitNotes": "Notes", "lblSiteCityStateZip": "City/State/Zip", "lblPropertyType": "Property Type",
    "lblSiteSubdivision": "Subdivision", "lblSiteTract": "Tract", "lblSiteBlock": "Block",
    "lblSiteLotNo": "Lot", "lblSectionTwpRng": "Sect-Twp-Rng", "lblSiteLotSqFt": "Lot Size (SF)",
}
DATE_LABELS = ["Applied Date", "Approved Date", "Issued Date", "Finaled Date", "Expiration Date"]
PERSONAL_ROLE_RE = re.compile(r"OWNER|APPLICANT|TENANT", re.I)


def parse_detail(html, requested):
    """Labelled fields only. Returns dict or None when the page holds no permit detail."""
    fields = {}
    for m in re.finditer(r'<span[^>]*id="cplMain_ctl\d+_(lbl\w+?)"[^>]*>(.*?)</span>', html, re.S):
        sid = m.group(1)
        if sid in FIELD_SPANS:
            fields.setdefault(FIELD_SPANS[sid], clean(m.group(2)))
    if "Type" not in fields:
        return None
    rec = {"fields": fields}
    a = re.search(r'<a id="cplMain_ctl\d+_hlSiteAddress"([^>]*)>(.*?)</a>', html, re.S)
    rec["site_address"] = clean(a.group(2)) if a else None
    act = re.search(r"ActivityNo=([^&']+?)(?:&#39;|')", htmllib.unescape(a.group(1))) if a else None
    rec["page_activity_no"] = act.group(1).strip() if act else None
    p = re.search(r'lblParcelNumberLbl"[^>]*>([^<]*)</span>\s*</div>\s*<div class="column">\s*'
                  r'(?:<a[^>]*>(.*?)</a>|<span[^>]*>(.*?)</span>)?', html, re.S)
    rec["parcel_label"] = clean(p.group(1)) if p else None
    rec["source_parcel_id"] = (clean(p.group(2) or p.group(3) or "") or None) if p else None
    contacts = []
    for m in re.finditer(r'<tr[^>]*id="ctl00_cplMain_ctl\d+_rgContactInfo_ctl00__\d+"[^>]*>(.*?)</tr>', html, re.S):
        cells = [clean(x) for x in re.findall(r"<td[^>]*>(.*?)</td>", m.group(1), re.S)]
        if len(cells) >= 2 and cells[0] and not PERSONAL_ROLE_RE.search(cells[0]):
            contacts.append({"role": cells[0], "nameRaw": cells[1], "license": None,
                             "licenseState": "unavailable", "source": "detail_contacts"})
    rec["contacts"] = contacts
    rec["contacts_tab_present"] = "rgContactInfo" in html
    rec["inspection_rows"] = len(set(re.findall(r'rgInspectionInfo_ctl00__(\d+)"', html)))
    rec["requested_matches_page"] = (rec["page_activity_no"] is None or
                                     norm_permit(rec["page_activity_no"]) == norm_permit(requested))
    return rec


def redact_detail(html):
    """Stored copy of the detail page: ASP.NET state blobs blanked, OWNER/APPLICANT rows removed,
    and phone/e-mail/address cells dropped from every contact row."""
    h = re.sub(r'(<input[^>]*name="(?:__VIEWSTATE|__EVENTVALIDATION|__VIEWSTATEGENERATOR|__PREVIOUSPAGE)"'
               r'[^>]*value=")[^"]*(")', r"\1[REDACTED]\2", html)

    def fix(m):
        cells = re.findall(r"<td[^>]*>(.*?)</td>", m.group(2), re.S)
        role = clean(cells[0]) if cells else ""
        if not cells or PERSONAL_ROLE_RE.search(role):
            return '<tr%s data-redacted="personal"><td>%s</td><td>[REDACTED]</td></tr>' % (m.group(1), htmllib.escape(role))
        return '<tr%s data-redacted="contact-details"><td>%s</td><td>%s</td></tr>' % (m.group(1), cells[0], cells[1] if len(cells) > 1 else "")
    h = re.sub(r'<tr([^>]*id="ctl00_cplMain_ctl\d+_rgContactInfo_ctl00__\d+"[^>]*)>(.*?)</tr>', fix, h, flags=re.S)
    return h


def link_record(portal_key, prop_type, source_parcel_id):
    """Exact identifier link only. Returns (pid or None, basis/reason, quarantined_raw)."""
    raw = (source_parcel_id or "").strip()
    pt = (prop_type or "").strip().upper()
    if portal_key == "flower-mound":
        if not raw:
            return None, "parcel_id_missing", None
        m = re.fullmatch(r"R(\d+)", raw)
        if m and int(m.group(1)) > 0:
            return str(int(m.group(1))), "exact_source_parcel_id", None
        return None, "parcel_id_unsupported_format", raw
    # frisco
    if not raw:
        return None, "apn_missing", None
    if re.fullmatch(r"ADD\d+", raw):
        return None, "apn_address_only", None
    m = re.fullmatch(r"D(\d+)", raw)
    if m and int(m.group(1)) > 0:
        if pt in ("PARCEL", ""):
            return str(int(m.group(1))), "exact_source_parcel_id", None
        return None, "apn_property_type_not_parcel", None
    return None, "apn_unsupported_format", raw


# ----------------------------------------------------------------- run context
class StopRun(Exception):
    pass


class Transient(Exception):
    pass


class SessionReset(Exception):
    pass


class Permanent(Exception):
    pass


class RunContext:
    def __init__(self, city_dir, log_name="run.log", window=200, max_rate=0.10, log_every=200):
        self.dir = city_dir
        self.log_path = os.path.join(city_dir, log_name)
        self.lock = threading.Lock()
        self.stop = threading.Event()
        self.recent = deque(maxlen=window)
        self.window = window
        self.max_rate = max_rate
        self.log_every = log_every
        self.requests = 0
        self.failed_attempts = 0
        self.kinds = {}
        self.cooldown_until = 0.0
        self.progress = None  # callable -> str
        self.stop_reason = None
        self.started = time.time()

    def log(self, msg):
        line = "[%s] %s" % (now_pt().strftime("%Y-%m-%d %H:%M:%S %Z"), msg)
        with self.lock:
            with open(self.log_path, "a") as f:
                f.write(line + "\n")

    def record(self, kind, ok, seconds):
        with self.lock:
            self.requests += 1
            self.recent.append(0 if ok else 1)
            if not ok:
                self.failed_attempts += 1
            k = self.kinds.setdefault(kind, {"n": 0, "fail": 0, "secs": 0.0, "okSecs": 0.0})
            k["n"] += 1
            k["fail"] += 0 if ok else 1
            k["secs"] += seconds
            k["okSecs"] += seconds if ok else 0.0
            n = self.requests
            tripped = (len(self.recent) == self.window and sum(self.recent) > self.window * self.max_rate)
        if tripped and not self.stop.is_set():
            self.trip("error rate %d/%d failed attempts over the last %d requests (> %.0f%%)"
                      % (sum(self.recent), self.window, self.window, self.max_rate * 100))
        if n % self.log_every == 0 and self.progress:
            try:
                self.log(self.progress())
            except Exception as e:  # progress must never kill a worker
                self.log("progress error: %r" % e)

    def penalize(self):
        """Count the latest successful request as a failure (e.g. a listed permit whose detail is empty)."""
        with self.lock:
            if self.recent:
                self.recent[-1] = 1
            self.failed_attempts += 1

    def trip(self, reason):
        self.stop_reason = reason
        self.stop.set()
        txt = ("STOPPED %s\nreason: %s\nrequests: %d, failed attempts: %d\n"
               "Resume by re-running the same command after checking the portal; finished windows and "
               "records are skipped.\n" % (iso_pt(), reason, self.requests, self.failed_attempts))
        write_bytes(os.path.join(self.dir, "STOPPED.txt"), txt.encode())
        self.log("STOPPED: " + reason)

    def wait_cooldown(self):
        while not self.stop.is_set():
            w = self.cooldown_until - time.time()
            if w <= 0:
                return
            self.stop.wait(min(w, 30))
        raise StopRun()

    def set_cooldown(self, seconds):
        with self.lock:
            self.cooldown_until = max(self.cooldown_until, time.time() + seconds)


# ----------------------------------------------------------------- HTTP client
class Client:
    """One anonymous browser-like session for one worker."""

    def __init__(self, portal, ctx, wid=0):
        self.portal = portal
        self.url = portal["url"]
        u = urllib.parse.urlsplit(self.url)
        self.origin = "%s://%s" % (u.scheme, u.netloc)
        self.ctx = ctx
        self.wid = wid
        self.last = 0.0
        self.resets = 0
        self.new_session()

    def new_session(self):
        self.jar = http.cookiejar.CookieJar()
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.jar))
        self.state = {}
        self.form = {}
        self.page = ""
        self.ready = False

    def _once(self, method, url, data, kind):
        self.ctx.wait_cooldown()
        wait = MIN_GAP - (time.time() - self.last)
        if wait > 0:
            if self.ctx.stop.wait(wait + random.uniform(0.0, 0.15)):
                raise StopRun()
        headers = {
            "User-Agent": UA,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.9",
            "Accept-Encoding": "gzip, deflate",
            "Cache-Control": "no-cache",
            "Upgrade-Insecure-Requests": "1",
        }
        body = None
        if data is not None:
            body = urllib.parse.urlencode(data).encode()
            headers.update({"Content-Type": "application/x-www-form-urlencoded", "Origin": self.origin,
                            "Referer": self.url})
        elif self.ready:
            headers["Referer"] = self.url
        req = urllib.request.Request(url, data=body, headers=headers, method=method)
        t0 = time.time()
        status, raw, hdrs, err = None, b"", {}, None
        try:
            with self.opener.open(req, timeout=90) as r:
                status, raw, hdrs = r.status, r.read(), r.headers
        except urllib.error.HTTPError as e:
            status, hdrs = e.code, e.headers
            try:
                raw = e.read()
            except Exception:
                raw = b""
        except (urllib.error.URLError, socket.timeout, TimeoutError, ConnectionError,
                http.client.HTTPException, OSError) as e:
            err = type(e).__name__
        self.last = time.time()
        enc = (hdrs.get("Content-Encoding", "") if hdrs else "").lower()
        try:
            if enc == "gzip":
                raw = gzip.decompress(raw)
            elif enc == "deflate":
                raw = zlib.decompress(raw)
        except Exception:
            err = err or "DecodeError"
        return status, raw, hdrs, err, time.time() - t0

    def request(self, method, url, data, kind, expect, delays=(5, 15, 45, 90)):
        """Retries timeouts/5xx in place; raises SessionReset on 403/429/bot pages."""
        for attempt in range(len(delays) + 1):
            if self.ctx.stop.is_set():
                raise StopRun()
            status, raw, hdrs, err, secs = self._once(method, url, data, kind)
            text = raw.decode("utf-8", "replace") if expect != "csv" else ""
            ctype = (hdrs.get("Content-Type", "") if hdrs else "").lower()
            problem = None
            if err:
                problem = "transient"
            elif status in (403, 429):
                problem = "blocked"
            elif status >= 500:
                problem = "transient"
            elif status >= 400:
                problem = "permanent"
            elif expect == "csv":
                cd = (hdrs.get("Content-Disposition", "") if hdrs else "").lower()
                if "csv" not in ctype and ".csv" not in cd:
                    head = raw[:4000].decode("utf-8", "replace")
                    problem = "blocked" if CHALLENGE_RE.search(head) else "bad_export"
            else:
                if CHALLENGE_RE.search(text):
                    problem = "blocked"
                elif "__VIEWSTATE" not in text:
                    problem = "blocked"  # not an eTRAKiT page: treat like a challenge, fresh session
            self.ctx.record(kind, problem is None, secs)
            if problem is None:
                return status, raw, text
            detail = "%s %s status=%s err=%s" % (kind, problem, status, err)
            # City of Denton rule: a bot challenge, 403 or 429 stops the whole run (back off and stop;
            # never run or answer a challenge). A page without ASP.NET state is only a session reset.
            if problem == "blocked" and (status in (403, 429) or CHALLENGE_RE.search(
                    text if expect != "csv" else raw[:4000].decode("utf-8", "replace"))):
                ev = os.path.join(self.ctx.dir, "challenge-%d.bin" % int(time.time()))
                write_bytes(ev, raw[:200000])
                self.ctx.trip("bot challenge or block on %s (status=%s); evidence %s sha256=%s; not retried"
                              % (kind, status, ev, sha256_bytes(raw)))
                raise StopRun()
            if problem == "permanent":
                raise Permanent(detail)
            if problem in ("blocked", "bad_export"):
                raise SessionReset(detail)
            if attempt < len(delays):
                if self.ctx.stop.wait(delays[attempt] * random.uniform(1.0, 1.3)):
                    raise StopRun()
        raise Transient(detail)

    def reset(self, why):
        """Back off host-wide, then start a fresh anonymous session. Never runs challenge code."""
        self.resets += 1
        backoff = min(60 * (3 ** min(self.resets - 1, 3)), 1800)
        self.ctx.log("worker %d: %s -> backing off %ds and starting a fresh session" % (self.wid, why, backoff))
        self.ctx.set_cooldown(backoff)
        self.new_session()

    # ---- page operations
    def bootstrap(self):
        _, _, text = self.request("GET", self.url, None, "bootstrap", "html")
        self.page = text
        self.state = hidden_fields(text)
        self.ready = True

    def _post(self, kind, extra, expect="html"):
        data = dict(self.state)
        data.update(self.form)
        data.update(extra)
        st, raw, text = self.request("POST", self.url, data, kind, expect)
        if expect == "html":
            self.page = text
            self.state = hidden_fields(text)
        return raw

    def search(self, by, oper, value):
        if not self.ready:
            self.bootstrap()
        self.form = {"ctl00$cplMain$ddSearchBy": by, "ctl00$cplMain$ddSearchOper": oper,
                     "ctl00$cplMain$txtSearchString": value}
        self._post("search", {"ctl00$cplMain$btnSearch": "Search", "__EVENTTARGET": "", "__EVENTARGUMENT": ""})
        return grid_rows(self.page), grid_pages(self.page)

    def export_csv(self):
        raw = self._post("export_csv", {"ctl00$cplMain$btnExportToExcel": "", "__EVENTTARGET": "",
                                        "__EVENTARGUMENT": ""}, expect="csv")
        return raw

    def detail(self, permit_no):
        url = self.url + "?activityNo=" + urllib.parse.quote(permit_no, safe="")
        _, raw, text = self.request("GET", url, None, "detail_get", "html", delays=(5, 20))
        return url, raw, text


def grid_rows(h):
    i = h.find('id="ctl00_cplMain_rgSearchRslts_ctl00"')
    if i < 0:
        return []
    j = h.find("</table>", h.find("<tbody", i))
    seg = h[i:j]
    heads = [clean(x) for x in re.findall(r"<th[^>]*>(.*?)</th>", seg, re.S)]
    body = seg[seg.find("<tbody"):]
    rows = []
    for tr in re.findall(r"<tr[^>]*class=\"rg(?:Alt)?Row[^\"]*\"[^>]*>(.*?)</tr>", body, re.S):
        cells = [clean(x) for x in re.findall(r"<td[^>]*>(.*?)</td>", tr, re.S)]
        rows.append(dict(zip(heads, cells)) if heads else {"_cells": cells})
    return rows


def grid_pages(h):
    m = re.search(r"page (\d+) of (\d+)", h)
    return int(m.group(2)) if m else None


def parse_csv(raw):
    try:
        txt = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        txt = raw.decode("cp1252", "replace")
    return list(csv.DictReader(io.StringIO(txt)))


def row_permit(row):
    for k in ("PERMIT NO", "Permit Number", "PERMIT_NO", "Permit No"):
        if row.get(k):
            return row[k].strip()
    return None


def row_address(row):
    for k in ("SITE ADDRESS", "Site Address", "SITE_ADDR", "Address"):
        if row.get(k) is not None:
            return row[k].strip()
    return None


# ----------------------------------------------------------------- storage layout
class Paths:
    def __init__(self, city):
        self.city = city
        self.dir = os.path.join(HARVEST_DIR, "work")
        self.lists = os.path.join(self.dir, "raw", "lists")
        self.details = os.path.join(self.dir, "raw", "details")
        self.win_status = os.path.join(self.dir, "status", "windows")
        self.rec_status = os.path.join(self.dir, "status", "records")
        self.extracted = os.path.join(self.dir, "extracted")
        self.index = os.path.join(self.dir, "records", "list-index.jsonl")
        self.list_summary = os.path.join(self.dir, "records", "list-summary.json")
        self.candidates = os.path.join(self.dir, "records", "detail-candidates.json")
        self.count = os.path.join(self.dir, "count.json")
        self.complete = os.path.join(self.dir, "RUN_COMPLETE.json")
        self.snapshot = os.path.join(HARVEST_DIR, "snapshot", city)
        for d in (self.lists, self.details, self.win_status, self.rec_status, self.extracted,
                  os.path.dirname(self.index)):
            os.makedirs(d, exist_ok=True)

    def win(self, wid):
        return os.path.join(self.win_status, safe_key(wid) + ".json")

    def csv(self, wid):
        return os.path.join(self.lists, safe_key(wid) + ".csv")

    def rec(self, key):
        return os.path.join(self.rec_status, shard_of(key), safe_key(key) + ".json")

    def ext(self, key):
        return os.path.join(self.extracted, shard_of(key), safe_key(key) + ".json")

    def raw_detail(self, key):
        return os.path.join(self.details, shard_of(key), safe_key(key) + ".html.gz")

    def rel(self, p):
        return os.path.relpath(p, HARVEST_DIR)


def build_list_index(P):
    """Dedupe every list row from finished windows by normalized permit number."""
    idx = {}
    states = {}
    capped, failed = [], []
    for fn in sorted(os.listdir(P.win_status)):
        if not fn.endswith(".json"):
            continue
        st = read_json(os.path.join(P.win_status, fn))
        if not st:
            continue
        states[st["state"]] = states.get(st["state"], 0) + 1
        if st["state"] == "capped_day":
            capped.append(st["window"]["id"])
        if st["state"] == "failed":
            failed.append(st["window"]["id"])
        if st["state"] not in ("terminal", "capped_day", "capped_supplement"):
            continue
        with open(os.path.join(HARVEST_DIR, st["csvPath"]), "rb") as f:
            rows = parse_csv(f.read())
        for r in rows:
            pn = row_permit(r)
            if not pn:
                continue
            k = norm_permit(pn)
            e = idx.get(k)
            if e is None:
                e = idx[k] = {"key": k, "permitNumber": pn, "recordIds": [], "listRow": r,
                              "windows": [], "csvRefs": []}
            rid = (r.get("RECORDID") or "").strip()
            if rid and rid not in e["recordIds"]:
                e["recordIds"].append(rid)
            if st["window"]["id"] not in e["windows"]:
                e["windows"].append(st["window"]["id"])
                if len(e["csvRefs"]) < 3:
                    e["csvRefs"].append({"path": st["csvPath"], "sha256": st["csvSha256"]})
            # FM: keep the list dates from every window that saw the row
            for col in ("Application", "Issued"):
                if col in r and r[col] and not e["listRow"].get(col):
                    e["listRow"][col] = r[col]
    tmp = P.index + ".tmp"
    with open(tmp, "w") as f:
        for k in sorted(idx):
            e = idx[k]
            e["collision"] = len(e["recordIds"]) > 1
            f.write(json.dumps(e, sort_keys=True) + "\n")
    os.replace(tmp, P.index)
    summ = {"builtAt": iso_pt(), "distinctRecords": len(idx), "windowsByState": states,
            "cappedWindows": capped, "failedWindows": failed,
            "collisions": sum(1 for e in idx.values() if e["collision"])}
    write_json(P.list_summary, summ)
    return idx, summ


def load_index(P):
    out = {}
    if os.path.exists(P.index):
        with open(P.index) as f:
            for line in f:
                e = json.loads(line)
                out[e["key"]] = e
    return out
