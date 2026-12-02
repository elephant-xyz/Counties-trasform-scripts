"""SA legacy permit portal legal-description pull, and the address and legal-description keys the relink uses
(imported by transform/permits/sa-legal-relink/sa_legal_relink.py).
usage: legal_pull.py <subcommand> <args>"""
import sys
import types


def _ns(d):
    """A library section's names as attributes (what `import <section>` gave before)."""
    return types.SimpleNamespace(**{k: v for k, v in d.items() if not k.startswith('__')})


# ---- addr (library): was addr.py
def _lib_addr():
    """Address keys for SA legacy permits vs BCAD situs: the #188 rules (raw, USPS Pub 28 C1/C2
normalized, suffix-less 'bare') plus helpers for the candidate rules."""
    import collections

    # USPS Publication 28, Appendix C1 (street suffixes): every listed spelling -> standard abbreviation.
    C1_RAW = """
ALLEY ALY ALLEE ALLY|ANNEX ANX ANEX ANNX|ARCADE ARC|AVENUE AVE AV AVEN AVENU AVN AVNUE|BAYOU BYU BAYOO|
BEACH BCH|BEND BND|BLUFF BLF BLUF|BLUFFS BLFS|BOTTOM BTM BOT BOTTM|BOULEVARD BLVD BOUL BOULV|BRANCH BR BRNCH|
BRIDGE BRG BRDGE|BROOK BRK|BROOKS BRKS|BURG BG|BURGS BGS|BYPASS BYP BYPA BYPAS BYPS|CAMP CP CMP|CANYON CYN CANYN CNYN|
CAPE CPE|CAUSEWAY CSWY CAUSWA|CENTER CTR CEN CENT CENTR CENTRE CNTER CNTR|CENTERS CTRS|CIRCLE CIR CIRC CIRCL CRCL CRCLE|
CIRCLES CIRS|CLIFF CLF|CLIFFS CLFS|CLUB CLB|COMMON CMN|COMMONS CMNS|CORNER COR|CORNERS CORS|COURSE CRSE|COURT CT|
COURTS CTS|COVE CV|COVES CVS|CREEK CRK|CRESCENT CRES CRSENT CRSNT|CREST CRST|CROSSING XING CRSSNG|CROSSROAD XRD|
CROSSROADS XRDS|CURVE CURV|DALE DL|DAM DM|DIVIDE DV DIV DVD|DRIVE DR DRIV DRV|DRIVES DRS|ESTATE EST|ESTATES ESTS|
EXPRESSWAY EXPY EXP EXPR EXPRESS EXPW|EXTENSION EXT EXTN EXTNSN|EXTENSIONS EXTS|FALL FALL|FALLS FLS|FERRY FRY FRRY|
FIELD FLD|FIELDS FLDS|FLAT FLT|FLATS FLTS|FORD FRD|FORDS FRDS|FOREST FRST FORESTS|FORGE FRG FORG|FORGES FRGS|FORK FRK|
FORKS FRKS|FORT FT FRT|FREEWAY FWY FREEWY FRWAY FRWY|GARDEN GDN GARDN GRDEN GRDN|GARDENS GDNS GRDNS|GATEWAY GTWY GATEWY GATWAY GTWAY|
GLEN GLN|GLENS GLNS|GREEN GRN|GREENS GRNS|GROVE GRV GROV|GROVES GRVS|HARBOR HBR HARB HARBR HRBOR|HARBORS HBRS|HAVEN HVN|
HEIGHTS HTS HT|HIGHWAY HWY HIGHWY HIWAY HIWY HWAY|HILL HL|HILLS HLS|HOLLOW HOLW HLLW HOLLOWS HOLWS|INLET INLT|ISLAND IS ISLND|
ISLANDS ISS ISLNDS|ISLE ISLE ISLES|JUNCTION JCT JCTION JCTN JUNCTN JUNCTON|JUNCTIONS JCTS JCTNS|KEY KY|KEYS KYS|KNOLL KNL KNOL|
KNOLLS KNLS|LAKE LK|LAKES LKS|LAND LAND|LANDING LNDG LNDNG|LANE LN|LIGHT LGT|LIGHTS LGTS|LOAF LF|LOCK LCK|LOCKS LCKS|
LODGE LDG LDGE LODG|LOOP LOOP LOOPS|MALL MALL|MANOR MNR|MANORS MNRS|MEADOW MDW|MEADOWS MDWS MDW MEDOWS|MEWS MEWS|MILL ML|
MILLS MLS|MISSION MSN MISSN MSSN|MOTORWAY MTWY|MOUNT MT MNT|MOUNTAIN MTN MNTAIN MNTN MOUNTIN MTIN|MOUNTAINS MTNS MNTNS|NECK NCK|
ORCHARD ORCH ORCHRD|OVAL OVAL OVL|OVERPASS OPAS|PARK PARK PRK|PARKS PARK|PARKWAY PKWY PARKWY PKWAY PKY|PARKWAYS PKWY PKWYS|PASS PASS|
PASSAGE PSGE|PATH PATH PATHS|PIKE PIKE PIKES|PINE PNE|PINES PNES|PLACE PL|PLAIN PLN|PLAINS PLNS|PLAZA PLZ PLZA|POINT PT|
POINTS PTS|PORT PRT|PORTS PRTS|PRAIRIE PR PRR|RADIAL RADL RAD RADIEL|RAMP RAMP|RANCH RNCH RANCHES RNCHS|RAPID RPD|RAPIDS RPDS|
REST RST|RIDGE RDG RDGE|RIDGES RDGS|RIVER RIV RVR RIVR|ROAD RD|ROADS RDS|ROUTE RTE|ROW ROW|RUE RUE|RUN RUN|SHOAL SHL|SHOALS SHLS|
SHORE SHR SHOAR|SHORES SHRS SHOARS|SKYWAY SKWY|SPRING SPG SPNG SPRNG|SPRINGS SPGS SPNGS SPRNGS|SPUR SPUR|SPURS SPUR|SQUARE SQ SQR SQRE SQU|
SQUARES SQS SQRS|STATION STA STATN STN|STRAVENUE STRA STRAV STRAVEN STRAVN STRVN STRVNUE|STREAM STRM STREME|STREET ST STRT STR|
STREETS STS|SUMMIT SMT SUMIT SUMITT|TERRACE TER TERR|THROUGHWAY TRWY|TRACE TRCE TRACES|TRACK TRAK TRACKS TRK TRKS|TRAFFICWAY TRFY|
TRAIL TRL TRAILS TRLS|TRAILER TRLR TRLRS|TUNNEL TUNL TUNEL TUNLS TUNNELS TUNNL|TURNPIKE TPKE TRNPK TURNPK|UNDERPASS UPAS|UNION UN|
UNIONS UNS|VALLEY VLY VALLY VLLY|VALLEYS VLYS|VIADUCT VIA VDCT VIADCT|VIEW VW|VIEWS VWS|VILLAGE VLG VILL VILLAG VILLG VILLIAGE|
VILLAGES VLGS|VILLE VL|VISTA VIS VIST VST VSTA|WALK WALK WALKS|WALL WALL|WAY WAY WY|WAYS WAYS|WELL WL|WELLS WLS
"""
    C1 = {}
    for grp in C1_RAW.replace("\n", "").split("|"):
        t = grp.split()
        if not t:
            continue
        std = t[1]
        for v in t:
            C1.setdefault(v, std)
    SUFFIXES = set(C1.values())
    # USPS Publication 28, Appendix C2 (directionals)
    C2 = {"NORTH": "N", "SOUTH": "S", "EAST": "E", "WEST": "W", "NORTHEAST": "NE", "NORTHWEST": "NW",
          "SOUTHEAST": "SE", "SOUTHWEST": "SW", "N": "N", "S": "S", "E": "E", "W": "W", "NE": "NE", "NW": "NW",
          "SE": "SE", "SW": "SW"}
    DIRS = set(C2.values())


    def raw_key(r):  # build-prepared.py street_key
        return ' '.join(r.get(k, '').strip() for k in ('Str#', 'PreDir', 'Str Name', 'Suffix', 'PostDir') if r.get(k, '').strip())


    def norm_tokens(key):
        """Calibrated to #188 (within 57 of 1.88M rows): dots dropped, C2 on the token after the number
    and on the last token, C1 on the last token or on the one before a trailing directional."""
        t = [x.replace('.', '') for x in key.upper().replace(',', ' ').split()]
        t = [x for x in t if x]
        i = 1 if t and t[0][:1].isdigit() else 0
        t = t[:i] + [C2.get(x, x) if (k == i or k == len(t) - 1) else x for k, x in enumerate(t[i:], start=i)]
        if len(t) > i + 1 and t[-1] in C1:
            t[-1] = C1[t[-1]]
        elif len(t) > i + 2 and t[-1] in DIRS and t[-2] in C1:
            t[-2] = C1[t[-2]]
        return t


    def norm_key(key):
        return ' '.join(norm_tokens(key))


    def bare_key(key):
        """normalized key without its suffix (suffix = last token, or the one before a post-directional)"""
        t = norm_tokens(key)
        if not t:
            return ''
        i = 1 if t[0][:1].isdigit() else 0
        j = len(t) - 1
        if t[j] in DIRS and j - 1 > i:
            j -= 1
        if j > i + (1 if len(t) > i and t[i] in DIRS else 0) and t[j] in SUFFIXES:
            t = t[:j] + t[j + 1:]
        return ' '.join(t)


    def edit1(a, b):
        """True when a and b differ by exactly one insert, delete, substitution or adjacent swap."""
        if a == b:
            return False
        la, lb = len(a), len(b)
        if abs(la - lb) > 1:
            return False
        if la == lb:
            d = [k for k in range(la) if a[k] != b[k]]
            return len(d) == 1 or (len(d) == 2 and d[1] == d[0] + 1 and a[d[0]] == b[d[1]] and a[d[1]] == b[d[0]])
        if la > lb:
            a, b = b, a
        for k in range(len(b)):
            if b[:k] + b[k + 1:] == a:
                return True
        return False


    class Situs:
        def __init__(self, path):
            self.raw = collections.defaultdict(list)      # (raw key, zip) -> [pid] (list, as the build)
            self.raw_nozip = collections.defaultdict(set)
            self.norm = collections.defaultdict(set)
            self.norm_nozip = collections.defaultdict(set)
            self.bare = collections.defaultdict(set)
            self.pid_zip = {}
            for line in open(path):
                k, z, pid, _ = line.rstrip('\n').split('\t')
                self.raw[(k, z)].append(pid)
                self.raw_nozip[k].add(pid)
                n = norm_key(k)
                self.norm[(n, z)].add(pid)
                self.norm_nozip[n].add(pid)
                self.bare[(bare_key(k), z)].add(pid)
                self.pid_zip[pid] = z


    def link188(r, S):
        """#188 rules in order -> (basis or None, reason, candidates)."""
        k, z = raw_key(r), r['Zip'].strip()
        c = S.raw.get((k, z), []) if z else sorted(S.raw_nozip.get(k, []))
        if len(c) == 1:
            return ('street+zip' if z else 'street-unique-no-zip'), None, c
        if c:
            return None, 'ambiguous:raw', c
        if not r['Str#'].strip():
            return None, 'no-street-number', []
        n = norm_key(k)
        c = sorted(S.norm.get((n, z), ())) if z else sorted(S.norm_nozip.get(n, ()))
        if len(c) == 1:
            return ('normalized:street+zip' if z else 'normalized:street-unique-no-zip'), None, c
        if c:
            return None, 'ambiguous:normalized', c
        if z:
            c = sorted(S.bare.get((bare_key(k), z), ()))
            if len(c) == 1:
                return 'bare-street+zip', None, c
            if c:
                return None, 'ambiguous:bare', c
        return None, 'unmatched', []


    # Applicant surname, shared by precision.py and rules_d.py
    import re as _re
    CONTR = _re.compile(r"\b(INC|LLC|L L C|CO|CORP|CORPORATION|COMPANY|LTD|LP|CONST|CONSTR|CONSTRUCTION|CONTRACTOR|CONTRACTORS|"
                       r"CONTRACTING|ROOF|ROOFING|ROOFERS|PLUMB|PLUMBING|ELEC|ELECTRIC|ELECTRICAL|HOMES|HOME|BUILD|BUILDER|"
                       r"BUILDERS|BUILDING|SERVICE|SERVICES|SVC|SVCS|ENTERPRISE|ENTERPRISES|AIR|HEATING|COOLING|AC|A/C|HVAC|"
                       r"MECHANICAL|POOL|POOLS|FENCE|FENCING|SOLAR|SIGN|SIGNS|REMODEL|REMODELING|RENOVATION|RENOVATIONS|"
                       r"DEVELOPMENT|DEVELOPERS|GROUP|PARTNERS|DBA|DESIGN|DESIGNS|SYSTEMS|INDUSTRIES|PROPERTIES|MANAGEMENT|"
                       r"CITY|ISD|CHURCH|SCHOOL|COUNTY|TEXAS|SA|SAN ANTONIO|SAWS|CPS|ENERGY|ASSOC|ASSOCIATES|DISTRICT|"
                       r"TRUST|BANK|USA|AMERICA|AMERICAN|NATIONAL|INTERNATIONAL|GENERAL|COMMERCIAL|RESIDENTIAL|REPAIR|"
                       r"INSTALL|INSTALLATION|CONCRETE|FOUNDATION|PAINTING|WATER|IRRIGATION|LANDSCAPE|LANDSCAPING|"
                       r"SPRINKLER|SECURITY|ALARM|GLASS|WINDOW|WINDOWS|DOOR|DOORS|STEEL|IRON|METAL|DEMOLITION|MOVERS|"
                       r"TECH|TECHNOLOGIES|SOLUTIONS|SUPPLY|OWNER|OWNERS|SELF|HOMEOWNER|N/A|NA|NONE|UNKNOWN|AND|&)\b")
    SUFX = {"JR", "SR", "II", "III", "IV", "MR", "MRS", "MS", "DR"}


    def surname(a):
        if not a or any(ch.isdigit() for ch in a) or CONTR.search(a):
            return None
        if ',' in a:
            t = a.split(',')[0].split()
        else:
            t = [x for x in a.replace('.', ' ').split() if x not in SUFX]
        if len(t) < (1 if ',' in a else 2):
            return None
        s = t[-1] if ',' not in a else t[-1]
        return s if len(s) >= 2 and s.isalpha() else None


    # Highway road ids (rule e)
    DROP = {"N", "S", "E", "W", "NE", "NW", "SE", "SW", "NORTH", "SOUTH", "EAST", "WEST", "ACCESS", "ACC", "RD", "ROAD",
            "FRONTAGE", "FRTG", "EXPWY", "EXPY", "EXPRESSWAY", "FWY", "FREEWAY", "FRWY", "SVC", "SERVICE", "THE"}
    USN = {"281", "87", "181", "90"}
    BARE = {"410": "LP", "1604": "LP", "10": "IH", "35": "IH", "37": "IH", "281": "US"}


    def road(name):
        s = _re.sub(r"\b(I|IH|US|LP|SH|FM)-?(\d+)\b", r"\1 \2", name.upper().replace('.', ' ').replace('-', ' '))
        t = [x for x in s.split() if x not in DROP]
        j = ' '.join(t)
        m = _re.fullmatch(r"(?:IH|I H|I|INTERSTATE(?: HWY| HIGHWAY)?) (\d+)", j)
        if m: return f"IH {m[1]}"
        m = _re.fullmatch(r"(?:LOOP|LP) (\d+)", j)
        if m: return f"LP {m[1]}"
        m = _re.fullmatch(r"FM (\d+)", j)
        if m: return f"FM {m[1]}"
        m = _re.fullmatch(r"(?:US|U S)(?: HWY| HIGHWAY)? (\d+)", j)
        if m: return f"US {m[1]}"
        m = _re.fullmatch(r"(?:SH|STATE HWY|STATE HIGHWAY|ST HWY) (\d+)", j)
        if m: return f"SH {m[1]}"
        m = _re.fullmatch(r"(?:HWY|HIGHWAY) (\d+)", j)
        if m: return f"{'US' if m[1] in USN else 'SH'} {m[1]}"
        if j in BARE: return f"{BARE[j]} {j}"
        if j in ("MILITARY DR", "MILITARY HWY", "MILITARY HIGHWAY", "MILITARY"): return "MILITARY"
        return None


    def split(key):
        t = key.split(' ', 1)
        return (t[0], t[1]) if len(t) == 2 and t[0].isdigit() else (None, None)


    # Even-odd point-in-polygon over all rings (rule a)
    def inside(x, y, rings):
        c = False
        for ring in rings:
            j = len(ring) - 1
            for i in range(len(ring)):
                xi, yi = ring[i]; xj, yj = ring[j]
                if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
                    c = not c
                j = i
        return c
    return _ns(locals())


addr = _lib_addr()


# ---- legal_norm (library): was legal_norm.py
def _lib_legal_norm():
    import re
    BAD = re.compile(r'\b(IRR|FT|PT|PART|REM|REMAINDER|THRU|ARB|TR|TRACT|RESUB|REPLAT|UNDIV|INT|AC|ACRES|SQ|E|W|N|S|NE|NW|SE|SW|OF|AND)\b|[&,;/]')
    RX = re.compile(r'^(N?CB)\s*0*([0-9]+[A-Z]?)\s+(?:BLK|BLOCK)(?:\s+0*([0-9A-Z]+))?\s+LOT\s+0*([0-9]+[A-Z]?)(?:\s+(.*))?$')
    QUAL = re.compile(r"[&,;']|\b(THRU|TO|AND|EXC|EXCEPT|OF|FT|IRR|PT|PTS|ARB|REM|LOT|LOTS|BLK|NCB|CB|P|N|S|E|W|NE|NW|SE|SW|ANNXATN|CLOSED|ALLEY)\b|^[0-9]")
    def norm(s):
        """Return canonical 'NCB n BLK b LOT l' (or CB ...) or None for anything not a single whole lot."""
        if not s: return None
        s = s.upper().replace('\\"', '"')
        s = re.sub(r'\([^)]*\)', ' ', s)      # parenthesized subdivision names
        s = re.sub(r'"[^"]*"', ' ', s)        # quoted subdivision names
        s = s.replace('"', ' ')
        s = re.sub(r'\s+', ' ', s).strip()
        s = re.sub(r'^NBC\b', 'NCB', s)
        s = re.sub(r'\bBLOCK\b', 'BLK', s)
        s = re.sub(r'\s*,\s*(?=BLK\b)', ' ', s)  # 'NCB 17224 , BLK 2'
        s = re.sub(r'\s+(UT|UNIT|PH|PHASE)\b.*$', '', s) if False else s
        m = RX.match(s)
        if not m: return None
        if m.group(5) and QUAL.search(m.group(5)): return None   # trailing text must be a plain subdivision name
        return f'{m.group(1)} {m.group(2)} BLK {m.group(3) or "-"} LOT {m.group(4)}'
    def _main():
        for t in ['NCB 19128 BLK 130 LOT 11 (NORTHWEST CROSSING UT-40)', 'NCB 17224 (BABCOCK TERRACE SUBD), BLOCK 2 LOT 5',
                  'NCB 11769  BLK    3 LOT 15  ', 'NCB 17293  BLK  25  LOT 37  "CARRIAGE HILLS PHASE 1A"',
                  'CB 4451B (KALLISON RANCH PH1 UT-11B), BLOCK 47 LOT 17', 'NCB 16093 BLK 1 LOT 2, 3 & NW IRR 429.31 FT OF 1',
                  'NCB 17302 BLK 37 LOT N IRR 54.5 FT OF 6 ARB 6D', 'NCB 12516 BLK 6 LOT 7', 'NCB 8205 BLK LOT 7', 'NCB  8406  BLK      LOT   35  ', 'NCB 17601 BLK 2 LOT 1 STONE OAK FIRESTATION SUBD', 'NCB 9674 BLK 5 LOT 11 THRU 24', 'NCB 16435 BLK 1 LOT 6 S A INTERNAT\'L AIRPORT UT-12', 'NCB 15419 BLK 10 LOT E 30 FT OF 32', 'NCB 8501 BLK H LOT 111E EXC NW TR 5 FT', 'NCB 8514 BLK 20 LOT 1&2', 'NCB 1234 BLK 5 LOT W 35 FT OF 7']:
            print(repr(norm(t)), '<-', t)
    return _ns(locals())


legal_norm = _lib_legal_norm()


# ---- pull: was pull.py
def cmd_pull():
    """Resumable SA Legacy Permit Data Portal legal-description pull (Playwright, headless Chromium).

Usage: python legal_pull.py pull --base-dir <dir> [--workers 2]
Reads <dir>/data/jobs.jsonl (frozen job list) and appends to <dir>/data/raw_full.jsonl and
receipts_full.jsonl. Jobs already in raw.jsonl / raw_full.jsonl are skipped, so rerunning resumes.
Rules: 1.5 s pause per worker; drop to 1 worker on any error or slowdown (rolling p50 of the last 20
records > 17 s); stop on block/challenge text, or after 3 consecutive failures at 1 worker.
Failed jobs are not written, so a resume retries them.
"""
    import argparse, asyncio, collections, hashlib, json, os, statistics, sys, time
    from playwright.async_api import async_playwright

    URL = 'https://legacypermitdataportal.sanantonio.gov/'
    BLOCK_WORDS = ['access denied', 'captcha', 'too many requests', 'an error has occurred', 'unhandled error',
                   'forbidden', 'service unavailable', 'request rejected']
    SLOW_P50 = 17.0  # 2x the sample p50 (8.6 s)
    PAUSE = 1.5


    def now():
        return time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())


    class Run:
        def __init__(self, base, workers):
            self.d = os.path.join(base, 'data')
            self.js = open(os.path.join(base, 'scripts', 'rec_js.txt')).read()
            self.workers = workers
            self.stop = None
            self.backoff_at = None
            self.errors = collections.Counter()
            self.recent = collections.deque(maxlen=20)
            self.done = 0
            jobs = [json.loads(l) for l in open(os.path.join(self.d, 'jobs.jsonl'))]
            seen = set()
            for fn in ('raw.jsonl', 'raw_full.jsonl'):
                p = os.path.join(self.d, fn)
                if os.path.exists(p):
                    for l in open(p):
                        if l.strip(): seen.add(json.loads(l)['ap'])
            self.total = len(jobs)
            self.queue = collections.deque((j['set'], j['ap']) for j in jobs if j['ap'] not in seen)
            self.out = open(os.path.join(self.d, 'raw_full.jsonl'), 'a')
            self.rc = open(os.path.join(self.d, 'receipts_full.jsonl'), 'a')
            print(now(), 'jobs', self.total, 'remaining', len(self.queue), flush=True)

        def save_state(self):
            s = {'workers': self.workers, 'stop': self.stop, 'done_this_run': self.done, 'errors': dict(self.errors),
                 'backoff_at': self.backoff_at, 'total': self.total, 'remaining': len(self.queue), 't': now(),
                 'recent_p50': statistics.median(self.recent) if self.recent else None}
            json.dump(s, open(os.path.join(self.d, 'state_full.json'), 'w'), indent=1)

        def backoff(self, reason):
            if self.workers > 1:
                self.workers = 1; self.backoff_at = reason
                print(now(), 'BACKOFF to 1 worker:', reason, flush=True)

        async def fetch(self, page, ap):
            await page.goto(URL, wait_until='domcontentloaded', timeout=60000)
            await page.wait_for_timeout(2500)
            await page.get_by_label('A/P #', exact=True).fill(ap, timeout=30000)
            await page.get_by_role('button', name='Search', exact=True).click(timeout=30000)
            s = await asyncio.wait_for(page.evaluate(self.js.replace('__AP__', ap)), 120)
            return json.loads(s)

        async def worker(self, idx, browser):
            ctx = await browser.new_context(viewport={'width': 1280, 'height': 720})
            page = await ctx.new_page()
            consec = 0
            try:
                while not self.stop and self.queue:
                    if idx >= self.workers: return
                    name, ap = self.queue.popleft()
                    t0 = time.time()
                    try:
                        rec = await self.fetch(page, ap)
                    except Exception as e:
                        rec = {'ap': ap, 'err': 'exc:' + str(e)[:200]}
                    rec['set'] = name; rec['w'] = idx; rec['t'] = now(); rec['secs'] = round(time.time() - t0, 1)
                    txt = (rec.get('site', '') + rec.get('text', '')).lower()
                    blocked = any(w in txt for w in BLOCK_WORDS)
                    err = rec.get('err')
                    hard = blocked or err in ('noopen', 'nodialog') or str(err or '').startswith('exc')
                    if hard:
                        self.queue.appendleft((name, ap)); self.errors[str(err or 'block')[:20]] += 1
                    else:
                        line = json.dumps(rec); self.out.write(line + '\n'); self.out.flush()
                        self.rc.write(json.dumps({'t': rec['t'], 'ap': ap, 'set': name, 'w': idx, 'secs': rec['secs'],
                                                  'err': err, 'sha256': hashlib.sha256(line.encode()).hexdigest()}) + '\n')
                        self.rc.flush()
                        self.done += 1; self.recent.append(rec['secs'])
                        if err: self.errors[err] += 1
                    if blocked:
                        self.stop = f'block/challenge text at {ap}'; print(now(), 'STOP', self.stop, flush=True)
                    elif hard:
                        consec += 1
                        self.backoff(f'{err} at {ap}')
                        if self.workers == 1 and consec >= 3:
                            self.stop = f'3 consecutive failures at 1 worker (last {ap}: {err})'
                            print(now(), 'STOP', self.stop, flush=True)
                    else:
                        consec = 0
                        if len(self.recent) == self.recent.maxlen and statistics.median(self.recent) > SLOW_P50:
                            self.backoff(f'slowdown p50 {statistics.median(self.recent):.1f}s')
                        print(now(), name, ap, rec['secs'], err or '', rec.get('nparcels'), flush=True)
                    if self.done and self.done % 25 == 0: self.save_state()
                    if hard: await asyncio.sleep(30)
                    await asyncio.sleep(PAUSE)
            finally:
                await ctx.close()

        async def main(self):
            async with async_playwright() as p:
                browser = await p.chromium.launch(headless=True)
                tasks = []
                for i in range(self.workers):
                    tasks.append(asyncio.create_task(self.worker(i, browser)))
                    await asyncio.sleep(4)
                await asyncio.gather(*tasks)
                await browser.close()
            finished = not self.queue and not self.stop
            self.save_state()
            print(now(), 'DONE' if finished else f'STOPPED {self.stop or "(interrupted)"}', flush=True)
            return 0 if finished else 2


    if __name__ == '__main__':
        a = argparse.ArgumentParser()
        a.add_argument('--base-dir', required=True)
        a.add_argument('--workers', type=int, default=2, choices=[1, 2])
        args = a.parse_args()
        sys.exit(asyncio.run(Run(os.path.abspath(args.base_dir), args.workers).main()))


COMMANDS = {
    'legal-norm-examples': legal_norm._main,
    'pull': cmd_pull,
}
HELP = {
    'legal-norm-examples': 'legal-norm-examples: print the normalized key of sample legal descriptions',
}


def _call(name, *args):
    """Run subcommand <name> in this process with <args> as its command line."""
    saved = sys.argv
    sys.argv = [f"{saved[0]} {name}", *map(str, args)]
    try:
        COMMANDS[name]()
    finally:
        sys.argv = saved


def main():
    """Run one subcommand with the arguments the separate script took: <this file> <subcommand> <args...>."""
    if len(sys.argv) < 2 or sys.argv[1] not in COMMANDS:
        print(__doc__.strip() + "\n\nsubcommands:", file=sys.stderr if len(sys.argv) < 2 else sys.stdout)
        for n, f in COMMANDS.items():
            d = (HELP.get(n) or f.__doc__ or "").strip().splitlines()
            print(f"  {n:22s} {d[0] if d else ''}", file=sys.stderr if len(sys.argv) < 2 else sys.stdout)
        sys.exit(0 if len(sys.argv) > 1 and sys.argv[1] in ("-h", "--help") else 2)
    name = sys.argv.pop(1)
    sys.argv[0] = f"{sys.argv[0]} {name}"
    COMMANDS[name]()


if __name__ == "__main__":
    main()
