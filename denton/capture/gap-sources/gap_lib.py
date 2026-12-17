"""Shared helpers for the Denton County (48121) gap-source snapshots. Standard library only; run with python3 -I.

Link rules (kit v0.203.0 permit-evidence preflight):
- exact parcel id = DCAD pID present in the DCAD nightly roll -> linked;
- otherwise exact normalized address vs DCAD situs -> candidate only (never a link);
- anything ambiguous / missing -> unlinked with a reason. Dates are never synthesized.
"""
import csv
import hashlib
import json
import os
import re
from datetime import date, datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
PERMIT_PORTALS = os.path.dirname(HERE)
TX_DENTON = os.path.dirname(PERMIT_PORTALS)
DCAD_ROLL = os.path.join(TX_DENTON, "downloads", "dcad", "nightly", "nightly_appraisals.csv")
DCAD_PERMITS = os.path.join(TX_DENTON, "downloads", "dcad-certified-json", "dcad-permits-2026.jsonl")
SNAPSHOTS = os.path.join(PERMIT_PORTALS, "snapshots")
KIT = "soofi-xyz team kit v0.203.0"
ADDR_RULE = "GAP-ADDR v1 (etrakit-norm-v1 address key; candidate only)"


def utc_now():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def sha256_file(p):
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    return h.hexdigest()


SUFFIX = {"DRIVE": "DR", "STREET": "ST", "AVENUE": "AVE", "AV": "AVE", "ROAD": "RD", "LANE": "LN",
          "COURT": "CT", "CIRCLE": "CIR", "BOULEVARD": "BLVD", "PARKWAY": "PKWY", "PKY": "PKWY",
          "PLACE": "PL", "TRAIL": "TRL", "TR": "TRL", "TERRACE": "TER", "HIGHWAY": "HWY", "COVE": "CV",
          "POINT": "PT", "SQUARE": "SQ", "CROSSING": "XING", "BEND": "BND", "RIDGE": "RDG",
          "GROVE": "GRV", "VIEW": "VW", "HOLLOW": "HOLW", "GLEN": "GLN", "CREEK": "CRK",
          "MEADOW": "MDW", "MEADOWS": "MDWS", "HILL": "HL", "HILLS": "HLS", "PLAZA": "PLZ",
          "EXPRESSWAY": "EXPY", "FREEWAY": "FWY", "ALLEY": "ALY", "HEIGHTS": "HTS",
          "ESTATES": "EST", "LANDING": "LNDG", "SPRINGS": "SPGS", "VALLEY": "VLY"}
DIRS = {"NORTH": "N", "SOUTH": "S", "EAST": "E", "WEST": "W"}
UNIT_RE = re.compile(r"\s(?:#|APT\b|UNIT\b|STE\b|SUITE\b|BLDG\b|BUILDING\b|SPC\b|SPACE\b|LOT\b|"
                     r"RM\b|ROOM\b|FL\b|FLOOR\b).*$")


def norm_address(a):
    """number + street key, units dropped (same as etrakit-norm-v1). None when not a single house number."""
    s = (a or "").upper().replace(".", " ").replace(",", " ")
    s = " ".join(s.split())
    s = re.sub(r"#\s*\S+", " #X", s)
    s = UNIT_RE.sub("", " " + s).strip()
    toks = s.split()
    if len(toks) < 2 or not re.fullmatch(r"\d+[A-Z]?", toks[0]):
        return None
    if toks[1] in DIRS:
        toks[1] = DIRS[toks[1]]
    if toks[-1] in SUFFIX and len(toks) > 2:
        toks[-1] = SUFFIX[toks[-1]]
    return " ".join(toks)


class Roll:
    """DCAD nightly roll: pid -> city code, and situs key -> pids."""

    def __init__(self):
        self.pid_city = {}
        self.situs = {}
        with open(DCAD_ROLL, newline="", encoding="utf-8", errors="replace") as f:
            for r in csv.DictReader(f):
                pid = (r.get("pid") or "").strip()
                if not pid:
                    continue
                self.pid_city[pid] = (r.get("cityTaxingUnitCode") or "").strip()
                parts = [(r.get(k) or "").strip() for k in ("situsStreetNumb", "situsStreetPrefix",
                                                            "situsStreetName", "situsStreetSuff")]
                k = norm_address(" ".join(p for p in parts if p))
                if k:
                    self.situs.setdefault(k, set()).add(pid)
        self.sha256 = sha256_file(DCAD_ROLL)

    def address_candidates(self, address, city_code):
        """Returns (key, candidate_pids_all, candidate_pids_in_city)."""
        k = norm_address(address)
        if not k:
            return None, [], []
        pids = sorted(self.situs.get(k, ()), key=int)
        return k, pids, [p for p in pids if self.pid_city.get(p) == city_code]


def dcad_permit_numbers(issuer):
    out = {}
    with open(DCAD_PERMITS) as f:
        for line in f:
            if ('"%s"' % issuer) not in line:
                continue
            r = json.loads(line)
            if r.get("issuer") != issuer:
                continue
            k = re.sub(r"\s+", "", (r.get("permitNumber") or "").upper())
            if k:
                out.setdefault(k, []).append({"pID": str(r.get("pID")), "issueDate": (r.get("issueDate") or "")[:10]})
    return out


DATE_RE = re.compile(r"(\d{1,2})/(\d{1,2})/(\d{4})")


def date_field(raw, label, observed_on=None):
    """Evidence-state date. Never synthesizes. Blank list cell -> unknown (not confirmed_empty)."""
    v = (raw or "").strip()
    out = {"evidence_state": None, "raw": raw if raw else None, "source_label": label, "value": None}
    if not v:
        out["evidence_state"] = "unknown"
        return out
    m = DATE_RE.fullmatch(v)
    if not m:
        out.update(evidence_state="invalid_quarantined", note="unparseable")
        return out
    mo, d, y = map(int, m.groups())
    try:
        dt = date(y, mo, d)
    except ValueError:
        out.update(evidence_state="invalid_quarantined", note="impossible_calendar_date")
        return out
    if dt == date(1899, 12, 30) or y < 1990:
        out.update(evidence_state="invalid_quarantined", note="placeholder_or_before_source_history")
        return out
    if observed_on and dt > observed_on:
        out.update(evidence_state="invalid_quarantined", note="future_date")
        return out
    out.update(evidence_state="confirmed_present", value=dt.isoformat())
    return out


def unavailable(note):
    return {"evidence_state": "unavailable", "note": note, "raw": None, "source_label": None, "value": None}


def write_snapshot(jurisdiction, linked, candidates, unlinked, summary):
    d = os.path.join(SNAPSHOTS, jurisdiction)
    os.makedirs(d, exist_ok=True)
    shas = {}
    for name, rows in (("linked-permits.jsonl", linked), ("candidates.jsonl", candidates),
                       ("unlinked-permits.jsonl", unlinked)):
        p = os.path.join(d, name)
        tmp = p + ".tmp"
        with open(tmp, "w") as f:
            for r in sorted(rows, key=lambda r: r["permit_number_normalized"]):
                f.write(json.dumps(r, sort_keys=True) + "\n")
        os.replace(tmp, p)
        shas[name] = sha256_file(p)
    summary = dict(summary)
    summary.update({"snapshotSha256": shas["linked-permits.jsonl"], "candidatesSha256": shas["candidates.jsonl"],
                    "unlinkedSha256": shas["unlinked-permits.jsonl"], "completedAt": utc_now(),
                    "jurisdictionKey": jurisdiction, "countyKey": "tx-denton", "countyName": "Denton County, TX",
                    "fips": "48121", "kit": KIT,
                    "files": {k: {"path": os.path.join(d, k), "sha256": v} for k, v in shas.items()}})
    with open(os.path.join(d, "summary.json"), "w") as f:
        json.dump(summary, f, indent=2, sort_keys=False)
    return d, summary


# ---- ADDR-ONE-PID v1 on the 2026-11-30 nightly roll (added 2026-11-30 for the small-city gap pass) ----
NIGHTLY_1130 = os.path.join(TX_DENTON, "downloads", "dcad", "nightly-20261130", "nightly_appraisals.csv")
TARGETS = os.path.join(PERMIT_PORTALS, "gap-buildings", "targets.jsonl")
ADDR_ONE_PID = ("ADDR-ONE-PID v1 (exact normalized site address -> exactly one DCAD pID with cityTaxingUnitCode = issuer "
                "in nightly-20261130; printed ZIP must equal situs ZIP)")


class CityRoll:
    """nightly-20261130 restricted to one or more cityTaxingUnitCodes ('' = unincorporated)."""

    def __init__(self, codes):
        codes = set(codes)
        self.codes = codes
        self.addr, self.pzip, self.pcode, self.all_pids = {}, {}, {}, set()
        with open(NIGHTLY_1130, newline="", encoding="cp1252", errors="replace") as f:
            for r in csv.DictReader(f):
                p = (r.get("pid") or "").strip()
                if not p.isdigit():
                    continue
                pid = str(int(p))
                self.all_pids.add(pid)
                c = (r.get("cityTaxingUnitCode") or "").strip()
                if c not in codes:
                    continue
                self.pcode[pid] = c
                self.pzip[pid] = (r.get("situsZip") or "").strip()[:5]
                a = r.get("situs_street_address") or " ".join(
                    x for x in ((r.get(k) or "").strip() for k in ("situsStreetNumb", "situsStreetPrefix",
                                                                   "situsStreetName", "situsStreetSuff")) if x)
                k = norm_address(a)
                if k:
                    self.addr.setdefault((c, k), set()).add(pid)
        self.sha256 = sha256_file(NIGHTLY_1130)

    def link(self, address, code, zip5=None):
        """-> dict(status in linked|no_address|not_in_roll|multiple_pids|zip_differs, pid, key, pids)."""
        k = norm_address(address) if address else None
        if not k:
            return {"status": "no_address", "pid": None, "key": None, "pids": []}
        pids = sorted(self.addr.get((code, k), ()), key=int)
        if not pids:
            return {"status": "not_in_roll", "pid": None, "key": k, "pids": []}
        if len(pids) > 1:
            return {"status": "multiple_pids", "pid": None, "key": k, "pids": pids}
        pid = pids[0]
        if zip5 and self.pzip.get(pid) and zip5[:5] != self.pzip[pid]:
            return {"status": "zip_differs", "pid": None, "key": k, "pids": pids}
        return {"status": "linked", "pid": pid, "key": k, "pids": pids}

    def street_candidates(self, address, code):
        """Suffix-less source address: number + street name prefix match. Candidate evidence only, never a link."""
        k = norm_address(address) if address else None
        if not k:
            return []
        out = set()
        for (c, kk), pids in self.addr.items():
            if c == code and (kk == k or kk.startswith(k + " ")):
                out |= pids
        return sorted(out, key=int)


def target_pids(code=None):
    out = set()
    with open(TARGETS) as f:
        for line in f:
            r = json.loads(line)
            cc = [t for t in (r.get("taxingUnits") or "").split(",") if re.fullmatch(r"C\d\d", t)]
            c = cc[0] if cc else ""
            if code is None or c == code:
                out.add(str(int(r["pid"])))
    return out
