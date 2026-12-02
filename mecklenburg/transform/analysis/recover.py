# Join-recovery measurement: canonical address keys, tiered exact-one-parcel lookup, legacy address-id lookup.
import os, sys, json, collections, re; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from base import *
CANON = {'PKY': 'PKWY', 'PARKWAY': 'PKWY', 'PY': 'PKWY', 'AV': 'AVE', 'AVENUE': 'AVE', 'TRACE': 'TRCE', 'CROSSING': 'XING', 'BV': 'BLVD', 'BOULEVARD': 'BLVD',
         'CR': 'CIR', 'CIRCLE': 'CIR', 'WY': 'WAY', 'TL': 'TRL', 'TRAIL': 'TRL', 'TR': 'TER', 'TERRACE': 'TER', 'LP': 'LOOP', 'AL': 'ALY', 'HY': 'HWY', 'RW': 'ROW', 'RN': 'RUN',
         'TC': 'TRCE', 'CS': 'CRES', 'XG': 'XING', 'DRIVE': 'DR', 'ROAD': 'RD', 'LANE': 'LN', 'STREET': 'ST', 'COURT': 'CT', 'PLACE': 'PL',
         'NORTH': 'N', 'SOUTH': 'S', 'EAST': 'E', 'WEST': 'W', 'SAINT': 'ST', 'MT': 'MOUNT', 'CENTER': 'CTR', 'CENTRE': 'CTR'}
CITIES = ['MINT HILL', 'CHARLOTTE', 'HUNTERSVILLE', 'MECKLENBURG', 'CORNELIUS', 'MATTHEWS', 'DAVIDSON', 'PINEVILLE', 'STALLINGS', 'OTHER']
def toks(t): return [CANON.get(w, w) for w in re.sub(r"[^A-Z0-9 ]", ' ', re.sub(r"['`]", '', t.upper())).split()]
def unorm(u): u = re.sub(r'[^A-Z0-9]', '', (u or '').upper()); u = re.sub(r'^(UNIT|APT|STE|SUITE|BLDG)', '', u); return u.lstrip('0') or ('0' if u else '')
idx = {t: collections.defaultdict(set) for t in ('full', 'nocity', 'base', 'basenocity')}; byaddr = {}
for a in master():
    p = s(a.get('num_parent_parcel'))
    if not p: continue
    st = ' '.join(toks(' '.join(s(a.get(k)) for k in ('txt_street_number', 'cde_street_dir_prfx', 'nme_street', 'repl_txt_roadway_abbrev', 'cde_street_dir_suff'))))
    u = unorm(s(a.get('txt_addr_unit'))); c = s(a.get('nme_city')).upper()
    idx['full'][(st, u, c)].add(p); idx['nocity'][(st, u)].add(p); idx['base'][(st, c)].add(p); idx['basenocity'][st].add(p)
    byaddr[int(a['num_addr'])] = p
def parse(addr):
    a = s(addr).upper(); c = next((x for x in CITIES if a.endswith(' ' + x)), None)
    if not c: return None
    a = a[:-len(c) - 1]; m = re.match(r'^(.*?) UNIT: (.*)$', a); u = ''
    if m: a, u = m.group(1), m.group(2)
    return ' '.join(toks(a)), unorm(u), c
def lookup(st, u, c):
    for tier, key in (('T1_canonical', (st, u, c)), ('T2_any_town', (st, u)), ('T3_building_no_unit', (st, c)), ('T4_building_any_town', st)):
        if tier.startswith('T3') or tier.startswith('T4'):
            if not u: continue
        ps = idx[{'T1_canonical': 'full', 'T2_any_town': 'nocity', 'T3_building_no_unit': 'base', 'T4_building_any_town': 'basenocity'}[tier]].get(key)
        if ps:
            return (tier, next(iter(ps))) if len(ps) == 1 else ('ambiguous_' + tier, None)
    return ('no_match', None)
# portal rows: reproduce the current join, then recover the rest
old = collections.defaultdict(set)
for a in master():
    p = s(a.get('num_parent_parcel'))
    if p: old[portal_key(a)].add(p)
P1 = set(); res = collections.Counter(); gain = collections.defaultdict(set); seen = set(); samples = collections.defaultdict(list)
for l in open(os.path.join(W, 'capture', 'webpermit-listing', 'rows.ndjson')):
    r = json.loads(l)
    if r['permit'] in seen or r['permit'][0] not in 'EMPB': continue
    seen.add(r['permit']); k = s(r.get('address')).upper(); ps = old.get(k)
    if ps and len(ps) == 1 and next(iter(ps)) in G: P1.add(next(iter(ps))); continue
    if not k: res['no_address'] += 1; continue
    pr = parse(k)
    if not pr: res['unparsed_city'] += 1; samples['unparsed'].append(k); continue
    tier, p = lookup(*pr)
    if p and p in G: res['recovered_' + tier] += 1; gain[tier].add(p); samples[tier].append((r['permit'], k, p))
    elif p: res['recovered_not_in_G_' + tier] += 1
    else: res[tier] += 1; samples[tier].append(k)
cov = P0 | P1
print('portal', dict(res)); print('P0', len(P0), 'P0|P1', len(cov), round(100 * len(cov) / len(G), 2))
allg = set().union(*gain.values()) if gain else set()
print('portal recovered parcels', {t: len(v) for t, v in gain.items()}, 'extra props', len(allg - cov))
# legacy BuildingPermits: parcel not in county group -> address id -> master parent parcel
leg = collections.Counter(); lg = set(); lgs = []
for f in sorted(glob.glob(os.path.join(W, 'capture', 'BuildingPermits', 'pages', '*.json.gz'))):
    for x in json.load(gzip.open(f))['features']:
        a = x['attributes']; pn = s(a.get('parcelnum'))
        if pn in G: continue
        leg['rows_parcel_not_in_G'] += 1; aid = a.get('addressid')
        p = byaddr.get(int(aid)) if aid not in (None, '', 0) else None
        if p and p in G: leg['addressid_to_G'] += 1; lg.add(p); lgs.append((a['permitnum'], pn, a.get('projadd'), p))
        elif p: leg['addressid_parent_not_in_G'] += 1
        else:
            pr = parse(s(a.get('projadd')) + ' ' + s(a.get('taxjuris')))
            t, p2 = lookup(*pr) if pr else ('unparsed', None)
            if p2 and p2 in G: leg['address_text_to_G_' + t] += 1; lg.add(p2)
            else: leg['no_addressid_match_' + t] += 1
print('legacy BuildingPermits', dict(leg), 'parcels', len(lg), 'extra props', len(lg - cov - allg))
# AccelaAllPermits unjoined
acc = collections.Counter(); ag = set()
for f in sorted(glob.glob(os.path.join(W, 'capture', 'AccelaAllPermits', 'pages', '*.json.gz'))):
    for x in json.load(gzip.open(f))['features']:
        a = x['attributes']; pn = s(a.get('cama_parcel_number'))
        if pn in G: continue
        acc['rows_parcel_not_in_G'] += 1; pa = re.sub(r' NC \d{5}(-\d{4})?$', '', s(a.get('project_address')).upper()); pr = parse(pa)
        t, p = lookup(*pr) if pr else ('unparsed', None)
        if p and p in G: acc['to_G_' + t] += 1; ag.add(p)
        else: acc['no_' + t] += 1
print('AccelaAllPermits', dict(acc), 'parcels', len(ag), 'extra props', len((ag - cov) - allg - lg))
print('TOTAL extra', len(((allg | lg | ag) - cov)))
json.dump({k: v[:25] for k, v in samples.items()}, open(os.path.join(W, 'work', 'sweep', 'a1', 'samples.json'), 'w'), indent=0, default=list)
json.dump(lgs[:200], open(os.path.join(W, 'work', 'sweep', 'a1', 'legacy-addressid-samples.json'), 'w'))
