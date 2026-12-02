"""Precision of the address-point rules on roll accounts whose situs is known (work/relink-truth.tsv): the situs is used
as if it were a permit address; the rule's account is compared with the roll account. Control: a random other key."""
import sys, os, gzip, json, collections, random
sys.path.insert(0, os.path.dirname(__file__)); import v5lib
points = collections.defaultdict(lambda: collections.defaultdict(set))
for l in gzip.open(f'{v5lib.V5}/work/addr-points-in-parcels.tsv.gz', 'rt'):
    num, c, z, acct = l.rstrip('\n').split('\t'); points[(num, c)][z].add(acct or None)
def rule(num, c, z):
    p = points.get((num, c))
    if not p: return None, 'no_points'
    if z and z in p and None not in p[z] and len(p[z]) == 1: return next(iter(p[z])), 'point_zip'
    allp = set().union(*p.values())
    if None not in allp and len(allp) == 1: return next(iter(allp)), 'point_nozip'
    return None, 'points_not_one_parcel'
T = collections.defaultdict(collections.Counter); rows = [l.rstrip('\n').split('\t') for l in open(f'{v5lib.V5}/work/relink-truth.tsv')]
random.seed(1); sh = rows[:]; random.shuffle(sh)
for (acct, num, c, z, grp), other in zip(rows, sh):
    a, how = rule(num, c, z); T[grp][how if not a else f'{how}:{"agree" if a == acct else "differ"}'] += 1
    a2, _ = rule(other[1], other[2], other[3]); T[grp]['control_agree'] += (a2 == acct)
print(json.dumps({g: dict(c) for g, c in T.items()}, indent=1))
