#!/usr/bin/env python3
import os
"""Re-parse the saved Wake Forest eSuite harvest pages (read-only, track-b) and list search rows whose detail_id is not in
rows.ndjson (the harvest kept one row per permit NUMBER, so a second permit type under the same number was dropped).
Output: permits-esuite-reparse.ndjson (one row per extra permit, with the receipt of the page it came from)."""
import gzip, json, importlib.util, sys
from pathlib import Path
H = Path(os.environ['WAKE_WORK_DIR']) / './track-b/wakeforest/harvest'
spec = importlib.util.spec_from_file_location('es', Path(__file__).resolve().parent / 'apex-esuite.py'); es = importlib.util.module_from_spec(spec); spec.loader.exec_module(es)
kept = {json.loads(l)['detail_id'] for l in open(H / 'rows.ndjson')}
rec = {}
for l in open(H / 'receipts.ndjson'):
    r = json.loads(l)
    if 'sha256' in r: rec[r['n']] = r
extra = {}; pages = 0
for n, r in sorted(rec.items()):
    p = H / 'pages' / f'{n:05d}.html.gz'
    if not p.exists(): continue
    pages += 1
    for x in es.Client.parse(gzip.open(p).read().decode('utf-8', 'replace'))['rows']:
        if x['detail_id'] and x['detail_id'] not in kept and x['detail_id'] not in extra:
            extra[x['detail_id']] = {'source': 'Town of Wake Forest eSuite Public Search (search row)', 'number': x['number'], 'type': x['type'], 'status': x['status'],
                'issue_date': None, 'year_in_number': (x['number'] or '')[:4], 'address': x['address'], 'pin': None, 'lat': None, 'lon': None, 'detail_id': x['detail_id'],
                'request': {'method': r.get('method', 'GET'), 'url': r['url']}, 'receipt': {k: r[k] for k in ('fetched_at', 'status', 'bytes', 'sha256')},
                'raw_file': str(p), 'note': 'recovered from saved harvest page; dropped by number-level dedupe'}
with open(Path(__file__).resolve().parent.parent / 'permits-esuite-reparse.ndjson', 'w') as f:
    for v in extra.values(): f.write(json.dumps(v) + '\n')
print(json.dumps({'pages': pages, 'kept_rows': len(kept), 'extra_rows': len(extra)}))
