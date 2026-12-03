"""Shared config, HTTP client, normalization and linking for the Denton County (FIPS 48121)
Tyler EnerGov Civic Access harvest (vendor module `tyler-civic-access`, bulk-snapshot mode).

Kit: soofi-xyz team kit v0.203.0 (county-permit-adapter EnerGov pattern, fail-closed checks,
resume, bulk snapshot layout; permit-evidence preflight: evidence states, no synthesized
dates, never link by guess). Scope: EnerGov only (the county's ArcGIS history layers are a
separate job).

Loaded by explicit path (the scripts run under `python3 -I`, so the script dir is not on
sys.path). Standard library only (`requests` is not importable under -I).
"""
import collections
import datetime
import hashlib
import json
import os
import random
import re
import threading
import time
import urllib.error
import urllib.request
import zoneinfo

KIT_VERSION = "soofi-xyz team kit v0.203.0"
COUNTY = {"countyKey": "tx-denton", "countyName": "Denton County, TX", "fips": "48121"}
ROOT = "~/oracle-jobs/tx-denton"
HERE = os.path.dirname(os.path.abspath(__file__))
TEMPLATE = os.path.join(os.path.dirname(HERE), "search-template.json")
DCAD_PERMITS = os.path.join(ROOT, "downloads", "dcad-certified-json", "dcad-permits-2026.jsonl")
GROUP_DIR = os.path.join(ROOT, "runs", "full-2026-11", "group")
CHI = zoneinfo.ZoneInfo("America/Chicago")
PT = zoneinfo.ZoneInfo("America/Los_Angeles")
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36"
NORMALIZATION_VERSION = "energov-denton-v1"

CAP = 5000          # halve an ApplyDate window above this many hits
PAGING_LIMIT = 10000  # server cannot page past 10k hits
MIN_DELAY = 1.2

# filter: "all" (every row is in Denton County), ("regex", pattern) on MainParcel with
# address fallback for parcel-less rows, or "address" (exact normalized DCAD situs match).
TENANTS = {
    "denton-county": dict(
        base="https://dentoncountytx-energovweb.tylerhost.net/apps/selfservice",
        tenantName="Denton County", tenantUrl="Denton County", expectedTenantName="Denton County",
        hostFamily="tylerhost.net", issuers=["G01MP", "G01HD", "G01TD"], filter="all",
        parcelRegex=r"^(\d+)$", contactsPublic=False, inspectionsPublic=False,
        pageSize=1000, firstDate="2023-01-01", workers=2,
        jurisdictionName="Denton County (unincorporated)"),
    "corinth": dict(
        base="https://cityofcorinthtx-energovweb.tylerhost.net/apps/selfservice",
        tenantName="cityofcorinthtxprod", tenantUrl="cityofcorinthtxprod", expectedTenantName="cityofcorinthtxprod",
        hostFamily="tylerhost.net", issuers=["C04"], filter="all",
        parcelRegex=r"^(\d+)$", contactsPublic=False, inspectionsPublic=False,
        pageSize=1000, firstDate="2025-01-01", workers=2, jurisdictionName="City of Corinth"),
    "prosper": dict(
        base="https://prospertx-energovweb.tylerhost.net/apps/SelfService",
        tenantName="ProsperTXProd", tenantUrl="ProsperTXProd", expectedTenantName="ProsperTXProd",
        hostFamily="tylerhost.net", issuers=["C48"], filter="regex",
        parcelRegex=r"^D(\d+)$", contactsPublic=True, inspectionsPublic=True,
        pageSize=500, firstDate="2022-01-01", workers=3, jurisdictionName="Town of Prosper"),
    "southlake": dict(
        base="https://energov.cityofsouthlake.com/EnerGov_Prod/SelfService",
        tenantName="EnerGovProd", tenantUrl="home", expectedTenantName="EnerGovProd",
        hostFamily="cityofsouthlake.com", issuers=["C37"], filter="address",
        parcelRegex=None, contactsPublic=True, inspectionsPublic=True,
        pageSize=1000, firstDate="1990-01-01", workers=2, jurisdictionName="City of Southlake"),
    "coppell": dict(
        base="https://energovcss.coppelltx.gov/EnerGovProd/SelfService",
        tenantName="CoppellTXCSSProd", tenantUrl="CoppellTXCSSProd", expectedTenantName="CoppellTXCSSProd",
        hostFamily="coppelltx.gov", issuers=["C21"], filter="regex",
        parcelRegex=r"^(\d{1,7})$", contactsPublic=True, inspectionsPublic=True,
        pageSize=1000, firstDate="2002-01-01", workers=2, jurisdictionName="City of Coppell"),
}


def utcnow():
    return datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def ptnow(ts=None):
    d = datetime.datetime.fromtimestamp(ts if ts is not None else time.time(), PT)
    return d.strftime("%Y-%m-%d %H:%M %Z")


def sha256_bytes(b):
    return hashlib.sha256(b).hexdigest()


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    return h.hexdigest()


def write_json(path, obj):
    tmp = path + ".tmp"
    with open(tmp, "w") as f:
        json.dump(obj, f, default=str, sort_keys=True)
    os.replace(tmp, path)


def template():
    with open(TEMPLATE) as f:
        return json.load(f)


class Stop(Exception):
    """Fail closed: the run stops and STOPPED.txt is written."""


class Client:
    """Anonymous JSON client. One session per worker thread, >= MIN_DELAY s between a
    worker's requests, retries with backoff, rolling error-rate stop."""

    def __init__(self, jur, log=None, min_delay=MIN_DELAY):
        self.jur = jur
        self.cfg = TENANTS[jur]
        self.min_delay = min_delay
        self.local = threading.local()
        self.lock = threading.Lock()
        self.window = collections.deque(maxlen=200)
        self.requests = 0
        self.errors = 0
        self.blocked_streak = 0
        self.log = log or (lambda m: None)

    def _headers(self):
        c = self.cfg
        return {"User-Agent": UA, "Accept": "application/json, text/plain, */*",
                "Content-Type": "application/json;charset=utf-8", "tenantId": "1",
                "tenantName": c["tenantName"], "Tyler-TenantUrl": c["tenantUrl"],
                "Tyler-Tenant-Culture": "en-US"}

    def _record(self, ok):
        with self.lock:
            self.requests += 1
            if not ok:
                self.errors += 1
            self.window.append(0 if ok else 1)
            if len(self.window) == 200 and sum(self.window) > 20:
                raise Stop(f"error rate {sum(self.window)}/200 > 10% over the last 200 requests")

    def _once(self, method, path, body):
        last = getattr(self.local, "last", 0.0)
        wait = last + self.min_delay - time.time()
        if wait > 0:
            time.sleep(wait)
        url = f"{self.cfg['base']}/{path}"
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(url, data=data, method=method, headers=self._headers())
        t0 = time.time()
        try:
            with urllib.request.urlopen(req, timeout=90) as r:
                status, raw = r.status, r.read()
        except urllib.error.HTTPError as e:
            status, raw = e.code, (e.read() or b"")
        except Exception as e:  # timeouts, resets
            status, raw = -1, str(e).encode()
        self.local.last = time.time()
        return status, raw, round(time.time() - t0, 3), url

    def call(self, method, path, body=None):
        """Returns (payload, meta). Raises Stop on persistent block, RuntimeError when
        transient retries are exhausted."""
        backoff = [5, 15, 45, 120, 300]
        block_backoff = [60, 300, 900]
        attempt = 0
        blocked = 0
        while True:
            status, raw, sec, url = self._once(method, path, body)
            text = raw.decode("utf-8", "replace")
            challenge = status == 200 and not text.lstrip().startswith(("{", "[")) and \
                re.search(r"captcha|challenge|cf-chl|access denied|are you a robot", text, re.I)
            if status in (403, 429) or challenge:
                self._record(False)
                blocked += 1
                with self.lock:
                    self.blocked_streak += 1
                self.log(f"WARN blocked status={status} path={path} backoff#{blocked}")
                if blocked > len(block_backoff):
                    raise Stop(f"blocked by source (HTTP {status}{' challenge' if challenge else ''}) on {path} after {blocked} backoffs")
                time.sleep(block_backoff[blocked - 1] + random.uniform(0, 5))
                continue
            if status == -1 or status >= 500 or status == 0:
                self._record(False)
                attempt += 1
                self.log(f"WARN transient status={status} path={path} attempt={attempt} {text[:120]!r}")
                if attempt > len(backoff):
                    raise RuntimeError(f"transient failures exhausted: HTTP {status} on {path}")
                time.sleep(backoff[attempt - 1] + random.uniform(0, 2))
                continue
            try:
                payload = json.loads(text)
            except ValueError:
                self._record(False)
                attempt += 1
                if attempt > len(backoff):
                    raise RuntimeError(f"non-JSON response HTTP {status} on {path}: {text[:200]!r}")
                time.sleep(backoff[attempt - 1])
                continue
            self._record(status == 200)
            with self.lock:
                self.blocked_streak = 0
            return payload, {"url": url, "method": method, "requestBody": body, "httpStatus": status,
                             "seconds": sec, "fetchedAt": utcnow(), "bytes": len(raw),
                             "sha256": sha256_bytes(raw)}

    # --- API helpers ---------------------------------------------------------------
    def tenant_check(self):
        p, _ = self.call("GET", "api/tenants/gettenantslist")
        names = [t.get("TenantName") for t in (p.get("Result") or [])]
        if self.cfg["expectedTenantName"] not in names:
            raise Stop(f"tenant mismatch: expected {self.cfg['expectedTenantName']!r}, got {names!r}")
        return names

    def search(self, frm=None, to=None, page=1, size=10):
        b = template()
        b.update(Keyword="", ExactMatch=True, SearchModule=2, FilterModule=1, PageNumber=page,
                 PageSize=size, SortBy="PermitNumber.keyword", SortAscending=True)
        b["PermitCriteria"].update({"ApplyDateFrom": frm, "ApplyDateTo": to, "PageNumber": page,
                                    "PageSize": size, "SortBy": "PermitNumber.keyword", "SortAscending": True})
        p, meta = self.call("POST", "api/energov/search/search", b)
        if not p.get("Success", True):
            raise RuntimeError(f"search Success=false: {p.get('ErrorMessage')!r}")
        res = p.get("Result") or {}
        return res.get("EntityResults") or [], res.get("TotalFound"), res.get("TotalPages"), meta

    def detail(self, case_id):
        return self.call("POST", "api/energov/permits/permitdetail", {"EntityId": case_id, "ModuleId": 1})

    def _paged(self, path, case_id, size):
        pages, metas, rows = [], [], []
        pn = 1
        while True:
            p, meta = self.call("POST", path, {"PageNumber": pn, "PageSize": size, "SortField": "",
                                              "IsSortedInAscendingOrder": True, "ModuleId": 1, "EntityId": case_id})
            pages.append(p)
            metas.append(meta)
            r = p.get("Result") if isinstance(p.get("Result"), list) else []
            rows += r
            total = p.get("TotalFound") or 0
            if len(r) < size or (total and len(rows) >= total) or pn >= 20:
                if pn >= 20 and len(r) == size:
                    raise RuntimeError(f"{path} page limit reached for {case_id}")
                if total and len(rows) != total and total >= len(rows) and len(r) == size:
                    raise RuntimeError(f"{path} paging disagreement for {case_id}")
                return pages, metas, rows
            pn += 1

    def contacts(self, case_id):
        return self._paged("api/energov/entity/contacts/search/search", case_id, 50)

    def inspections(self, case_id):
        return self._paged("api/energov/entity/inspections/search/search", case_id, 100)


# --- DCAD reference --------------------------------------------------------------------
SUFFIX = {"STREET": "ST", "STR": "ST", "DRIVE": "DR", "DRV": "DR", "ROAD": "RD", "LANE": "LN",
          "COURT": "CT", "CRT": "CT", "CIRCLE": "CIR", "CIRC": "CIR", "TRAIL": "TRL", "TR": "TRL",
          "BOULEVARD": "BLVD", "AVENUE": "AVE", "AV": "AVE", "PARKWAY": "PKWY", "PKY": "PKWY",
          "PLACE": "PL", "TERRACE": "TER", "TERR": "TER", "HIGHWAY": "HWY", "COVE": "CV",
          "SQUARE": "SQ", "POINT": "PT", "CROSSING": "XING", "HOLLOW": "HOLW", "MEADOW": "MDW",
          "MEADOWS": "MDWS", "RIDGE": "RDG", "GROVE": "GRV", "BEND": "BND", "VIEW": "VW",
          "PATH": "PATH", "LOOP": "LOOP", "RUN": "RUN", "PASS": "PASS", "TRACE": "TRCE",
          "LANDING": "LNDG", "CREEK": "CRK", "HILL": "HL", "HILLS": "HLS", "ESTATES": "EST",
          "EXPRESSWAY": "EXPY", "FREEWAY": "FWY", "PLAZA": "PLZ", "ALLEY": "ALY", "GLEN": "GLN"}
DIRS = {"NORTH": "N", "SOUTH": "S", "EAST": "E", "WEST": "W", "NORTHEAST": "NE", "NORTHWEST": "NW",
        "SOUTHEAST": "SE", "SOUTHWEST": "SW"}
UNIT_WORDS = {"UNIT", "APT", "STE", "SUITE", "BLDG", "#", "NO"}


def _toks(*parts):
    out = []
    for p in parts:
        if p is None:
            continue
        s = re.sub(r"[.,#]", " ", str(p).upper())
        out += [t for t in s.split() if t]
    return out


def norm_addr(num, predir, street, suffix, postdir=None, unit=None):
    """Exact normalized key, or None when the number or street is missing."""
    n = _toks(num)
    st = _toks(predir, street, suffix, postdir)
    if not n or not st:
        return None
    st = [DIRS.get(t, SUFFIX.get(t, t)) for t in st]
    u = [t for t in _toks(unit) if t not in UNIT_WORDS]
    return " ".join(n + st) + ("|" + " ".join(u) if u else "")


def portal_addr_key(addr):
    """From an EnerGov list-row Address object (AddressLine1 = number, AddressLine2 = street)."""
    if not isinstance(addr, dict):
        return None
    return norm_addr(addr.get("AddressLine1"), addr.get("PreDirection"), addr.get("AddressLine2"),
                     addr.get("StreetTypeName"), addr.get("PostDirection"), addr.get("UnitOrSuite"))


class Dcad:
    def __init__(self, issuers):
        self.issuers = set(issuers)
        self.by_number = collections.defaultdict(list)   # upper permit number -> [{pID, issueDate, issuer}]
        self.by_addr = collections.defaultdict(set)      # normalized situs -> {pID}
        with open(DCAD_PERMITS) as f:
            for line in f:
                d = json.loads(line)
                if d.get("issuer") not in self.issuers:
                    continue
                pn = (d.get("permitNumber") or "").strip().upper()
                if pn:
                    self.by_number[pn].append({"pID": str(d["pID"]), "issueDate": (d.get("issueDate") or "")[:10] or None,
                                               "issueDateRaw": d.get("issueDate"), "issuer": d.get("issuer")})
                k = norm_addr(d.get("situsStreetNum"), d.get("situsPrefix"), d.get("situsStreet"),
                              d.get("situsStreetSuffix"), None, d.get("situsUnitNumber"))
                if k:
                    self.by_addr[k].add(str(d["pID"]))
        # every Denton property in these cities, from the DCAD nightly roll (selection only; never the link)
        import csv
        roll = os.path.join(ROOT, "downloads", "dcad", "nightly", "nightly_appraisals.csv")
        self.roll_addresses = 0
        if os.path.exists(roll):
            for r in csv.DictReader(open(roll, errors="replace")):
                if r.get("cityTaxingUnitCode") not in self.issuers:
                    continue
                k = norm_addr(r.get("situsStreetNumb"), r.get("situsStreetPrefix"), r.get("situsStreetName"),
                              r.get("situsStreetSuff"), None, None)
                if k:
                    self.by_addr[k].add(str(r["pid"]).strip())
                    self.roll_addresses += 1
        self.dcad_sha256 = None


_GROUP = None


def group_pids():
    global _GROUP
    if _GROUP is None:
        _GROUP = {n[:-4] for n in os.listdir(GROUP_DIR) if n.endswith(".zip")}
    return _GROUP


# --- selection (Denton County filter) -----------------------------------------------------
def select_row(cfg, row, dcad):
    """Returns (selected: bool, reason). Address match only selects a detail candidate."""
    parcel = (row.get("MainParcel") or "").strip()
    if cfg["filter"] == "all":
        return True, "tenant_all_rows_in_denton_county"
    if cfg["filter"] == "regex":
        if parcel:
            if re.match(cfg["parcelRegex"], parcel):
                return True, "parcel_format_denton"
            return False, "parcel_format_other_county"
    key = portal_addr_key(row.get("Address"))
    if key and key in dcad.by_addr:
        return True, "address_exact_dcad_situs" + ("_no_parcel" if cfg["filter"] == "regex" else "")
    return False, "no_parcel_no_dcad_address_match" if cfg["filter"] == "regex" else "no_dcad_address_match"


# --- normalization ----------------------------------------------------------------------
def utc_to_chicago(raw):
    """Detail dates are UTC ('Z'). Returns (date iso, note) or (None, reason)."""
    if raw is None or str(raw).strip() == "":
        return None, None
    s = str(raw).strip()
    try:
        if s.endswith("Z"):
            s2 = s[:-1]
            if "." in s2:
                main, frac = s2.split(".", 1)
                s2 = main + "." + (frac + "000000")[:6]
            d = datetime.datetime.fromisoformat(s2).replace(tzinfo=datetime.timezone.utc)
            return d.astimezone(CHI).date().isoformat(), "utc_to_america_chicago"
        d = datetime.datetime.fromisoformat(s.split(".")[0])
        return d.date().isoformat(), "naive_local_date"
    except ValueError:
        return False, "unparseable"


def date_field(raw, label, fetched_at, allow_future=False, list_raw=None):
    out = {"source_label": label, "raw": raw, "value": None, "list_raw": list_raw}
    v, note = utc_to_chicago(raw)
    if v is None:
        out["evidence_state"] = "confirmed_empty"  # detail lookup succeeded and the field is null
        return out
    if v is False:
        out.update(evidence_state="invalid_quarantined", quarantine_reason="unparseable")
        return out
    out["conversion"] = note
    fetched = fetched_at[:10]
    if int(v[:4]) < 1900:
        out.update(evidence_state="invalid_quarantined", quarantine_reason="impossible_year", parsed=v)
    elif v > fetched and not allow_future:
        out.update(evidence_state="invalid_quarantined", quarantine_reason="future_date_after_fetch", parsed=v)
    else:
        out.update(value=v, evidence_state="confirmed_present")
        if list_raw:
            lv, _ = utc_to_chicago(list_raw)
            if lv and lv != v:
                out.update(evidence_state="conflicting", list_value=lv, conflict="list_row_date_differs_from_detail")
                out["value"] = None
                out["detail_value"] = v
    return out


def is_contractor_role(role):
    return bool(role and re.search(r"contractor", role, re.I))


TOWN_CODE = re.compile(r"\(([A-Z]{1,5}-[^)]*)\)")


def contractors_from(rows, jur):
    out = []
    for c in rows or []:
        role = (c.get("ContactTypeName") or "").strip()
        if not is_contractor_role(role):
            continue
        company = (c.get("GlobalEntityName") or "").strip() or None
        person = " ".join(x for x in [(c.get("FirstName") or "").strip(), (c.get("LastName") or "").strip()] if x) or None
        rec = {"role_raw": role, "contractor_name_raw": company or person, "company_name_raw": company,
               "contact_person_raw": person, "contractor_attribution": "source_name_only",
               "contractor_license": None, "contractor_license_evidence_state": "unavailable",
               "source_global_entity_id": c.get("GlobalEntityId")}
        if jur == "prosper":
            codes = TOWN_CODE.findall((company or "") + " " + (person or ""))
            rec["town_registration_code_raw"] = codes or None
            rec["town_registration_code_note"] = "Prosper town code kept raw; not a state license" if codes else None
        out.append(rec)
    return out


PERSONAL_ROLE = re.compile(r"applicant|owner|tenant|resident|occupant|billing|agent|contact|homeowner|buyer|seller|lessee", re.I)


def redact_contacts(rows):
    """Drop homeowner/applicant personal data; keep role only. Contractor roles and bare trade
    roles (e.g. Coppell's "Mechanical") are kept raw for review; only roles named
    "...Contractor" feed contractors[]."""
    red = []
    for c in rows or []:
        role = c.get("ContactTypeName") or ""
        if is_contractor_role(role) or (role.strip() and not PERSONAL_ROLE.search(role)):
            red.append(c)
        else:
            red.append({"ContactTypeName": c.get("ContactTypeName"), "redacted": "non-contractor personal data dropped"})
    return red


def inspections_from(rows, fetched_at):
    out = []
    for i in rows or []:
        out.append({
            "inspection_type": i.get("InspectionType"), "inspection_number": i.get("InspectionNumber") or None,
            "status_raw": i.get("InspectionStatus") or i.get("ParentInspectionStatus") or None,
            "requested_date": date_field(i.get("RequestedDate"), "RequestedDate", fetched_at),
            "scheduled_date": date_field(i.get("ScheduledStartDate"), "ScheduledStartDate", fetched_at, allow_future=True),
            "actual_date": date_field(i.get("ActualDate"), "ActualDate", fetched_at),
            "is_completed": i.get("IsCompletedFlag"), "is_failure": i.get("IsFailureFlag"),
            "is_success": i.get("IsSuccessFlag"), "is_cancelled": i.get("IsCancelledFlag"),
        })
    return out


def parse_pid(cfg, parcel):
    if not parcel:
        return None, "no_parcel_on_detail"
    if not cfg["parcelRegex"]:
        return None, "address_only_no_parcel_id"
    m = re.match(cfg["parcelRegex"], parcel.strip())
    if not m:
        return None, "parcel_format_not_dcad_pid"
    pid = m.group(1)
    if pid.startswith("0"):
        return None, "parcel_leading_zero_normalization_unproven"
    return pid, None


def normalize(jur, raw):
    """raw: the raw/<CaseId>.json artifact. Returns the extracted record (link fields unset)."""
    cfg = TENANTS[jur]
    row = raw["list"]
    d = (raw["detail"]["payload"] or {}).get("Result") or {}
    fetched = raw["detail"]["meta"]["fetchedAt"]
    rec = {
        **COUNTY, "jurisdictionKey": jur, "jurisdictionName": cfg["jurisdictionName"],
        "normalizationVersion": NORMALIZATION_VERSION,
        "source": {"vendor": "tyler-civic-access", "base": cfg["base"], "tenantName": cfg["tenantName"],
                   "caseId": row["CaseId"], "portal_url": f"{cfg['base']}#/permit/{row['CaseId']}",
                   "detail_api": raw["detail"]["meta"]["url"], "detail_sha256": raw["detail"]["meta"]["sha256"],
                   "fetchedAt": fetched, "raw_artifact": f"raw/{row['CaseId']}.json"},
        "permit_number": d.get("PermitNumber"),
        "permit_type": (d.get("PermitType") or "").strip() or None,
        "permit_subtype": (d.get("WorkClassName") or "").strip() or None,
        "status": {"value": (d.get("PermitStatus") or "").strip() or None,
                   "evidence_state": "confirmed_present" if (d.get("PermitStatus") or "").strip() else "confirmed_empty",
                   "observedAt": fetched},
        "description": (d.get("Description") or "").strip() or None,
        "address_raw": (d.get("MainAddress") or "").strip() or None,
        "address_list_raw": row.get("AddressDisplay"),
        "parcel_raw": (d.get("MainParcelNumber") or "").strip() or None,
        "parcel_list_raw": (row.get("MainParcel") or "").strip() or None,
        "district_raw": d.get("DistrictName"),
        "application_date": date_field(d.get("ApplyDate"), "ApplyDate", fetched, list_raw=row.get("ApplyDate")),
        "issued_date": date_field(d.get("IssueDate"), "IssueDate", fetched, list_raw=row.get("IssueDate")),
        "final_date": date_field(d.get("FinalizeDate"), "FinalizeDate", fetched, list_raw=row.get("FinalDate")),
        "expiration_date": date_field(d.get("ExpireDate"), "ExpireDate", fetched, allow_future=True, list_raw=row.get("ExpireDate")),
        "completion_date": date_field(row.get("CompleteDate"), "CompleteDate (list row)", fetched),
    }
    # list-only completion date: a null list cell is not a confirmed absence
    if rec["completion_date"]["evidence_state"] == "confirmed_empty":
        rec["completion_date"]["evidence_state"] = "unknown"
    val = d.get("Value")
    if d.get("ShowValue") is False:
        rec["valuation"] = {"raw": val, "value": None, "evidence_state": "unavailable", "note": "ShowValue=false"}
    elif val is None:
        rec["valuation"] = {"raw": None, "value": None, "evidence_state": "confirmed_empty"}
    elif jur == "prosper" and float(val) == 0:
        rec["valuation"] = {"raw": val, "value": None, "evidence_state": "unknown", "note": "Prosper Value=0 means unknown"}
    else:
        rec["valuation"] = {"raw": val, "value": float(val), "evidence_state": "confirmed_present"}
    sq = d.get("SquareFeet")
    rec["square_feet"] = {"raw": sq, "value": float(sq) if (sq and d.get("ShowSquareFeet") is not False) else None,
                          "evidence_state": "unavailable" if d.get("ShowSquareFeet") is False else
                          ("confirmed_present" if sq else "unknown")}
    c = raw.get("contacts")
    if not cfg["contactsPublic"] or c is None:
        rec["contractors"] = []
        rec["contractor_evidence_state"] = "unavailable"
        rec["contractor_note"] = "contacts are login-only on this tenant; not called"
    elif c.get("state") != "ok":
        rec["contractors"] = []
        rec["contractor_evidence_state"] = "unavailable"
        rec["contractor_note"] = c.get("state")
    else:
        rec["contractors"] = contractors_from(c["rows"], jur)
        rec["contractor_evidence_state"] = "confirmed_present" if rec["contractors"] else "confirmed_empty"
        rec["contact_roles_seen"] = sorted({(x.get("ContactTypeName") or "") for x in c["rows"]})
    i = raw.get("inspections")
    if not cfg["inspectionsPublic"] or i is None:
        rec["inspections"] = []
        rec["inspections_evidence_state"] = "unavailable"
    elif i.get("state") == "ok":
        rec["inspections"] = inspections_from(i["rows"], fetched)
        rec["inspections_evidence_state"] = "confirmed_present" if rec["inspections"] else "confirmed_empty"
    elif i.get("state") == "no_content_204":
        rec["inspections"] = []
        rec["inspections_evidence_state"] = "confirmed_empty"
        rec["inspections_note"] = "envelope StatusCode 204 (no content)"
    else:
        rec["inspections"] = []
        rec["inspections_evidence_state"] = "unavailable"
        rec["inspections_note"] = i.get("state")
    rec["selection"] = raw.get("selection")
    return rec


def link(jur, rec, dcad, group):
    """Sets parcel_identifier / link fields. Exact pID only; never by guess."""
    cfg = TENANTS[jur]
    rec["parcel_identifier"] = None
    rec["unlinked_reason"] = None
    num = (rec.get("permit_number") or "").strip().upper()
    hits = dcad.by_number.get(num, [])
    dcad_pids = sorted({h["pID"] for h in hits})
    cross = {"dcad_issuers": cfg["issuers"], "dcad_number_hits": len(hits), "dcad_pids": dcad_pids,
             "dcad_issue_dates": sorted({h["issueDate"] for h in hits if h["issueDate"]}),
             "dcad_issue_dates_raw": sorted({h["issueDateRaw"] for h in hits if h.get("issueDateRaw")})}
    if rec.get("parcel_raw") and rec.get("parcel_list_raw") and rec["parcel_raw"] != rec["parcel_list_raw"]:
        cross["state"] = "conflicting"
        rec["dcad_crosscheck"] = cross
        rec["unlinked_reason"] = "conflicting_portal_list_vs_detail_parcel"
        return rec
    pid, why = parse_pid(cfg, rec.get("parcel_raw"))
    if cfg["filter"] == "address" or pid is None:
        akey = portal_addr_key_from_rec(rec)
        cross["address_candidate_pids"] = sorted(dcad.by_addr.get(akey, [])) if akey else []
    if pid is None:
        cross["state"] = "not_compared" if not hits else "dcad_number_present_portal_parcel_absent"
        rec["dcad_crosscheck"] = cross
        rec["unlinked_reason"] = why
        return rec
    if hits and pid not in dcad_pids:
        cross["state"] = "conflicting"
        cross["conflict"] = "dcad_parcel_differs"
        rec["dcad_crosscheck"] = cross
        rec["unlinked_reason"] = "conflicting_dcad_parcel"
        return rec
    if pid not in group:
        cross["state"] = "match" if hits else "no_dcad_record"
        rec["dcad_crosscheck"] = cross
        rec["unlinked_reason"] = "pid_not_in_full_run_group"
        rec["parcel_pid_candidate"] = pid
        return rec
    if hits:
        same = [h for h in hits if h["pID"] == pid]
        iss = rec["issued_date"].get("value")
        dd = {h["issueDate"] for h in same if h["issueDate"]}
        # DCAD stores some dates as UTC midnight rendered in Central time (e.g. "2025-04-14 19:00:00"
        # for a 2025-04-15 issue). Comparison only: the DCAD value is never written to the permit.
        shifted = set()
        for h in same:
            r = h.get("issueDateRaw") or ""
            if r[11:19] in ("18:00:00", "19:00:00"):
                shifted.add((datetime.date.fromisoformat(r[:10]) + datetime.timedelta(days=1)).isoformat())
        if iss and dd and iss not in dd:
            if iss in shifted:
                cross["state"] = "match"
                cross["date_match"] = "dcad_utc_midnight_shift"
            else:
                cross["state"] = "conflicting"
                cross["conflict"] = "dcad_issue_date_differs"
                rec["issued_date"]["dcad_crosscheck"] = "conflicting"
        else:
            cross["state"] = "match"
            cross["date_match"] = "exact" if iss and dd else "not_compared"
    else:
        cross["state"] = "no_dcad_record"
    rec["dcad_crosscheck"] = cross
    rec["parcel_identifier"] = pid
    rec["link"] = {"method": "portal_main_parcel_exact_dcad_pid", "normalization": cfg["parcelRegex"],
                   "group_zip": f"runs/full-2026-11/group/{pid}.zip"}
    return rec


def portal_addr_key_from_rec(rec):
    a = (rec.get("selection") or {}).get("address_key")
    return a
