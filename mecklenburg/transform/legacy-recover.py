# Legacy county permit layers: rows whose printed parcel is not a county-group parcel (retired/split) are re-joined through the
# county master address table. BuildingPermits: the row's own address id when that address record's street text equals the
# row's address; otherwise (and for AccelaAllPermits) the exact canonical address text on exactly one parcel. Writes recovered.tsv.
import os, sys, re, collections; sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'analysis'))
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'analysis', 'recover.py')).read().split('# portal rows')[0])
mstreet = {}
for a in master():
    mstreet[int(a['num_addr'])] = ' '.join(toks(' '.join(s(a.get(k)) for k in ('txt_street_number', 'cde_street_dir_prfx', 'nme_street', 'repl_txt_roadway_abbrev', 'cde_street_dir_suff'))))
NONP = re.compile(r'^(BLDG-RESIGN|[CR]-EJ|FIRE-(SAFE|INSP|HZMT|HYDRANT))-')
st = collections.Counter(); got = collections.defaultdict(set)
for layer in ('BuildingPermits', 'AccelaAllPermits'):
    for f in sorted(glob.glob(os.path.join(W, 'capture', layer, 'pages', '*.json.gz'))):
        for x in json.load(gzip.open(f))['features']:
            a = x['attributes']
            if layer == 'BuildingPermits': num, pn, addr = s(a.get('permitnum')), s(a.get('parcelnum')), (s(a.get('projadd')) + ' ' + s(a.get('taxjuris'))).upper()
            else: num, pn, addr = s(a.get('permit_number')), s(a.get('cama_parcel_number')), re.sub(r' NC \d{5}(-\d{4})?$', '', s(a.get('project_address')).upper())
            if not num or pn in G or NONP.match(num): continue
            st[layer + ':rows'] += 1; p = None; method = None
            pr = parse(addr)
            if layer == 'BuildingPermits' and a.get('addressid'):
                q = byaddr.get(int(a['addressid']))
                if q in G and pr and mstreet.get(int(a['addressid'])) == pr[0]: p, method = q, 'address_id'
            if not p and pr:
                t, q = lookup(*pr)
                if q in G: p, method = q, t
            if p: got[(layer, num)].add((p, method))
            else: st[layer + ':not_recovered'] += 1
out = []
for (layer, num), ps in got.items():
    parcels = {p for p, _ in ps}
    if len(parcels) != 1: st[layer + ':several_parcels'] += 1; continue
    out.append((layer, num, next(iter(parcels)), sorted(m for _, m in ps)[0])); st[layer + ':recovered'] += 1
open('recovered.tsv', 'w').write(''.join('\t'.join(r) + '\n' for r in out))
print(dict(st)); print(collections.Counter((r[0], r[3]) for r in out))
