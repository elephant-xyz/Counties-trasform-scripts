"""Re-link permits that v4 left unjoined (work/stats/unjoined.ndjson.gz from the v4 transform --stats-only run).
Rules, tried in this order; each must give exactly one HCAD account (roll = v4 work-houston/roll.tsv):
  unit        permit names a unit and (house number, street core, unit, ZIP) is one roll account (condo / townhouse / lot)
  juris       address not unique in the county, but unique among roll accounts inside the issuing city (jurs code)
  one_improved  no unit on the permit; several roll accounts share the situs and exactly one has a building value (lower confidence)
  edit1       same house number + ZIP, exactly one roll street name at edit distance 1 (name >= 5 letters), one account
  road        street turned into a road id (IH n, US n, SH n, FM n, BW 8 ...) on both sides; number + road id + ZIP one account
  point_zip   every COH / H-GAC address point with the permit's house number + street core + ZIP lies in one account's parcel
  point_nozip the same without the ZIP (all such points county-wide in one account)
  point_city  of the points with that number + street core, those lying in parcels inside the issuing city are in one account
Pass 1 (no --points): roll-only rules, and writes work/relink-wanted-keys.txt for the address-point filter.
Pass 2 (--points work/addr-points-in-parcels.tsv.gz): adds the point rules.  Output work/relink-links.tsv.gz + counts."""
import sys, os, gzip, json, re, collections
sys.path.insert(0, os.path.dirname(__file__)); import v5lib
from v5lib import parse_addr, toks, core
UNITKW = {'APT', 'UNIT', 'STE', 'SUITE', 'BLDG', 'BLD', '#', 'SPC', 'LOT', 'FL', 'FLR', 'RM', 'TRLR', 'NO'}
JUR = {'City of Pasadena': '074', 'City of Baytown': '051', 'City of Katy': '063', 'City of Deer Park': '054', 'City of La Porte': '071', 'City of Houston': '061', 'v4: City of Houston': '061'}
def jur_of(j):
    for k, v in JUR.items():
        if j.startswith(k): return v
    return None
ROADS = [(r'^(?:IH|I|INTERSTATE)\s*-?\s*(\d+)\b', 'IH'), (r'^(?:US|US HWY|US HIGHWAY)\s*-?\s*(\d+)\b', 'US'), (r'^(?:SH|STATE HWY|STATE HIGHWAY|HWY|HIGHWAY|TX)\s*-?\s*(\d+)\b', 'SH'), (r'^(?:FM|FM RD|FARM TO MARKET|F M)\s*-?\s*(\d+)\b', 'FM'), (r'^(?:BW|BELTWAY)\s*-?\s*(\d+)\b', 'BW')]
NAMED = {'KATY': 'IH 10', 'EAST': 'IH 10', 'BAYTOWN EAST': 'IH 10', 'GULF': 'IH 45', 'NORTH': 'IH 45', 'SOUTHWEST': 'US 59', 'EASTEX': 'US 59', 'NORTHWEST': 'US 290', 'SOUTH': 'SH 288', 'TOMBALL': 'SH 249', 'SAM HOUSTON': 'BW 8', 'LA PORTE': 'SH 225', 'PASADENA': 'SH 225', 'NORTH LOOP': 'IH 610', 'SOUTH LOOP': 'IH 610', 'EAST LOOP': 'IH 610', 'WEST LOOP': 'IH 610', 'LOOP': 'IH 610', 'HARDY': 'HARDY TOLL'}
def road_id(street_toks):
    s = ' '.join(t for t in street_toks if t not in ('N', 'S', 'E', 'W', 'FRONTAGE', 'FEEDER', 'SERVICE', 'SVC', 'ACCESS'))
    for rx, pre in ROADS:
        m = re.match(rx, s)
        if m: return f'{pre} {m.group(1)}'
    m = re.match(r'^(.*?)\s+(?:FWY|FREEWAY|PKWY|TOLLWAY|TOLL RD|EXPY)\b', s)
    if m and m.group(1) in NAMED: return NAMED[m.group(1)]
    return None
def ed1(a, b):
    if a == b or abs(len(a) - len(b)) > 1: return False
    if len(a) == len(b):
        d = [i for i in range(len(a)) if a[i] != b[i]]
        return len(d) == 1 or (len(d) == 2 and d[1] == d[0] + 1 and a[d[0]] == b[d[1]] and a[d[1]] == b[d[0]])
    if len(a) > len(b): a, b = b, a
    i = 0
    while i < len(a) and a[i] == b[i]: i += 1
    return a[i:] == b[i + 1:]
# roll
K_unit = collections.defaultdict(set); K_core = collections.defaultdict(set); K_core_nz = collections.defaultdict(set); by_nz = collections.defaultdict(set); K_road = collections.defaultdict(set); jurs = {}; improved = set()
with open(v5lib.ROLL, encoding='utf8') as f:
    next(f)
    for l in f:
        a = l.rstrip('\n').split('\t'); acct, z, num, pfx, st, sfx, dr, unit = a[0], a[3][:5], a[4].lstrip('0'), a[5], a[6], a[7], a[8], a[9]
        jurs[acct] = set(a[12].split())
        if not num or not st: continue
        full = toks(' '.join(x for x in (pfx, st, sfx, dr) if x)); c = core(full)
        K_core[(num, c, z)].add(acct); K_core_nz[(num, c)].add(acct); by_nz[(num, z)].add(c)
        u = re.sub(r'[^A-Z0-9]', '', ' '.join(t for t in toks(unit) if t not in UNITKW)).lstrip('0')
        if u: K_unit[(num, c, u, z)].add(acct)
        if a[13].strip() not in ('', '0'): improved.add(acct)
        r = road_id(full)
        if r: K_road[(num, r, z)].add(acct)
one = lambda s: next(iter(s)) if s and len(s) == 1 else None
unorm = lambda u: re.sub(r'[^A-Z0-9]', '', ' '.join(t for t in u.upper().split() if t not in UNITKW)).lstrip('0')
points = None
if '--points' in sys.argv:
    points = collections.defaultdict(lambda: collections.defaultdict(set))  # (num, core) -> zip -> set(acct or None)
    for l in gzip.open(sys.argv[sys.argv.index('--points') + 1], 'rt'):
        num, c, z, acct = l.rstrip('\n').split('\t'); points[(num, c)][z].add(acct or None)
def point_rules(num, c, z, j=None):
    p = points.get((num, c)) if points is not None else None
    if not p: return None, None
    if z and z in p and None not in p[z] and len(p[z]) == 1: return next(iter(p[z])), 'point_zip'
    allp = set().union(*p.values())
    if None not in allp and len(allp) == 1: return next(iter(allp)), 'point_nozip'
    if j:
        inj = {a for a in allp if a and j in jurs.get(a, ())}
        if len(inj) == 1: return next(iter(inj)), 'point_city'
    return None, None
have = v5lib.have(); T = collections.Counter(); links = []; wanted = set(); per = collections.defaultdict(lambda: collections.defaultdict(set)); perj = collections.defaultdict(set); agree = collections.Counter()
for l in gzip.open(f'{v5lib.V5}/work/stats/unjoined.ndjson.gz', 'rt'):
    r = json.loads(l)
    if r['reason'] not in ('address_not_in_real_acct', 'address_ambiguous'): continue
    T['rows'] += 1
    p = parse_addr(r.get('address'), r.get('zip'))
    if not p: T['unparsed'] += 1; continue
    num, street, unit, z = p; c = core(street); unit = unorm(unit)
    j = jur_of(r['jurisdiction']); acct = how = None
    if unit and z: acct = one(K_unit.get((num, c, unit, z))); how = 'unit' if acct else None
    if not acct and z and len(c.replace(' ', '')) >= 5 and not K_core.get((num, c, z)):
        near = [x for x in by_nz.get((num, z), ()) if ed1(c, x)]
        if len(near) == 1: acct = one(K_core[(num, near[0], z)]); how = 'edit1' if acct else None
    if not acct and z:
        rid = road_id(street)
        if rid: acct = one(K_road.get((num, rid, z))); how = 'road' if acct else None
    pa, ph = point_rules(num, c, z, j)
    if acct and pa: agree[(how, 'agree' if pa == acct else 'differ')] += 1
    if not acct and pa and (not j or j in jurs.get(pa, ())): acct, how = pa, ph
    # lower-confidence rules, only where no address point speaks
    lo = lh = None
    if j:
        cand = {a for a in (K_core.get((num, c, z)) or K_core_nz.get((num, c)) or ()) if j in jurs[a]}
        if len(cand) == 1 and len(K_core.get((num, c, z)) or K_core_nz.get((num, c))) > 1: lo = next(iter(cand)); lh = 'juris'
    if not lo and z and not unit and len(K_core.get((num, c, z), ())) > 1:
        imp = [a for a in K_core[(num, c, z)] if a in improved]
        if len(imp) == 1: lo = imp[0]; lh = 'one_improved'
    if lo and pa: agree[(lh, 'agree' if pa == lo else 'differ')] += 1
    if not acct and lo and not pa and not (points is not None and points.get((num, c))): acct, how = lo, lh
    wanted.add((num, c))
    if not acct: T['still_unjoined'] += 1; continue
    T['linked_' + how] += 1; per[how]['accts'].add(acct); perj[r['jurisdiction']].add(acct)
    links.append((r['jurisdiction'], r['id'], r.get('address') or '', acct, how))
if points is None:
    open(f'{v5lib.V5}/work/relink-wanted-keys.txt', 'w').write('\n'.join(f'{n}\t{c}' for n, c in sorted(wanted)) + '\n')
with gzip.open(f'{v5lib.V5}/work/relink-links.tsv.gz', 'wt') as o:
    for x in links: o.write('\t'.join(x) + '\n')
allacc = set(x[3] for x in links); new = allacc - have; got = set()
out = {'totals': dict(T), 'by_rule': {}, 'linked_permits': len(links), 'linked_accounts': len(allacc), 'new_accounts': len(new), 'points_gain': round(100 * len(new) / v5lib.DENOM, 3), 'rule_vs_point_check': {f'{k[0]}:{k[1]}': v for k, v in agree.items()}}
for how in ('unit', 'edit1', 'road', 'point_zip', 'point_nozip', 'point_city', 'juris', 'one_improved'):
    a = per[how]['accts']; n = (a - have) - got; got |= n
    out['by_rule'][how] = {'permits': T['linked_' + how], 'accounts': len(a), 'new_accounts_not_counted_above': len(n)}
out['new_by_jurisdiction'] = {k: len(v - have) for k, v in sorted(perj.items(), key=lambda kv: -len(kv[1] - have))}
open(f'{v5lib.V5}/work/new-relink.txt', 'w').write('\n'.join(sorted(new)) + '\n')
json.dump(out, open(f'{v5lib.V5}/work/relink-counts{"-points" if points is not None else ""}.json', 'w'), indent=1); print(json.dumps(out, indent=1))
