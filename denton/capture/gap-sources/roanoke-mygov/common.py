"""Shared helpers for the Denton County MyGov harvest (stdlib only; run with python3 -I).

Address normalization, the DCAD roll index, exact-address linking, date evidence
classification, staff/owner redaction, atomic writes and the xlsx reader.
"""
import collections
import csv
import datetime as dt
import hashlib
import html
import json
import os
import re
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROLL = "~/oracle-jobs/tx-denton/downloads/dcad/nightly/nightly_appraisals.csv"
GROUP_DIR = "~/oracle-jobs/tx-denton/runs/full-2026-11/group"
DCAD_ISSUERS = "~/oracle-jobs/tx-denton/permit-portals/mygov/dcad-permits-mygov-issuers.jsonl"
COUNTY_FIPS = "48121"
COUNTY_KEY = "tx-denton"

TENANTS = {
    "double_oak_tx": {"slug": "double_oak_tx", "city_unit": "C30", "jurisdiction": "double-oak",
                      "city": "DOUBLE OAK", "coverage_start": "2022-08", "coverage_end": None,
                      "reports": False},
    "westlake_tx": {"slug": "westlake_tx", "city_unit": "C44", "jurisdiction": "westlake",
                    "city": "WESTLAKE", "coverage_start": "2007", "coverage_end": None, "reports": False},
    "celina_tx": {"slug": "celina_tx", "city_unit": "C49", "jurisdiction": "celina",
                  "city": "CELINA", "coverage_start": "2017-10", "coverage_end": "2025-11",
                  "reports": False},
    "little_elm_tx": {"slug": "little_elm_tx", "city_unit": "C13", "jurisdiction": "little-elm",
                      "city": "LITTLE ELM", "coverage_start": "2006-06", "coverage_end": None,
                      "reports": True},
}
TENANTS["roanoke_tx"] = {"slug": "roanoke_tx", "city_unit": "C17", "jurisdiction": "roanoke-mygov",
                         "city": "ROANOKE", "coverage_start": None, "coverage_end": None, "reports": False}
ORDER = ["roanoke_tx"]

SUFFIX = {"DRIVE": "DR", "DR": "DR", "STREET": "ST", "ST": "ST", "LANE": "LN", "LN": "LN", "COURT": "CT",
          "CT": "CT", "ROAD": "RD", "RD": "RD", "TRAIL": "TRL", "TRL": "TRL", "TR": "TRL", "AVENUE": "AVE",
          "AVE": "AVE", "AV": "AVE", "BOULEVARD": "BLVD", "BLVD": "BLVD", "PARKWAY": "PKWY", "PKWY": "PKWY",
          "CIRCLE": "CIR", "CIR": "CIR", "PLACE": "PL", "PL": "PL", "WAY": "WAY", "WY": "WAY", "COVE": "CV",
          "CV": "CV", "LOOP": "LOOP", "TERRACE": "TER", "TER": "TER", "HIGHWAY": "HWY", "HWY": "HWY",
          "PASS": "PASS", "PATH": "PATH", "RUN": "RUN", "CROSSING": "XING", "XING": "XING", "POINT": "PT",
          "PT": "PT", "SQUARE": "SQ", "SQ": "SQ", "BEND": "BND", "BND": "BND", "RIDGE": "RDG", "RDG": "RDG",
          "HOLLOW": "HOLW", "HOLW": "HOLW", "GROVE": "GRV", "GRV": "GRV", "VIEW": "VW", "VW": "VW",
          "ROW": "ROW", "WALK": "WALK", "ALLEY": "ALY", "ALY": "ALY", "TRACE": "TRCE", "TRCE": "TRCE"}
# Only end-of-street suffix tokens are stripped for the *search* text (search is a substring match).
SEARCH_STRIP = {"DRIVE", "DR", "STREET", "ST", "LANE", "LN", "COURT", "CT", "ROAD", "RD", "TRAIL", "TRL",
                "AVENUE", "AVE", "BOULEVARD", "BLVD", "PARKWAY", "PKWY", "CIRCLE", "CIR", "PLACE", "PL",
                "WAY", "COVE", "CV", "LOOP", "TERRACE", "TER"}
DIRS = {"NORTH": "N", "SOUTH": "S", "EAST": "E", "WEST": "W", "N": "N", "S": "S", "E": "E", "W": "W",
        "NORTHEAST": "NE", "NORTHWEST": "NW", "SOUTHEAST": "SE", "SOUTHWEST": "SW",
        "NE": "NE", "NW": "NW", "SE": "SE", "SW": "SW"}
UNIT_RE = re.compile(r"\s+(?:STE|SUITE|APT|UNIT|BLDG|#)\s*[\w-]*\s*$", re.I)
NORMALIZATION_VERSION = "mygov-situs-v2"


def norm_street(street, suffix=""):
    s = re.sub(r"[.,]", " ", f"{street} {suffix}".upper())
    toks = s.split()
    out = []
    for i, t in enumerate(toks):
        if i == 0 and len(toks) > 1 and t in DIRS:
            out.append(DIRS[t])
        elif i == len(toks) - 1 and t in SUFFIX:
            out.append(SUFFIX[t])
        else:
            out.append(t)
    return " ".join(out)


def norm_addr(num, street, suffix=""):
    return f"{num.strip().upper()} {norm_street(street, suffix)}".strip()


def mygov_addr_keys(address):
    """'2525 Lakebend Dr., Little Elm, TX 75068' -> (['2525 LAKEBEND DR'], 'LITTLE ELM', unit or None).
    Leading names ('Sutton Fields Ph 3E 5941 Edward Dr.') may hold numbers, so every
    '<number> <word starting with a letter>...' parse is returned, last one first. Unit designators
    are split off because DCAD situs has no unit; the unit is kept in the link basis."""
    parts = [p.strip() for p in (address or "").split(",")]
    city = parts[1].upper() if len(parts) > 1 else ""
    first = parts[0] if parts else ""
    unit = None
    um = UNIT_RE.search(first)
    if um:
        unit = um.group(0).strip()
        first = first[:um.start()]
    keys = []
    toks = first.split()
    for i, t in enumerate(toks[:-1]):
        if re.fullmatch(r"\d+[A-Z]?", t, re.I) and re.match(r"[A-Z]", toks[i + 1], re.I):
            keys.append(norm_addr(t, " ".join(toks[i + 1:])))
    return keys[::-1], city, unit


def mygov_addr_key(address):
    keys, city, unit = mygov_addr_keys(address)
    return (keys[0] if keys else None), city, unit


def search_street(name):
    """DCAD street name -> search text: suffix tokens stripped from the end, punctuation removed."""
    toks = re.sub(r"[.,]", " ", name).split()
    while len(toks) > 1 and toks[-1].upper() in SEARCH_STRIP:
        toks.pop()
    return " ".join(toks).upper()


class Dcad:
    """County-wide exact-situs index from the DCAD nightly roll."""

    def __init__(self, roll=ROLL):
        self.roll = roll
        self.by_addr = collections.defaultdict(set)   # norm addr -> {(pid, city_unit)}
        self.streets_county = set()                   # norm street (prefix+name+suffix)
        self.street_names_by_unit = collections.defaultdict(collections.Counter)
        self.pids = {}                                # pid -> (city_unit, norm addr or None, street name)
        st = os.stat(roll)
        self.fingerprint = {"path": roll, "bytes": st.st_size, "mtime": int(st.st_mtime)}
        for r in csv.DictReader(open(roll, errors="replace")):
            p = r["pid"].strip()
            if not p.isdigit():
                continue
            pid = int(p)
            unit = r["cityTaxingUnitCode"].strip()
            name = r["situsStreetName"].strip()
            if name:
                self.street_names_by_unit[unit][name] += 1
            key = None
            if name:
                pre = r["situsStreetPrefix"].strip()
                street = norm_street(f"{pre} {name}" if pre else name, r["situsStreetSuff"])
                self.streets_county.add(street)
                if r["situsStreetNumb"].strip():
                    key = f"{r['situsStreetNumb'].strip().upper()} {street}"
                    self.by_addr[key].add((pid, unit))
            self.pids[pid] = (unit, key, name)

    def link(self, address, city_unit):
        """Exact normalized situs link. Returns dict with parcel_identifier or reason."""
        keys, city, unit = mygov_addr_keys(address)
        hits = [k for k in keys if k in self.by_addr]
        key = hits[0] if len(hits) == 1 else (keys[0] if keys else None)
        basis = {"normalized_address": key, "source_city": city, "unit": unit,
                 "normalization": NORMALIZATION_VERSION}
        if len(hits) > 1:
            basis["alternative_parses"] = hits
        if not key:
            return {"parcel_identifier": None, "reason": "no_dcad_match", "detail": "no_house_number", **basis}
        if len(hits) > 1:
            pids = sorted({p for k in hits for p, _ in self.by_addr[k]})
            if len(pids) > 1:
                return {"parcel_identifier": None, "reason": "ambiguous_dcad_match", "detail": "multiple_address_parses",
                        "candidates": pids, **basis}
            key = hits[0]
        cands = self.by_addr.get(key, set())
        in_unit = sorted({p for p, u in cands if u == city_unit})
        uninc = sorted({p for p, u in cands if not u})
        other = sorted({p for p, u in cands if u and u != city_unit})
        if len(in_unit) == 1:
            return {"parcel_identifier": in_unit[0], "method": "exact_situs_address_city_unit", **basis}
        if len(in_unit) > 1:
            return {"parcel_identifier": None, "reason": "ambiguous_dcad_match", "candidates": in_unit, **basis}
        if len(uninc) == 1 and not other:
            return {"parcel_identifier": uninc[0], "method": "exact_situs_address_unincorporated", **basis}
        if uninc or other:
            # The address exists in the roll only in another city or ambiguously; never pick one.
            reason = "ambiguous_dcad_match" if len(uninc) + len(other) > 1 else "no_dcad_match"
            return {"parcel_identifier": None, "reason": reason, "detail": "address_only_outside_city_unit",
                    "candidates": uninc + other, **basis}
        street = key.split(" ", 1)[1] if " " in key else key
        if street not in self.streets_county:
            return {"parcel_identifier": None, "reason": "non_denton_address",
                    "detail": "street_not_in_dcad_roll", **basis}
        return {"parcel_identifier": None, "reason": "no_dcad_match", "detail": "house_number_not_in_roll", **basis}


def group_zip_exists(pid):
    return os.path.exists(os.path.join(GROUP_DIR, f"{pid}.zip"))


# ---------------------------------------------------------------- dates
MIN_YEAR = 1980
MAX_DATE = dt.date(2027, 12, 31)


def _state_for(d, raw, label):
    if d is None:
        return {"raw": raw, "value": None, "state": "invalid_quarantined", "label": label,
                "why": "unparseable_or_zero"}
    if d.year < MIN_YEAR or d.date() > MAX_DATE:
        return {"raw": raw, "value": None, "state": "invalid_quarantined", "label": label,
                "why": "out_of_range"}
    return {"raw": raw, "value": d.strftime("%Y-%m-%dT%H:%M:%SZ") if (d.hour or d.minute or d.second)
            else d.strftime("%Y-%m-%d"), "state": "confirmed_present", "label": label}


def date_field(raw, label, kind="sql"):
    """Classify one source date. kind: 'sql' ('YYYY-MM-DD HH:MM:SS', UTC as stored by MyGov),
    'epoch' (unix seconds), 'mdy' ('MM/DD/YYYY'). Missing -> unknown. Never synthesized."""
    if raw is None or raw == "":
        return {"raw": raw, "value": None, "state": "unknown", "label": label}
    try:
        if kind == "epoch":
            v = int(raw)
            if v <= 0:
                return _state_for(None, raw, label)
            return _state_for(dt.datetime.fromtimestamp(v, dt.timezone.utc), raw, label)
        s = str(raw).strip()
        if s.startswith("0000-00-00") or s.startswith("00/00"):
            return _state_for(None, raw, label)
        if kind == "mdy":
            return _state_for(dt.datetime.strptime(s[:10], "%m/%d/%Y"), raw, label)
        if len(s) >= 19:
            return _state_for(dt.datetime.strptime(s[:19], "%Y-%m-%d %H:%M:%S"), raw, label)
        return _state_for(dt.datetime.strptime(s[:10], "%Y-%m-%d"), raw, label)
    except (ValueError, OverflowError, OSError):
        return _state_for(None, raw, label)


# ---------------------------------------------------------------- redaction
DROP_KEY_RE = re.compile(r"(?i)^(associated_users|associated_users_json|user|responsible_user|"
                         r"responsible_away_info|.*email.*|.*phone.*|.*owner.*|applicant.*|"
                         r"contact_name|created_by_name|inspector_name)$")
BY_NAME_RE = re.compile(r"(<em>\s*by\s*</em>\s*)<span>[^<]*</span>", re.I)


def redact(obj, dropped=None):
    """Drop staff/owner personal data that the harvest does not need. Returns (clean, dropped_paths)."""
    if dropped is None:
        dropped = collections.Counter()
    if isinstance(obj, dict):
        out = {}
        for k, v in obj.items():
            if DROP_KEY_RE.match(str(k)):
                dropped[str(k)] += 1
                continue
            if isinstance(v, str) and k in ("col3", "col1", "col2"):
                nv = BY_NAME_RE.sub(r"\1<span>[redacted]</span>", v)
                if nv != v:
                    dropped[f"{k}:by_name"] += 1
                out[k] = nv
            else:
                out[k] = redact(v, dropped)[0]
        return out, dropped
    if isinstance(obj, list):
        return [redact(v, dropped)[0] for v in obj], dropped
    return obj, dropped


# ---------------------------------------------------------------- io
def sha256_bytes(b):
    return hashlib.sha256(b).hexdigest()


def canon(obj):
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()


def write_json(path, obj, indent=None):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = f"{path}.tmp.{os.getpid()}"
    with open(tmp, "w") as f:
        json.dump(obj, f, indent=indent, ensure_ascii=False)
    os.replace(tmp, path)


def read_json(path, default=None):
    try:
        with open(path) as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


def read_xlsx(f):
    z = zipfile.ZipFile(f)
    ss = []
    if "xl/sharedStrings.xml" in z.namelist():
        x = z.read("xl/sharedStrings.xml").decode()
        for si in re.findall(r"<si>(.*?)</si>", x, re.S):
            ss.append(html.unescape("".join(re.findall(r"<t[^>]*>(.*?)</t>", si, re.S))))
    out = []
    for sh in sorted(n for n in z.namelist() if n.startswith("xl/worksheets/sheet")):
        x = z.read(sh).decode()
        for r in re.findall(r"<row[^>]*>(.*?)</row>", x, re.S):
            row = {}
            for attrs, body in re.findall(r"<c ([^>]*?)(?:/>|>(.*?)</c>)", r, re.S):
                ref = re.search(r'r="([A-Z]+)\d+"', attrs).group(1)
                v = re.search(r"<v>(.*?)</v>", body or "")
                t = re.search(r't="(\w+)"', attrs)
                val = html.unescape(v.group(1)) if v else (html.unescape(re.sub("<[^>]+>", "", body)) if body else "")
                if t and t.group(1) == "s" and v:
                    val = ss[int(v.group(1))]
                row[ref] = val
            out.append(row)
    if not out:
        return []
    hdr = out[0]
    return [{hdr.get(k, k): v for k, v in r.items()} for r in out[1:]]
