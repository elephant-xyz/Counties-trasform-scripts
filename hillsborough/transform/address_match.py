"""Match issuer permit addresses to HCPA parcels (situs) when the issuer list has no parcel id.

A match is accepted only when exactly one parcel has that house number + street (+ ZIP when given).
Several parcels at one address (condos, units) or no parcel stay unmatched and go to the detail-page queue.
"""
import collections, gzip, json, re

SUFFIX = {"AVENUE": "AVE", "AV": "AVE", "STREET": "ST", "DRIVE": "DR", "ROAD": "RD", "BOULEVARD": "BLVD", "LANE": "LN",
          "COURT": "CT", "CIRCLE": "CIR", "PLACE": "PL", "TERRACE": "TER", "TERR": "TER", "PARKWAY": "PKWY", "HIGHWAY": "HWY",
          "TRAIL": "TRL", "WAY": "WAY", "LOOP": "LOOP", "LP": "LOOP", "COVE": "CV", "POINT": "PT", "PLAZA": "PLZ", "SQUARE": "SQ",
          "CROSSING": "XING", "RUN": "RUN", "PATH": "PATH", "PASS": "PASS", "BEND": "BND", "GLEN": "GLN", "HOLLOW": "HOLW"}
DIRS = {"NORTH": "N", "SOUTH": "S", "EAST": "E", "WEST": "W", "NORTHEAST": "NE", "NORTHWEST": "NW", "SOUTHEAST": "SE", "SOUTHWEST": "SW"}
UNIT = re.compile(r"\s(?:UNIT|APT|STE|SUITE|BLDG|#|LOT|SPC)\s*[\w\-]+.*$")


SUFFIX_SET = set(SUFFIX.values())


def has_trailing_unit(street):
    """'E Virginia Ave 1/2', 'W Fig St 1', 'S Carolina Ave C': something after the street suffix is a unit."""
    toks = re.sub(r"[^A-Z0-9/ ]", " ", street.upper()).split()
    toks = [SUFFIX.get(t, t) for t in toks]
    for i, t in enumerate(toks[:-1]):
        if t in SUFFIX_SET and i > 0:
            rest = toks[i + 1:]
            return bool(rest) and not all(r in DIRS.values() or r in DIRS for r in rest)
    return False


def street_key(street):
    s = re.sub(r"[^A-Z0-9 #]", " ", street.upper())
    s = UNIT.sub("", " " + s).strip()
    toks = [DIRS.get(t, SUFFIX.get(t, t)) for t in s.split()]
    # last token is a suffix only when it is in the suffix set; keep it, the parcel side is normalized the same way
    return " ".join(toks)


def split(addr):
    """'10213 Timberland Point Dr T 33647' / '303 BERRYFEST PL, Plant City [!], FL 33563-7213' -> (num, street, zip)"""
    a = addr.upper().replace("[!]", " ")
    z = re.search(r"\b(\d{5})(?:-\d{4})?\s*$", a)
    zip5 = z.group(1) if z else None
    a = a[: z.start()] if z else a
    a = a.split(",")[0]
    a = a.strip()
    while True:  # strip trailing city / state words, possibly several ('... TAMPA FL', '... T')
        b = re.sub(r"\s(?:T|TAMPA|PLANT CITY|FL)\s*$", "", a).strip()
        if b == a:
            break
        a = b
    m = re.match(r"^\s*(\d+)(?:-\d+)?\s+(.+)$", a)
    if not m:
        return None, None, zip5
    if has_trailing_unit(m.group(2)):
        return m.group(1), "UNIT:" + street_key(m.group(2)), zip5
    return m.group(1), street_key(m.group(2)), zip5


UNIT_WORDS = {"UNIT", "APT", "STE", "SUITE", "#", "BLDG", "LOT", "SPC", "NO"}


def unit_parts(street):
    """'E Virginia Ave 1/2' -> ('E VIRGINIA AVE', '1/2'); 'Pearl St, 1-C' handled by caller. None when no unit."""
    toks = re.sub(r"[^A-Z0-9/\- #]", " ", street.upper()).replace("#", " # ").split()
    norm = [DIRS.get(t, SUFFIX.get(t, t)) for t in toks]
    for i, t in enumerate(norm):
        if i > 0 and (t in SUFFIX_SET or t in UNIT_WORDS):
            j = i + 1 if t in SUFFIX_SET else i
            while j < len(norm) and norm[j] in DIRS.values():
                j += 1  # post-directional belongs to the street
            rest = [x for x in norm[j:] if x not in UNIT_WORDS]
            if rest:
                return " ".join(norm[:j] if t in SUFFIX_SET else norm[:i]), "".join(rest).lstrip("0") or "0"
            return None
    return None


def nosuffix(st):
    t = st.split()
    return " ".join(t[:-1]) if len(t) > 1 and t[-1] in SUFFIX_SET else st


def nodir(st):
    return " ".join(t for t in st.split() if t not in DIRS.values())


def _street_part(addr):
    a = addr.upper().replace("[!]", " ")
    a = re.sub(r"\b\d{5}(?:-\d{4})?\s*$", "", a).strip()
    parts = [p.strip() for p in a.split(",")]
    street = parts[0]
    if len(parts) > 1 and re.fullmatch(r"(?:UNIT|APT|STE|SUITE|BLDG|#)?\s*[A-Z0-9\-/]{1,6}", parts[1]):
        street = street + " " + parts[1]  # Plant City style '113 PEARL ST, 1-C, Plant City'
    while re.search(r"\s(?:T|TAMPA|PLANT CITY|FL)\s*$", street):
        street = re.sub(r"\s(?:T|TAMPA|PLANT CITY|FL)\s*$", "", street)
    m = re.match(r"^\s*\d+(?:-\d+)?\s+(.+)$", street)
    return m.group(1) if m else None


class Index:
    def __init__(self, situs_path):
        self.by_zip = collections.defaultdict(set); self.by_street = collections.defaultdict(set); self.by_nodir = collections.defaultdict(set); self.by_nosuffix = collections.defaultdict(set)
        self.by_unit = collections.defaultdict(set); self.by_unit_nz = collections.defaultdict(set)
        for r in json.load(gzip.open(situs_path, "rt")):
            num, st, _ = split(r.get("SITE_ADDR") or "")
            if not num or num == "0":
                continue
            z = (r.get("SITE_ZIP") or "")[:5]
            self.by_zip[(num, st, z)].add(r["STRAP"]); self.by_street[(num, st)].add(r["STRAP"])
            self.by_nodir[(num, nodir(st), z)].add(r["STRAP"])
            self.by_nosuffix[(num, nosuffix(st), z)].add(r["STRAP"])
            m = re.match(r"^\s*(\d+)\s+(.+)$", (r.get("SITE_ADDR") or "").upper())
            up = unit_parts(m.group(2)) if m else None
            if up:
                self.by_unit[(num, up[0], up[1], z)].add(r["STRAP"]); self.by_unit_nz[(num, up[0], up[1])].add(r["STRAP"])

    def match_unit(self, addr, num, z):
        sp = _street_part(addr)
        up = unit_parts(sp) if sp else None
        if not up:
            return None, "unit"
        c = self.by_unit.get((num, up[0], up[1], z)) if z else None
        if not c:
            c = self.by_unit_nz.get((num, up[0], up[1]))
        if c and len(c) == 1:
            return next(iter(c)), "matched"
        return None, "unit"

    def match(self, addr):
        num, st, z = split(addr or "")
        if not num:
            return None, "no_house_number"
        if st.startswith("UNIT:"):
            # Unit-level matching tested 2026-11-27 on 1,413 Tampa record pages: 87% agreement with the issuer's
            # parcel, below the 97.7% of plain addresses, so units are left for record pages (match_unit kept, unused).
            return None, "unit"
        c = self.by_zip.get((num, st, z)) if z else None
        if not c:
            c = self.by_street.get((num, st))
        if not c and z:
            c = self.by_nodir.get((num, nodir(st), z))
        if not c and z:
            c = self.by_nosuffix.get((num, nosuffix(st), z))
        if not c:
            return None, "no_parcel"
        if len(c) > 1:
            return None, "several_parcels"
        return next(iter(c)), "matched"
