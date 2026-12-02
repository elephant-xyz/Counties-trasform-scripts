# Canonical address keys over the county master address table (used by webpermit_join.py with JOIN_V2=1).
# Street types, directionals and spelled-out words map to one form on both sides; apostrophes and punctuation drop;
# unit designators and leading zeros drop. A lookup returns a parcel only when the key is on exactly one parcel.
import json, gzip, glob, os, re, collections
W = os.environ['MECKLENBURG_WORK_DIR']
CANON = {'PKY': 'PKWY', 'PARKWAY': 'PKWY', 'PY': 'PKWY', 'AV': 'AVE', 'AVENUE': 'AVE', 'TRACE': 'TRCE', 'CROSSING': 'XING', 'BV': 'BLVD', 'BOULEVARD': 'BLVD',
         'CR': 'CIR', 'CIRCLE': 'CIR', 'WY': 'WAY', 'TL': 'TRL', 'TRAIL': 'TRL', 'TR': 'TER', 'TERRACE': 'TER', 'LP': 'LOOP', 'AL': 'ALY', 'HY': 'HWY', 'RW': 'ROW', 'RN': 'RUN',
         'TC': 'TRCE', 'CS': 'CRES', 'XG': 'XING', 'DRIVE': 'DR', 'ROAD': 'RD', 'LANE': 'LN', 'STREET': 'ST', 'COURT': 'CT', 'PLACE': 'PL',
         'NORTH': 'N', 'SOUTH': 'S', 'EAST': 'E', 'WEST': 'W', 'SAINT': 'ST', 'MT': 'MOUNT', 'CENTER': 'CTR', 'CENTRE': 'CTR'}
CITIES = ['MINT HILL', 'CHARLOTTE', 'HUNTERSVILLE', 'MECKLENBURG', 'CORNELIUS', 'MATTHEWS', 'DAVIDSON', 'PINEVILLE', 'STALLINGS', 'OTHER']
def s(v):
    if isinstance(v, float) and v == int(v): v = int(v)
    return re.sub(r'\s+', ' ', str(v)).strip() if v not in (None, '') else ''
def toks(t): return [CANON.get(w, w) for w in re.sub(r"[^A-Z0-9 ]", ' ', re.sub(r"['`]", '', t.upper())).split()]
def unorm(u): u = re.sub(r'[^A-Z0-9]', '', (u or '').upper()); u = re.sub(r'^(UNIT|APT|STE|SUITE|BLDG)', '', u); return u.lstrip('0') or ('0' if u else '')
idx = {t: collections.defaultdict(set) for t in ('full', 'nocity', 'base', 'basenocity')}
def build():
    for f in sorted(glob.glob(os.path.join(W, 'capture', 'MasterAddressPoints', 'pages', '*.json.gz'))):
        for x in json.load(gzip.open(f))['features']:
            a = x['attributes']; p = s(a.get('num_parent_parcel'))
            if not p: continue
            st = ' '.join(toks(' '.join(s(a.get(k)) for k in ('txt_street_number', 'cde_street_dir_prfx', 'nme_street', 'repl_txt_roadway_abbrev', 'cde_street_dir_suff'))))
            u = unorm(s(a.get('txt_addr_unit'))); c = s(a.get('nme_city')).upper()
            idx['full'][(st, u, c)].add(p); idx['nocity'][(st, u)].add(p); idx['base'][(st, c)].add(p); idx['basenocity'][st].add(p)
def parse(addr):
    a = s(addr).upper(); c = next((x for x in CITIES if a.endswith(' ' + x)), None)
    if not c: return None
    a = a[:-len(c) - 1]; m = re.match(r'^(.*?) UNIT: (.*)$', a); u = ''
    if m: a, u = m.group(1), m.group(2)
    return ' '.join(toks(a)), unorm(u), c
def lookup(st, u, c):
    for tier, ix, key in (('T1_canonical', 'full', (st, u, c)), ('T2_any_town', 'nocity', (st, u)), ('T3_building_no_unit', 'base', (st, c)), ('T4_building_any_town', 'basenocity', st)):
        if ix in ('base', 'basenocity') and not u: continue
        ps = idx[ix].get(key)
        if ps: return (tier, next(iter(ps))) if len(ps) == 1 else ('ambiguous_' + tier, None)
    return ('no_match', None)
