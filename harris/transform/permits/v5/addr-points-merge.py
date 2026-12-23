"""Merge the spatial join of the kept address points with their keys -> work/addr-points-in-parcels.tsv.gz (num, core, zip, acct|'')."""
import sys, os, gzip, json
sys.path.insert(0, os.path.dirname(__file__)); import v5lib
sp = {}
for l in gzip.open(f'{v5lib.V5}/work/spatial-addr-points.ndjson.gz', 'rt'):
    r = json.loads(l); sp[r['oid']] = r.get('acct') or ''
with gzip.open(f'{v5lib.V5}/work/addr-points-in-parcels.tsv.gz', 'wt') as o:
    for l in gzip.open(f'{v5lib.V5}/work/addr-points-keys.tsv.gz', 'rt'):
        src, oid, num, c, z = l.rstrip('\n').split('\t'); o.write(f'{num}\t{c}\t{z}\t{sp.get(int(oid), "")}\n')
