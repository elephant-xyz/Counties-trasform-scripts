# Rebuild the records v4 left unlinked from its open sources, relink them with the v4
# rules (parcel number exact, parcel 14-char prefix unique, else an exact normalized
# address that resolves to exactly one Fulton parcel in the source's jurisdiction, with
# Fulton Address_Points added to the address index), and emit lexicon entities for the
# ones that link. Field mapping per layer is learned from the records v4 published from
# that same layer, so new records look exactly like v4's.
import json, re, sys, collections, datetime, subprocess, urllib.parse, os
from zoneinfo import ZoneInfo
W = sys.argv[1]
NY = ZoneInfo('America/New_York')
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'link.py')).read()
exec(src[src.index('SUF = '):src.index('# ---------- Fulton reference data')])  # norm(), unitnorm()

def duck(sql):
    out = subprocess.run(['duckdb', '-json', '-c', sql], capture_output=True, text=True, check=True).stdout
    return json.loads(out) if out.strip() else []

# ---------------- Fulton reference ----------------
parcel2prop = {r['parcel_identifier']: r['property_cid'] for r in duck(f"select parcel_identifier, property_cid from '{W}/ct/parcel.parquet'")}
prop2parcel = {v: k for k, v in parcel2prop.items()}
parcels_sorted = sorted(parcel2prop)
taxdist = {}; tp_rows = []
for line in open(f'{W}/gis/taxparcels.jsonl'):
    a = json.loads(line); taxdist[a['ParcelID']] = (a.get('TaxDist') or ''); tp_rows.append(a)
ap_rows = [json.loads(l) for l in open(f'{W}/gis/addrpoints.jsonl')]
# tax district (2-char) -> city by majority of address points on its parcels
dc = collections.defaultdict(collections.Counter)
for a in ap_rows:
    if a.get('ParcelID') and a.get('City') and a['ParcelID'] in taxdist: dc[taxdist[a['ParcelID']][:2]][a['City']] += 1
dist_city = {d: c.most_common(1)[0][0] for d, c in dc.items()}
def city_of_parcel(pid): return dist_city.get(taxdist.get(pid, '')[:2])

def split_unit(s):
    s = (s or '').replace('\xa0', ' ').replace('\n', ' ').strip()
    m = re.search(r'\s*(?:,\s*)?(?:#|\bUNIT\b|\bAPT\b|\bSTE\b\.?|\bSUITE\b)\s*([A-Z0-9-]+)\s*$', s, re.I)
    if m: return s[:m.start()], unitnorm(m.group(1))
    return s, ''

idx = collections.defaultdict(lambda: collections.defaultdict(set))   # city -> key -> props
uidx = collections.defaultdict(lambda: collections.defaultdict(set))
for a in tp_rows:
    pc = parcel2prop.get(a['ParcelID']); c = city_of_parcel(a['ParcelID'])
    num = (a.get('AddrNumber') or '').strip()
    if not pc or not c or not num or num == '0': continue
    base = norm(' '.join(x for x in [num, a.get('AddrPreDir'), a.get('AddrStreet'), a.get('AddrSuffix'), a.get('AddrPosDir')] if x))
    idx[c][base].add(pc)
    u = unitnorm(a.get('AddrUnit'))
    if u: uidx[c][base + '#' + u].add(pc)
for a in ap_rows:
    pc = parcel2prop.get(a.get('ParcelID')); c = a.get('City')
    if not pc or not c or (a.get('Status') or 'Active') != 'Active' or not a.get('Label'): continue
    if not str(a.get('StNumber') or '').strip() or str(a.get('StNumber')) == '0': continue
    base, u = split_unit(a['Label']); base = norm(base)
    if u: uidx[c][base + '#' + u].add(pc)
    else: idx[c][base].add(pc)

def link_parcel(p):
    if not p: return None, None
    p = re.sub(r'\s+', ' ', str(p).strip().upper())
    m = re.match(r'^(\w+)\s*-\s*([\d-]+)$', p)   # Roswell EnerGov: "12 -1620-0232-042-5"
    if m: p = m.group(1) + ' ' + m.group(2).replace('-', '')
    if p in parcel2prop: return parcel2prop[p], 'parcel_exact'
    # v4 rule: the city's 14-character parcel ID is a unique prefix of one Fulton parcel
    if len(p) >= 13:
        import bisect
        i = bisect.bisect_left(parcels_sorted, p); hits = []
        while i < len(parcels_sorted) and parcels_sorted[i].startswith(p) and len(hits) < 2: hits.append(parcels_sorted[i]); i += 1
        if len(hits) == 1: return parcel2prop[hits[0]], 'parcel_prefix'
    return None, None

CITY_STRIP = re.compile(r'(,\s*|\s+)(ATLANTA|ALPHARETTA|MILTON|ROSWELL|JOHNS CREEK|SANDY SPRINGS|EAST POINT|FAIRBURN|SOUTH FULTON|COLLEGE PARK|UNION CITY|RIVERDALE)\b(,?\s*(GA|GEORGIA)\b.*)?$', re.I)
def link_address(raw, city):
    if not raw or not str(raw).strip(): return None, 'no_address'
    s = str(raw).replace('\xa0', ' ').replace('\n', ' ').strip()
    s = s.split(',')[0] if re.search(r',\s*(#|STE|SUITE|UNIT|APT)', s, re.I) is None else s
    s = CITY_STRIP.sub('', s).strip().rstrip(',')
    if ',' in s:  # "123 MAIN ST, #4" style
        parts = [p.strip() for p in s.split(',')]
        s = parts[0] + (' #' + parts[1].lstrip('#') if len(parts) > 1 and parts[1] else '')
    base, u = split_unit(s); base = norm(base)
    if not re.match(r'^\d', base): return None, 'no_house_number'
    if city not in idx: return None, 'no_city_index'
    if u and (base + '#' + u) in uidx[city]:
        c = uidx[city][base + '#' + u]
        return (next(iter(c)), 'address_unit_exact') if len(c) == 1 else (None, 'ambiguous_address')
    c = idx[city].get(base)
    if not c: return None, 'address_matches_no_parcel'
    if len(c) > 1: return None, 'ambiguous_address'
    return next(iter(c)), 'address_exact'

# ---------------- layers ----------------
L = json.load(open(f'{W}/relink/layers.json'))
jobs = json.load(open(f'{W}/relink/jobs.json'))
CFG = {  # i: (address field(s), parcel field)
 0: ('ADDRESS', None), 1: ('Address', 'PARCEL'), 2: ('JobAddress', 'AddrLocationID'), 3: ('fullAddress', None),
 4: ('Address', 'PARCEL'), 5: ('CaseLocationAddress', None), 6: ('Address', None), 7: ('Address', 'PARCEL'),
 8: ('Address', None), 9: ('USER_Case_Address', None), 10: ('Address', None), 11: ('USER_Address', None),
 12: ('Address', None), 13: ('USER_Addre', 'USER_PARCE'), 14: ('Address1', None), 15: ('Violation_Location', 'Parcel_Number'),
 16: ('ADDR_FULL_LINE_', None), 17: ('FullAddres', None), 18: ('ADDRESS', 'PARCEL_NBR'), 19: ('Address', None),
 20: ('Address', None), 21: ('Location', None), 22: ('Location', None), 23: ('Address', 'ParcelID'), 24: ('Address', None),
 25: ('Address', None), 26: ('Address', None), 27: ('USER_ADDR_FULL_LINE_', None), 28: ('Location', None),
 29: ('ADDR_FULL_LINE', 'PARCEL_NBR'), 30: ('Address', None), 31: ('Address', None), 32: ('Location', None),
 33: ('ADDR_PARTIAL', None), 34: ('Location', None), 35: ('Address', None), 36: ('USER_FullAddr', 'USER_Parcel'), 37: ('Address', None),
}

# v4 entities by source url
v4 = collections.defaultdict(list); v4_perm_all = set(); v4_content = collections.defaultdict(set)
def content_key(e): return json.dumps({k: v for k, v in e.items() if k != 'source_http_request'}, sort_keys=True)
for line in open(f'{W}/work/v4.jsonl'):
    r = json.loads(line)
    for c, e in r['pi']['entities'].items():
        if 'improvement_type' not in e and 'permit_number' not in e and 'improvement_status' not in e: continue
        u = e['source_http_request']['url']; v4[u].append((r['property_cid'], e))
        if e.get('permit_number'): v4_perm_all.add(e['permit_number'].strip())
        v4_content[r['property_cid']].add(content_key(e))

def sval(v): return None if v is None else (str(v).replace('\xa0', ' ').strip() or None)
DATE_KEYS = ['application_received_date', 'permit_issue_date', 'permit_close_date', 'completion_date', 'final_inspection_date']
def conv_date(v, how):
    if v is None or v == '': return None
    try:
        if how in ('ms_utc', 'ms_ny'):
            if not isinstance(v, (int, float)): return None
            d = datetime.datetime.fromtimestamp(v / 1000, datetime.timezone.utc)
            if how == 'ms_ny': d = d.astimezone(NY)
            return d.date().isoformat()
        s = str(v).strip()
        m = re.match(r'^(\d{4})-(\d{1,2})-(\d{1,2})', s)
        if m: return datetime.date(int(m[1]), int(m[2]), int(m[3])).isoformat()
        m = re.match(r'^(\d{1,2})/(\d{1,2})/(\d{2,4})', s)
        if m:
            y = int(m[3]); y = y + 2000 if y < 100 else y
            return datetime.date(y, int(m[1]), int(m[2])).isoformat()
    except Exception: return None
    return None

def learn(i, rows, pairs, ents):
    """pairs: list of (row, entity). Returns a mapping spec."""
    keys = collections.Counter(); nullkeys = set()
    for e in ents:
        for k, v in e.items():
            keys[k] += 1
            if v is None: nullkeys.add(k)
    spec = {'keys': {}, 'null_keys': sorted(nullkeys)}
    fields = [f for f in rows[0].keys() if not f.startswith('_')] if rows else []
    for k in keys:
        if k in ('source_http_request', 'request_identifier', 'permit_number'): continue
        outs = [e.get(k) for _, e in pairs]
        if not pairs: spec['keys'][k] = ('const', collections.Counter(json.dumps(e.get(k)) for e in ents).most_common(1)[0][0]); continue
        if len(set(json.dumps(o) for o in outs)) == 1:
            spec['keys'][k] = ('const', json.dumps(outs[0])); continue
        best = None
        if k in DATE_KEYS:
            for f in fields:
                for how in ('ms_utc', 'ms_ny', 'str'):
                    sc = sum(1 for (r, e) in pairs if conv_date(r.get(f), how) == e.get(k)) / len(pairs)
                    if not best or sc > best[0]: best = (sc, ('date', f, how))
        elif k == 'fee':
            for f in fields:
                def num(v):
                    try: return float(str(v).replace('$', '').replace(',', '')) if v not in (None, '') else None
                    except Exception: return None
                sc = sum(1 for (r, e) in pairs if num(r.get(f)) == e.get(k)) / len(pairs)
                if not best or sc > best[0]: best = (sc, ('num', f))
        if not best or best[0] < 0.97:
            # categorical: single field or field pair -> value table
            cand = [f for f in fields if len({sval(r.get(f)) for r in rows}) <= 3000]
            def table(fs):
                t = collections.defaultdict(collections.Counter)
                for r, e in pairs: t[tuple(sval(r.get(f)) for f in fs)][json.dumps(e.get(k))] += 1
                det = sum(c.most_common(1)[0][1] for c in t.values()) / len(pairs)
                return det, {json.dumps(list(kk)): c.most_common(1)[0][0] for kk, c in t.items()}
            opts = []
            for f in cand:
                d, t = table([f]); opts.append((d, -len(t), ('table', [f], t)))
            opts.sort(reverse=True)
            top = [o[2][1][0] for o in opts[:6]]
            for a in range(len(top)):
                for b in range(a + 1, len(top)):
                    d, t = table([top[a], top[b]]); opts.append((d - 0.002, -len(t), ('table', [top[a], top[b]], t)))
            opts.sort(key=lambda o: (o[0], o[1]), reverse=True)
            if opts and (not best or opts[0][0] > best[0]): best = (opts[0][0], opts[0][2])
        spec['keys'][k] = best[1] if best else ('const', 'null'); spec.setdefault('scores', {})[k] = round(best[0], 4) if best else None
    return spec

def apply(spec, row):
    e = {}
    for k, m in spec['keys'].items():
        if m[0] == 'const': v = json.loads(m[1])
        elif m[0] == 'date': v = conv_date(row.get(m[1]), m[2])
        elif m[0] == 'num':
            try: v = float(str(row.get(m[1])).replace('$', '').replace(',', '')) if row.get(m[1]) not in (None, '') else None
            except Exception: v = None
        else:
            key = json.dumps([sval(row.get(f)) for f in m[1]]); v = json.loads(m[2][key]) if key in m[2] else None
        if v is None and k not in spec['null_keys']: continue
        e[k] = v
    for req in ('completion_date', 'contractor_type', 'improvement_type', 'improvement_status'):
        e.setdefault(req, None)
    if 'permit_number' in spec['null_keys']: e.setdefault('permit_number', None)
    return e

stats = collections.Counter(); out = []; dropped = collections.Counter(); dropped_by_layer = collections.defaultdict(collections.Counter)
layer_report = []
ATL_CSV_IDS = set(json.load(open(f'{W}/work/atl_csv_ids.json')))   # every RECORD ID in the Atlanta 2019-2024 file
id_parcels = collections.defaultdict(set)  # permit id -> parcel ids from any layer (Atlanta layers share IDs)
layer_rows = {}
for i, (url, oid, ps, fields, path) in enumerate(jobs):
    layer_rows[i] = [json.loads(l) for l in open(f'{W}/relink/{path}')]
seen_ids = set(v4_perm_all) | ATL_CSV_IDS
seen_content = collections.defaultdict(set)
ROS = 'https://cityofroswellga-energovweb.tylerhost.net/apps/selfservice/api/energov/search/search'
ROS_TPL = json.load(open(f'{W}/ros/req.json'))
if os.path.exists(f'{W}/ros/roswell.jsonl'):
    RI = len(jobs)
    jobs.append((ROS, None, None, None, None)); L.append({'layer': ROS, 'v4': len(v4[ROS])})
    layer_rows[RI] = [json.loads(l) for l in open(f'{W}/ros/roswell.jsonl')]
    CFG[RI] = ('AddressDisplay', 'MainParcel')
ORDER = sorted(range(len(jobs)), key=lambda i: -L[i]['v4'])
specs = {}
for i in ORDER:
    url, oid, ps, fields, path = jobs[i]; rows = layer_rows[i]; lay = L[i]
    v4url = url if url == ROS else url + '/query'
    ents = [e for _, e in v4[v4url]]
    # jurisdiction: majority city of the parcels v4 linked from this layer
    cc = collections.Counter(city_of_parcel(prop2parcel.get(pc)) for pc, _ in v4[v4url])
    city = cc.most_common(1)[0][0] if cc else None
    # id field
    pn = {e['permit_number'].strip() for e in ents if e.get('permit_number')}
    idf = None
    if pn:
        best = max(((sum(1 for r in rows if sval(r.get(f)) in pn), f) for f in rows[0] if not f.startswith('_')), default=(0, None))
        idf = best[1] if best[0] else None
    af, pf = CFG[i]
    # pairs for learning
    pairs = []
    if idf:
        byid = {}
        for _, e in v4[v4url]:
            if e.get('permit_number'): byid.setdefault(e['permit_number'].strip(), e)
        for r in rows:
            v = sval(r.get(idf))
            if v in byid: pairs.append((r, byid.pop(v)))
    else:  # East Point archive: pair on (v4 page, linked parcel) when unique on both sides
        g4 = collections.defaultdict(list)
        for pc, e in v4[v4url]:
            off = e['source_http_request']['multiValueQueryString']['resultOffset'][0]
            g4[(int(off), e['request_identifier'])].append(e)
        gs = collections.defaultdict(list)
        for r in rows:
            pc, how = link_address(r.get(af), city)
            if pc: gs[(r['_off'], prop2parcel[pc])].append(r)
        for k, es in g4.items():
            if len(es) == 1 and len(gs.get(k, [])) == 1: pairs.append((gs[k][0], es[0]))
    spec = learn(i, rows, pairs, ents); specs[i] = spec
    rep_ok = 0; lk = collections.Counter()
    for r, e0 in pairs:
        pc, how = link_parcel(r.get(CFG[i][1])) if CFG[i][1] else (None, None)
        if not pc: pc, how = link_address(r.get(CFG[i][0]), city)
        lk['none' if not pc else ('agree' if prop2parcel[pc] == e0['request_identifier'] else 'DISAGREE')] += 1
    for r, e0 in pairs:
        e1 = apply(spec, r)
        if e0.get('permit_number') is not None: e1['permit_number'] = e0['permit_number']
        e1['request_identifier'] = e0['request_identifier']; e1['source_http_request'] = e0['source_http_request']
        if content_key(e1) == content_key(e0): rep_ok += 1
        elif os.environ.get('SHOWDIFF') == str(i) and stats.update(['_diff']) is None and stats['_diff'] <= 4: print('DIFF', json.dumps(e0), '\n    ', json.dumps(e1))
    layer_report.append(dict(i=i, layer=(url.split('/services/')[1] if '/services/' in url else url), city=city, idf=idf, rows=len(rows), v4=len(ents), pairs=len(pairs), reproduced=rep_ok, linkcheck=dict(lk), scores=spec.get('scores')))
    # candidates
    excl_type = None
    for r in rows:
        rid = sval(r.get(idf)) if idf else None
        if idf and not rid: dropped['no_record_id'] += 1; dropped_by_layer[i]['no_record_id'] += 1; continue
        if rid and rid in seen_ids: stats['already_published_or_taken'] += 1; continue
        # East Point 2023+: business-licence rows were excluded in v4 and stay excluded
        if i == 11 and re.search(r'business|licen', str(r.get('USER_Permit_Type')) + str(r.get('USER_Category')), re.I):
            stats['excluded_business_licence'] += 1; continue
        pc, how = link_parcel(r.get(pf)) if pf else (None, None)
        if not pc:
            pc, how = link_address(r.get(af), city)
        if not pc:
            dropped[how] += 1; dropped_by_layer[i][how] += 1
            if rid: seen_ids.add(rid)
            continue
        e = apply(spec, r)
        if idf: e['permit_number'] = rid
        e['request_identifier'] = prop2parcel[pc]
        if url == ROS:
            body = json.loads(json.dumps(ROS_TPL)); body['PageNumber'] = r['_page']
            if r.get('_desc'): body['SortAscending'] = False
            if r.get('_sort'): body['SortBy'], body['SortAscending'] = r['_sort']
            if r.get('_criteria'): body['PermitCriteria'].update(r['_criteria'])
            e['source_http_request'] = {'headers': {'content-type': 'application/json', 'tenantId': '1', 'tenantName': 'roswellgaprod', 'Tyler-TenantUrl': 'Home', 'Tyler-Tenant-Culture': 'en-US'}, 'json': body, 'method': 'POST', 'url': ROS}
        else:
          qs = {'f': ['json'], 'orderByFields': [oid], 'outFields': [fields], 'resultOffset': [str(r['_off'])], 'resultRecordCount': [str(r['_n'])], 'returnGeometry': ['false'], 'where': ['1=1']}
          e['source_http_request'] = {'method': 'GET', 'multiValueQueryString': qs, 'url': v4url}
        ck = content_key(e)
        if ck in v4_content[pc] or ck in seen_content[pc]: stats['duplicate_content_on_property'] += 1; continue
        seen_content[pc].add(ck)
        if rid: seen_ids.add(rid)
        out.append(dict(property_cid=pc, entity=e, rule=how, layer=i)); stats['linked_' + how] += 1
        stats[f'linked_layer_{i}'] += 1

json.dump(out, open(f'{W}/work/relinked.json', 'w'))
# Atlanta permit id -> parcel ids from the city's own open layers (for the Atlanta CSV retry)
idp = collections.defaultdict(set)
for i in (1, 4, 7, 13, 18, 29, 36):
    rep = next(x for x in layer_report if x['i'] == i)
    if not rep['idf']: continue
    for r in layer_rows[i]:
        rid = sval(r.get(rep['idf'])); p = sval(r.get(CFG[i][1]))
        if rid and p: idp[rid].add(p)
json.dump({k: sorted(v) for k, v in idp.items()}, open(f'{W}/work/atl_id_parcels.json', 'w'))
json.dump(layer_report, open(f'{W}/work/relink_layers.json', 'w'), indent=1)
json.dump({str(k): dict(v) for k, v in dropped_by_layer.items()}, open(f'{W}/work/relink_dropped_by_layer.json', 'w'), indent=1)
print(json.dumps(dict(stats), indent=0)); print('DROPPED', json.dumps(dict(dropped)))
print('linked', len(out), 'properties', len({o['property_cid'] for o in out}))
