# shared loaders for the join-recovery sweep (analysis only; writes nothing outside work/sweep)
import json, gzip, glob, os, re, collections
W = os.environ['MECKLENBURG_WORK_DIR']
def s(v):
    if isinstance(v, float) and v == int(v): v = int(v)
    return re.sub(r'\s+', ' ', str(v)).strip() if v not in (None, '') else ''
def master():
    for f in sorted(glob.glob(os.path.join(W, 'capture', 'MasterAddressPoints', 'pages', '*.json.gz'))):
        for x in json.load(gzip.open(f))['features']: yield x['attributes']
def portal_key(a):
    unit = s(a.get('txt_addr_unit')); city = s(a.get('nme_city'))
    base = ' '.join(p for p in [s(a.get('txt_street_number')), s(a.get('cde_street_dir_prfx')), s(a.get('nme_street')), s(a.get('repl_txt_roadway_abbrev')), s(a.get('cde_street_dir_suff'))] if p)
    return (base + (f' Unit: {unit}' if unit else '') + ' ' + city).upper()
G = set(l.split(' ')[0] for l in open(os.path.join(W, 'base', 'parcels.tsv')))
P0 = set(l.strip() for l in open(os.path.join(W, 'work', 'sweep', 'a1', 'published-pi-parcels.txt')) if l.strip())
