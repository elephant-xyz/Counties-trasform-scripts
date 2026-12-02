"""Stricter street-address standardization shared by the wave-2 linker (permit side and DCAD
situs side go through the same function, so a match means the same standardized string).

Steps: uppercase; drop text after the first comma; drop unit designators and their value
(STE/SUITE/UNIT/APT/BLDG/#/SPC/LOT/RM/FL); full direction words -> N/S/E/W/NE/NW/SE/SW;
USPS Publication 28 street suffixes -> standard abbreviation (only the last suffix-like token
after the street name, so "PARK" in "PARK LN" stays); strip punctuation and repeated spaces.
A trailing "TX 75xxx" or city name is removed by the caller-supplied city list.
"""
import re

SUFFIX = {
    "ALLEY": "ALY", "ALY": "ALY", "AVENUE": "AVE", "AVE": "AVE", "AV": "AVE", "BOULEVARD": "BLVD", "BLVD": "BLVD",
    "BEND": "BND", "BND": "BND", "BRANCH": "BR", "BR": "BR", "BYPASS": "BYP", "CIRCLE": "CIR", "CIR": "CIR",
    "CIRCL": "CIR", "CRCL": "CIR", "COURT": "CT", "CT": "CT", "CRT": "CT", "COVE": "CV", "CV": "CV", "CREEK": "CRK",
    "CRK": "CRK", "CROSSING": "XING", "XING": "XING", "CRSG": "XING", "DRIVE": "DR", "DR": "DR", "DRV": "DR",
    "EXPRESSWAY": "EXPY", "EXPY": "EXPY", "FREEWAY": "FWY", "FWY": "FWY", "GLEN": "GLN", "GLN": "GLN",
    "GROVE": "GRV", "GRV": "GRV", "HEIGHTS": "HTS", "HTS": "HTS", "HIGHWAY": "HWY", "HWY": "HWY", "HILL": "HL",
    "HL": "HL", "HOLLOW": "HOLW", "HOLW": "HOLW", "LANE": "LN", "LN": "LN", "LOOP": "LOOP", "LP": "LOOP",
    "MEADOW": "MDW", "MDW": "MDW", "MEADOWS": "MDWS", "MDWS": "MDWS", "PARKWAY": "PKWY", "PKWY": "PKWY",
    "PKY": "PKWY", "PLACE": "PL", "PL": "PL", "PLAZA": "PLZ", "PLZ": "PLZ", "POINT": "PT", "PT": "PT",
    "RIDGE": "RDG", "RDG": "RDG", "ROAD": "RD", "RD": "RD", "ROW": "ROW", "RUN": "RUN", "SQUARE": "SQ", "SQ": "SQ",
    "STREET": "ST", "ST": "ST", "STR": "ST", "TERRACE": "TER", "TER": "TER", "TERR": "TER", "TRACE": "TRCE",
    "TRCE": "TRCE", "TRAIL": "TRL", "TRL": "TRL", "TR": "TRL", "TURNPIKE": "TPKE", "VIEW": "VW", "VW": "VW",
    "VILLAGE": "VLG", "VLG": "VLG", "VISTA": "VIS", "VIS": "VIS", "WALK": "WALK", "WAY": "WAY", "WY": "WAY",
    "PATH": "PATH", "PASS": "PASS", "PARK": "PARK", "CREST": "CRST", "CRST": "CRST", "ESTATES": "ESTS",
    "LANDING": "LNDG", "LNDG": "LNDG", "SPRINGS": "SPGS", "SPGS": "SPGS", "STATION": "STA", "CENTER": "CTR",
    "CTR": "CTR", "OVAL": "OVAL", "PIKE": "PIKE", "SPUR": "SPUR",
}
DIRS = {"NORTH": "N", "SOUTH": "S", "EAST": "E", "WEST": "W", "NORTHEAST": "NE", "NORTHWEST": "NW",
        "SOUTHEAST": "SE", "SOUTHWEST": "SW", "N": "N", "S": "S", "E": "E", "W": "W", "NE": "NE", "NW": "NW",
        "SE": "SE", "SW": "SW"}
UNIT = r"(?:STE|SUITE|UNIT|APT|APARTMENT|BLDG|BUILDING|SPC|SPACE|LOT|RM|ROOM|FL|FLOOR|#)"


def std(s, cities=()):
    if not s:
        return None
    s = str(s).upper().split(",")[0]
    s = re.sub(r"\b(TX|TEXAS)\b\s*\d{5}(-\d{4})?\s*$", "", s).strip()
    s = re.sub(r"\s\d{5}(-\d{4})?\s*$", "", s)
    for c in cities:
        s = re.sub(r"\s+" + re.escape(c) + r"\s*$", "", s)
    s = re.sub(r"\s*" + UNIT + r"\s*[.:]?\s*[A-Z0-9-]*\s*$", "", s)  # "Ste:238" (Dallas OpenData) as well as "STE 238"
    s = re.sub(r"\s#\s*\S+", "", s)
    s = re.sub(r"[^A-Z0-9 /]", " ", s)
    s = re.sub(r"(?<=\d) 1/2\b", "", s)  # half numbers: DCAD keeps them in STREET_HALF_NUM, sources vary
    toks = s.split()
    if not toks:
        return None
    toks = [DIRS.get(t, t) if i in (1, len(toks) - 1) else t for i, t in enumerate(toks)]
    # last suffix-like token (before an optional trailing direction)
    end = len(toks) - 1
    if end >= 2 and toks[end] in DIRS.values():
        end -= 1
    if end >= 2 and toks[end] in SUFFIX:
        toks[end] = SUFFIX[toks[end]]
    return " ".join(toks)


def unit(s):
    """Unit/suite value from a raw address string, or None."""
    if not s:
        return None
    s = str(s).upper().split(",")
    head = s[0]
    rest = " ".join(s[1:])
    for part in (head, rest):
        m = re.search(r"(?:\b" + UNIT[3:-1] + r")\b\.?\s*:?\s*([A-Z0-9-]+)", part) or re.search(r"#\s*([A-Z0-9-]+)", part)
        if m:
            u = m.group(1).lstrip("0") or "0"
            return u
    return None
