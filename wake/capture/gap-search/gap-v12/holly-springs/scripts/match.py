#!/usr/bin/env python3
"""Match archived Holly Springs monthly 'Permits Issued' rows (CityView export, Location = PIN) to the v12 gap.
Usage: match.py <wake-nc root> <session dir>.  No network. Reads work/rows-<docid>.ndjson, raw receipts, county_keys, v12 sets."""
import sys, csv, json, re, collections as C
from pathlib import Path
root, sd = Path(sys.argv[1]), Path(sys.argv[2])
gap = {r['property_cid']: r for r in csv.DictReader(open(sd / 'work/gap-2628.csv'))}
bypin = C.defaultdict(list)
for r in csv.DictReader(open(root / 'track-d/work/county_keys.csv')): bypin[r['pin']].append(r['property_cid'])
v12n = set(l.strip() for l in open(sd / 'work/v12-permit-numbers.csv'))
_src = (root / 'track-d/scripts/addrkey.py').read_text().split('\ninp, col, outp')[0]; _ns = {}; exec(compile(_src, 'addrkey.py', 'exec'), _ns); addr_key = _ns['key']
full, loose = C.defaultdict(list), C.defaultdict(list)
for c in csv.DictReader(open(root / 'track-d/work/county_keys.csv')):
    if c['k_full']: e = (c['pin'], c['property_cid'], c['zip'] or None); full[c['k_full']].append(e); loose[c['k_loose']].append(e)
def split(a):
    a = ' '.join((a or '').upper().split()); z = None
    m = re.search(r',?\s*NC,?\s+(\d{5})(?:-\d{4})?$', a)
    if m: z = m.group(1); a = a[:m.start()].rstrip(', ')
    a = re.sub(r',\s*(HOLLY SPRINGS|FUQUAY[ -]VARINA|APEX|NEW HILL|WILLOW SPRINGS?|RALEIGH|CARY)$', '', a)
    return a or None, z
def amatch(street, z):  # same as track-b/scripts/hs-older-build.py match()
    kf, kl, _ = addr_key(street) if street else (None, None, None)
    if not kf or kf.split()[0] == '0': return None, None, 'no_usable_address'
    cand, how = full.get(kf), 'full'
    if not cand: cand, how = loose.get(kl), 'loose'
    if not cand: return None, None, 'no_match'
    if z and any(e[2] == z for e in cand): cand = [e for e in cand if e[2] == z]
    pins = {p for p, _, _ in cand}; props = sorted({pc for _, pc, _ in cand})
    if len(pins) == 1: return next(iter(pins)), props, how
    return None, None, 'ambiguous_multi_pin'
rec = {}
for l in open(sd / 'receipts.ndjson'):
    d = json.loads(l)
    if d.get('status') == 200 and d.get('file', '').endswith('.xlsx'): rec[d['file']] = d
MONTH = {37263: '2021-08', 37264: '2021-09', 37265: '2021-10', 38401: '2022-03'}
rows = C.defaultdict(list)
for f in sorted(sd.glob('work/rows-*.ndjson')):
    fid = int(re.search(r'rows-(\d+)', f.name).group(1))
    for l in open(f):
        d = json.loads(l); n = str(d['row'].get('Permit Number') or '').strip()
        if n: rows[n].append(d)
out, tally, cov = [], C.Counter(), C.defaultdict(set)
for n, rs in rows.items():
    fid = min(r['file_id'] for r in rs); cited = [r for r in rs if r['file_id'] == fid]
    locs = {str(r['row'].get('Location') or '').strip() for r in cited}
    if len(locs) != 1: tally['several_locations'] += 1; continue
    loc = locs.pop()
    how = 'pin'
    if re.fullmatch(r'\d{10}', loc): props = bypin.get(loc, [])
    else:
        st, z = split(loc); pin, props, how = amatch(st, z)
        if not pin: tally['address_' + how] += 1; continue
        loc_addr, loc = loc, pin
    if how != 'pin': tally['address_linked'] += 1
    if not props: tally['pin_not_in_county_keys'] += 1; continue
    g = [p for p in props if p in gap]
    tally['in_v12_already' if n in v12n else 'new_number'] += 1
    if not g: tally['pin_has_no_gap_property'] += 1; continue
    if len(props) > 1: tally['gap_pin_shared_by_%s' % ('multi' )] += 1
    f = next(k for k in rec if f'doc{fid}' in k); rc = rec[f]
    u = rc['url']; m = re.match(r'https://web\.archive\.org/web/(\d+)id_/(https?)://(.*)', u)
    items = sorted({str(r['row'].get('Work Item')) for r in rs if r['file_id'] == fid})
    r0 = cited[0]['row']
    for p in g:
        cov[gap[p]['reason']].add(p)
        out.append({'number': n, 'pin': loc, 'property_cid': p, 'gap_reason': gap[p]['reason'], 'year_built': gap[p]['year_built'],
                    'address_county': gap[p]['address'], 'properties_on_pin': len(props),
                    'permit_application_type': r0.get('Permit Application Type'), 'permit_type': r0.get('Permit Type'),
                    'work_class': r0.get('Work Class'), 'building_use': r0.get('Building Use'), 'work_items': items,
                    'date_issued_excel_serial': r0.get('Date Issued'), 'total_valuation': r0.get('Total Valuation'),
                    'description': r0.get('Description'), 'record_id': r0.get('Record ID'), 'file_month': MONTH.get(fid),
                    'already_in_v12_number': n in v12n,
                    'source_request': {'method': 'GET', 'url': u, 'wayback_id_form': f'web.archive.org/web/{m.group(1)}id_/{m.group(3)}',
                                       'original': f'{m.group(3)}', 'saved_file': rc['file'], 'sha256': rc['sha256'], 'fetched': rc['time']},
                    'sheet_rows': [r['sheet_row'] for r in cited],
                    'source_location': cited[0]['row'].get('Location'),
                    'link_method': ('PIN in source (Location column = 10-digit Wake PIN), ' if how == 'pin' else f'address only, Holly Springs strict rule ({how} key, one PIN), ') + ('exactly one property' if len(props) == 1 else f'{len(props)} properties on that PIN')})
with open(sd / 'candidates.ndjson', 'w') as fo:
    for x in out: fo.write(json.dumps(x) + '\n')
s = {'permit_numbers': len(rows), 'tally': dict(tally), 'candidate_lines': len(out),
     'gap_properties_covered': len({x['property_cid'] for x in out}),
     'by_reason': {k: len(v) for k, v in sorted(cov.items())},
     'single_property_pin_covered': len({x['property_cid'] for x in out if x['properties_on_pin'] == 1}),
     'by_month': dict(C.Counter(x['file_month'] for x in out)),
     'new_home_permits_on_gap': len({x['property_cid'] for x in out if 'New Home Construction' in x['work_items']})}
json.dump(s, open(sd / 'work/match-summary.json', 'w'), indent=1); print(json.dumps(s, indent=1))
