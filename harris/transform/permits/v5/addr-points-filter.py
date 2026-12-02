"""Keep the address points (COH Site Addresses, H-GAC address points on the Harris County server) whose house number +
street core is wanted: a key of an unjoined permit (work/relink-wanted-keys.txt) or of the precision sample
(work/relink-truth.tsv: 3,000 roll accounts inside Houston + 3,000 outside with a county-unique situs).
Writes work/addr-points-slim.ndjson.gz (rows for spatial-join.mjs) and work/addr-points-keys.tsv.gz (src, oid, num, core, zip)."""
import sys, os, gzip, json, random, collections
sys.path.insert(0, os.path.dirname(__file__)); import v5lib
from v5lib import toks, core
want = set(tuple(l.rstrip('\n').split('\t')) for l in open(f'{v5lib.V5}/work/relink-wanted-keys.txt') if l.strip())
# precision sample from the roll
random.seed(48201); by = collections.defaultdict(set); rows = []
with open(v5lib.ROLL, encoding='utf8') as f:
    next(f)
    for l in f:
        a = l.rstrip('\n').split('\t'); num = a[4].lstrip('0')
        if not num or not a[6]: continue
        c = core(toks(' '.join(x for x in (a[5], a[6], a[7], a[8]) if x))); by[(num, c)].add(a[0]); rows.append((a[0], num, c, a[3][:5], '061' in a[12].split()))
uniq = [r for r in rows if len(by[(r[1], r[2])]) == 1]
truth = random.sample([r for r in uniq if r[4]], 3000) + random.sample([r for r in uniq if not r[4]], 3000)
with open(f'{v5lib.V5}/work/relink-truth.tsv', 'w') as o:
    for r in truth: o.write('\t'.join([r[0], r[1], r[2], r[3], 'houston' if r[4] else 'other']) + '\n'); want.add((r[1], r[2]))
slim = gzip.open(f'{v5lib.V5}/work/addr-points-slim.ndjson.gz', 'wt'); keys = gzip.open(f'{v5lib.V5}/work/addr-points-keys.tsv.gz', 'wt'); n = collections.Counter(); oid = 0
def emit(src, num, street, z, g):
    global oid
    n[src + '_rows'] += 1
    num = str(num or '').strip().lstrip('0')
    if not num or not street or not g: return
    c = core(toks(street))
    if (num, c) not in want: return
    oid += 1; n[src + '_kept'] += 1
    slim.write(json.dumps({'attributes': {'OBJECTID': oid}, 'geometry': g}) + '\n'); keys.write(f'{src}\t{oid}\t{num}\t{c}\t{(z or "")[:5]}\n')
for l in gzip.open(f'{v5lib.V5}/source/coh-site-addresses/rows.ndjson.gz', 'rt'):
    r = json.loads(l); a = r['attributes']
    emit('coh', a.get('addrnum'), ' '.join(x for x in (a.get('prefix'), a.get('roadname'), a.get('roadtype'), a.get('suffix')) if x), a.get('zipcode'), r.get('geometry'))
p = f'{v5lib.V5}/source/hgac-address-points/rows.ndjson.gz'
if os.path.exists(p):
    for l in gzip.open(p, 'rt'):
        r = json.loads(l); a = r['attributes']
        emit('hgac', a.get('Add_Number'), ' '.join(str(x) for x in (a.get('St_PreDir'), a.get('St_PreTyp'), a.get('StreetName'), a.get('St_PosTyp'), a.get('St_PosDir')) if x and str(x).strip()), a.get('Post_Code'), r.get('geometry'))
print(json.dumps(dict(n)))
