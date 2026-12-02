#!/usr/bin/env python3
import os
"""Parse harvest-esuite-address/results.ndjson -> permits.ndjson (one permit per target property per line) + stats.json.
'new' = permit number not in the earlier eSuite number harvest (track-b/apex/harvest/rows.ndjson, read only)."""
import json, re, collections, sys
from pathlib import Path
D = Path(sys.argv[1] if len(sys.argv) > 1 else 'harvest-esuite-address')
held = {json.loads(l)['number'] for l in open(os.environ['WAKE_WORK_DIR'] + '/track-b/apex/harvest/rows.ndjson')}
rec = {}
for l in open(D / 'receipts.ndjson'):
    x = json.loads(l)
    if 'sha256' in x and x.get('method') == 'GET': rec[x['n']] = x
def year_of(n):
    m = re.match(r'^(\d{4})-\d{8}', n)
    if m: return int(m.group(1)), 'YYYY-'
    m = re.match(r'^(\d{2})\d{8}$', n)
    if m: y = int(m.group(1)); return (1900 + y if y >= 50 else 2000 + y), 'YY+8'
    return None, 'other'
out = open(D / 'permits.ndjson', 'w'); st = collections.Counter(); seg = collections.defaultdict(collections.Counter)
years = collections.Counter(); types = collections.Counter(); props_new = set(); allnums = set(); newnums = set()
for l in open(D / 'results.ndjson'):
    r = json.loads(l); s = r['segment']; seg[s]['targets'] += 1
    rows = [x for x in (r.get('exact_rows') or []) if x.get('number')]
    if r.get('resolved') is None: seg[s]['no_address_in_esuite'] += 1
    if rows: seg[s]['with_any_permit'] += 1
    nw = [x for x in rows if x['number'] not in held]
    if nw: seg[s]['with_new_permit'] += 1; props_new.add(r['pin'] + '|' + r['address'])
    rc = rec.get(r.get('receipt_n'), {})
    for x in rows:
        y, fmt = year_of(x['number']); new = x['number'] not in held
        allnums.add(x['number'])
        if new: newnums.add(x['number']); years[y] += 1; types[x['type']] += 1
        out.write(json.dumps({'permit_number': x['number'], 'permit_type': x['type'], 'status': x['status'],
            'issue_year_from_number': y, 'number_format': fmt, 'dates_note': 'search rows carry no dates; year derived from the permit number',
            'address': x['address'], 'esuite_detail_id': x['detail_id'], 'target_pin': r['pin'], 'target_address': r['address'],
            'target_segment': s, 'target_year_built': r['year_built'], 'link_basis': 'eSuite search by the target site address (autocomplete-resolved)',
            'new_vs_track_b_harvest': new, 'source': 'Town of Apex eSuite Public Search',
            'request': {'method': 'GET', 'url': r['url'], 'fetched_at': rc.get('fetched_at'), 'status': rc.get('status'), 'bytes': rc.get('bytes'),
                        'sha256': rc.get('sha256'), 'raw_page': f"{D.name}/pages/{r['receipt_n']:05d}.html.gz"}}) + '\n')
stats = {'segments': {k: dict(v) for k, v in seg.items()}, 'distinct_permits': len(allnums), 'distinct_new_permits': len(newnums),
         'target_properties_with_new_permit': len(props_new), 'new_permits_by_year': dict(sorted((str(k), v) for k, v in years.items())),
         'new_permits_by_type': dict(types.most_common())}
json.dump(stats, open(D / 'stats.json', 'w'), indent=1); print(json.dumps(stats, indent=1))
