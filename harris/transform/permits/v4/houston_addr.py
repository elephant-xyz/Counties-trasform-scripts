"""HCAD address index + permit address join for the HOUSTON-NOTES sources (v4, investigation only).
Rules (nothing fuzzy; ambiguous = unjoined): (1) the permit's own HCAD account when given; (2) house number + street
(pre-direction, name, suffix, post-direction normalised) [+ unit when both sides have one] + ZIP equal to exactly one
real_acct.txt situs; (3) house number + street name without direction/suffix tokens + ZIP, exactly one account;
(4) a point inside exactly one HCAD parcel polygon (done by repair/harris-tx-permits-v3/scripts/spatial-join.mjs)."""
import re, collections
SUFFIX = {'STREET':'ST','STR':'ST','AVENUE':'AVE','AV':'AVE','DRIVE':'DR','ROAD':'RD','LANE':'LN','LA':'LN','BOULEVARD':'BLVD','BLV':'BLVD','COURT':'CT','CIRCLE':'CIR','PLACE':'PL','PARKWAY':'PKWY','PKY':'PKWY','TRAIL':'TRL','TR':'TRL','HIGHWAY':'HWY','FREEWAY':'FWY','EXPRESSWAY':'EXPY','TERRACE':'TER','SQUARE':'SQ','CROSSING':'XING','COVE':'CV','POINT':'PT','RIDGE':'RDG','HOLLOW':'HOLW','GLEN':'GLN','HEIGHTS':'HTS','VIEW':'VW','VISTA':'VIS','BEND':'BND','CREEK':'CRK','MEADOW':'MDW','MEADOWS':'MDWS','SPRINGS':'SPGS','PLAZA':'PLZ','ALLEY':'ALY','CENTER':'CTR','LOOP':'LOOP','PATH':'PATH','RUN':'RUN','WAY':'WAY','ROW':'ROW','PASS':'PASS','WALK':'WALK'}
DIRS = {'NORTH':'N','SOUTH':'S','EAST':'E','WEST':'W','NORTHEAST':'NE','NORTHWEST':'NW','SOUTHEAST':'SE','SOUTHWEST':'SW'}
SUFSET = set(SUFFIX.values()) | {'CT','XING','ST','AVE','DR','RD','LN','BLVD','CIR','PL','PKWY','TRL','HWY','FWY','EXPY','TER','SQ','CV','PT'}
DIRSET = set(DIRS.values())
UNITKW = {'APT','UNIT','STE','SUITE','BLDG','BLD','#','SPC','LOT','FL','FLR','RM','STRP','STRIP','GARAG','OTHR','BLD'}
def toks(s):
    s = re.sub(r'\([^)]*\)', ' ', (s or '').upper()); s = re.sub(r"[.,#']", ' ', s)
    return [DIRS.get(t, SUFFIX.get(t, t)) for t in s.split()]
def core(street_toks):
    t = list(street_toks)
    while t and t[0] in DIRSET and len(t) > 1: t = t[1:]
    while t and (t[-1] in SUFSET or t[-1] in DIRSET) and len(t) > 1: t = t[:-1]
    return ' '.join(t)
def parse_addr(line, zip_=None):
    """'600 TRAVIS ST 3000 77002' -> (num, street_toks, unit, zip)"""
    s = (line or '').strip().upper()
    m = re.search(r'\s(\d{5})(?:-\d{4})?\s*$', s)
    if m: zip_ = m.group(1)  # the address's own ZIP wins; zip_ is the fallback
    if m: s = s[:m.start()]
    m = re.match(r'^(\d+)(?:\s*-\s*\d+)?\s+(?:(1/2|[A-Z])\s+)?(.*)$', s)
    if not m: return None
    num = m.group(1).lstrip('0') or '0'; rest = toks(m.group(3))
    if not rest: return None
    # street = up to the last suffix token (if any, not the first token); the rest is a unit as written
    idx = None
    for i, t in enumerate(rest):
        if i > 0 and t in SUFSET: idx = i
    if idx is None:
        # no suffix: unit only if an explicit unit keyword
        for i, t in enumerate(rest):
            if i > 0 and t in UNITKW: idx = i - 1; break
    if idx is None: street, unit = rest, ''
    else:
        street, tail = rest[:idx + 1], rest[idx + 1:]
        if tail and tail[0] in DIRSET: street, tail = street + tail[:1], tail[1:]
        unit = ' '.join(t for t in tail if t not in UNITKW)
    return num, street, unit, (zip_ or '')[:5]
class Index:
    def __init__(self, roll_tsv):
        self.k0 = collections.defaultdict(set); self.k1 = collections.defaultdict(set); self.k2 = collections.defaultdict(set)
        self.k1n = collections.defaultdict(set)
        self.info = {}
        with open(roll_tsv, encoding='utf-8') as f:
            next(f)
            for l in f:
                a = l.rstrip('\n').split('\t')
                acct, have, city, z, num, pfx, st, sfx, dr, unit = a[:10]
                self.info[acct] = (int(have), city, a[11], a[12])
                num = num.lstrip('0') or '0'
                if num == '0' or not st: continue
                street = toks(' '.join(x for x in (pfx, st, sfx, dr) if x)); z = z[:5]
                k1 = (num, ' '.join(street), z); self.k1[k1].add(acct)
                self.k2[(num, core(toks(st)) if st else '', z)].add(acct)
                u = ' '.join(t for t in toks(unit) if t not in UNITKW)
                if u: self.k0[(num, ' '.join(street), u, z)].add(acct)
    def join(self, line, zip_=None):
        p = parse_addr(line, zip_)
        if not p: return None, 'unparsed'
        num, street, unit, z = p
        if not z: return None, 'no_zip'
        s = ' '.join(street)
        if unit:
            h = self.k0.get((num, s, unit, z))
            if h and len(h) == 1: return next(iter(h)), 'addr_unit'
        h = self.k1.get((num, s, z))
        if h:
            if len(h) == 1: return next(iter(h)), 'addr'
            return None, 'addr_ambiguous'
        h = self.k2.get((num, core(street), z))
        if h:
            if len(h) == 1: return next(iter(h)), 'addr_core'
            return None, 'addr_ambiguous'
        return None, 'addr_no_match'
