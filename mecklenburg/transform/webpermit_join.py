# Address join for the legacy portal listing: portal address text -> county master address record -> parcel.
# The key is rebuilt from the master address components in the portal's own form; a listing row is joined only when
# its text matches exactly one parcel. Writes capture/webpermit-listing/joined.ndjson.gz and prints the rates.
import json, gzip, glob, os, re, collections, sys
W = os.environ['MECKLENBURG_WORK_DIR']
def s(v):
    if isinstance(v, float) and v == int(v): v = int(v)
    return re.sub(r'\s+', ' ', str(v)).strip() if v not in (None, '') else ''
key2parcel = collections.defaultdict(set); n = 0
for f in glob.glob(os.path.join(W, 'capture', 'MasterAddressPoints', 'pages', '*.json.gz')):
    for x in json.load(gzip.open(f))['features']:
        a = x['attributes']; n += 1; parcel = s(a.get('num_parent_parcel'))
        if not parcel: continue
        unit = s(a.get('txt_addr_unit')); city = s(a.get('nme_city'))
        base = ' '.join(p for p in [s(a.get('txt_street_number')), s(a.get('cde_street_dir_prfx')), s(a.get('nme_street')), s(a.get('repl_txt_roadway_abbrev')), s(a.get('cde_street_dir_suff'))] if p)
        key2parcel[(base + (f' Unit: {unit}' if unit else '') + ' ' + city).upper()].add(parcel)
V2 = None
if os.environ.get('JOIN_V2'):
    import importlib.util; sp = importlib.util.spec_from_file_location('canon', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'address_canon.py')); V2 = importlib.util.module_from_spec(sp); sp.loader.exec_module(V2); V2.build()
CO = None
if os.environ.get('CO_JOIN'):
    CO = collections.defaultdict(set)
    for f in glob.glob(os.path.join(W, 'capture', 'CertificateOfOccupancy', 'pages', '*.json.gz')):
        for x in json.load(gzip.open(f))['features']:
            a = x['attributes']; pn, pc = s(a.get('permit_number')), s(a.get('parcel_number'))
            if pn and re.fullmatch(r'[0-9A-Z]{8}', pc): CO[pn].add(pc)
pub = set(l.split(' ')[0] for l in open(os.path.join(W, 'base', 'parcels.tsv')))
st = collections.Counter(); out = []; seen = set()
for l in open(os.path.join(W, 'capture', 'webpermit-listing', 'rows.ndjson')):
    r = json.loads(l)
    if r['permit'] in seen: st['duplicate_row'] += 1; continue
    seen.add(r['permit']); k = s(r.get('address')).upper(); ps = key2parcel.get(k)
    if V2 and k and not (ps and len(ps) == 1):
        # canonical fallback: same street-type/directional/apostrophe/unit forms on both sides, then any town, then the building
        # without the unit; still exactly one parcel or nothing
        pr = V2.parse(k); tier, q = V2.lookup(*pr) if pr else ('unparsed', None)
        if q: ps = {q}; r['join'] = tier; st['canonical_' + tier] += 1
    if CO and k and not (ps and len(ps) == 1) and len(CO.get(r['permit'], ())) == 1:
        # the county Certificate of Occupancy layer prints this permit number with its parcel number
        ps = set(CO[r['permit']]); r['join'] = 'co_printed_parcel'; st['co_printed_parcel'] += 1
    if not k: st['no_address'] += 1; r['parcel'] = None
    elif not ps: st['address_not_in_master_table'] += 1; r['parcel'] = None
    elif len(ps) > 1: st['address_on_several_parcels'] += 1; r['parcel'] = None
    else: r['parcel'] = next(iter(ps)); st['joined'] += 1; st['joined_parcel_in_published_county_group' if r['parcel'] in pub else 'joined_parcel_not_in_county_group'] += 1
    out.append(r)
if os.environ.get('SINGLE_HITS'):
    # a prefix that matched exactly one permit returns that permit's own page (no list); the page prints the parcel number,
    # read offline from the saved page. Issued permits only (pages titled "pending issuance" are not issued permits).
    M = {m: i for i, m in enumerate(['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], 1)}
    for h in json.load(open(os.environ['SINGLE_HITS'])):
        if h['permit'] in seen: st['single_page_duplicate'] += 1; continue
        if 'pending' in (h.get('title') or '').lower() or not h.get('issue'): st['single_page_not_issued'] += 1; continue
        if not h.get('parcel'): st['single_page_no_parcel'] += 1; continue
        mm, dd, yy = h['issue'].split('/'); seen.add(h['permit'])
        out.append({'permit': h['permit'], 'issue': f"{list(M)[int(mm) - 1]} {int(dd)}, {yy}", 'address': h.get('address'), 'kind': 'single_permit_page', 'prefix': h['prefix'], 'parcel': h['parcel'], 'join': 'printed_parcel'})
        st['single_page_joined'] += 1; st['joined_parcel_in_published_county_group' if h['parcel'] in pub else 'joined_parcel_not_in_county_group'] += 1
gzip.open(os.path.join(W, 'capture', 'webpermit-listing', 'joined.ndjson.gz'), 'wt').write(''.join(json.dumps(r) + '\n' for r in out))
print(json.dumps({'master_address_rows': n, 'address_keys': len(key2parcel), 'permits': len(out), **st}))
