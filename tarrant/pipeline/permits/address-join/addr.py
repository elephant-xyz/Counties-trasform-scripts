"""Shared address normalisation for the permit address joins (repair/permits/address-join/).

norm_street(s) -> canonical street string: upper case, punctuation removed, directions and
suffixes reduced to their USPS abbreviations, ordinal words kept as written. key(number, street,
zip5) -> 'NUMBER|STREET|ZIP5' (zip optional). Only exact equality of these keys is used to join;
nothing is fuzzy.
"""
import re

SUFFIX = {'STREET': 'ST', 'STR': 'ST', 'AVENUE': 'AVE', 'AV': 'AVE', 'DRIVE': 'DR', 'ROAD': 'RD', 'LANE': 'LN',
          'BOULEVARD': 'BLVD', 'BLV': 'BLVD', 'COURT': 'CT', 'CIRCLE': 'CIR', 'PLACE': 'PL', 'PARKWAY': 'PKWY',
          'PKY': 'PKWY', 'TRAIL': 'TRL', 'TR': 'TRL', 'HIGHWAY': 'HWY', 'FREEWAY': 'FWY', 'EXPRESSWAY': 'EXPY',
          'TERRACE': 'TER', 'SQUARE': 'SQ', 'CROSSING': 'XING', 'COVE': 'CV', 'POINT': 'PT', 'RIDGE': 'RDG',
          'MOUNT': 'MT', 'HOLLOW': 'HOLW', 'LOOP': 'LOOP', 'PATH': 'PATH', 'RUN': 'RUN', 'WAY': 'WAY', 'ROW': 'ROW',
          'GLEN': 'GLN', 'HEIGHTS': 'HTS', 'VIEW': 'VW', 'VISTA': 'VIS', 'BEND': 'BND', 'CREEK': 'CRK', 'PASS': 'PASS',
          'MEADOW': 'MDW', 'MEADOWS': 'MDWS', 'SPRINGS': 'SPGS', 'PLAZA': 'PLZ', 'ALLEY': 'ALY', 'CENTER': 'CTR'}
DIRS = {'NORTH': 'N', 'SOUTH': 'S', 'EAST': 'E', 'WEST': 'W', 'NORTHEAST': 'NE', 'NORTHWEST': 'NW', 'SOUTHEAST': 'SE', 'SOUTHWEST': 'SW'}

def norm_street(s):
    if not s:
        return None
    s = re.sub(r"[.,#']", ' ', s.upper())
    s = re.sub(r'\s+', ' ', s).strip()
    toks = [DIRS.get(t, t) for t in s.split(' ')]
    if toks and toks[-1] in SUFFIX:
        toks[-1] = SUFFIX[toks[-1]]
    return ' '.join(toks) or None

def norm_number(n):
    if n is None:
        return None
    m = re.match(r'^\s*0*(\d+)', str(n))
    return m.group(1) if m else None

def zip5(z):
    m = re.match(r'^\s*(\d{5})', str(z or ''))
    return m.group(1) if m else None

def key(number, street, zipc=None):
    n, s = norm_number(number), norm_street(street)
    if not n or not s:
        return None
    return f'{n}|{s}|{zip5(zipc) or ""}' if zipc is not None else f'{n}|{s}'

UNIT = re.compile(r'\s+(?:APT|UNIT|STE|SUITE|BLDG|#|SPC|LOT|FL|RM)\s*[:#]?\s*[A-Z0-9-]*\s*$', re.I)

def split_line(line):
    """'2646 ELSIE FAYE HEGGINS ST' -> ('2646', 'ELSIE FAYE HEGGINS ST', unit or None). Range numbers
    ('100-120 MAIN ST') and lines without a leading number return (None, None, None)."""
    if not line:
        return None, None, None
    s = re.sub(r'\s+', ' ', line.upper()).strip()
    # "3976 CROWN SHORE DR, #103, DALLAS, TX": keep the street part, a "#unit" part as the unit
    parts = [p.strip() for p in s.split(',')]
    s = parts[0]
    unit = next((p for p in parts[1:] if p.startswith('#') or re.match(r'^(APT|UNIT|STE|SUITE|BLDG)\b', p)), None)
    m = UNIT.search(s)
    if m:
        unit = unit or m.group(0).strip(); s = s[:m.start()].strip()
    m = re.match(r'^(\d+)(?:\s+1/2)?\s+(.+)$', s)
    if not m:
        return None, None, None
    return m.group(1), m.group(2), unit
