#!/usr/bin/env python3
import os
"""D29 for Apex: re-parse the SAVED Apex eSuite number-slice harvest pages (track-b/apex/harvest, read-only; no requests) and list
search rows whose detail_id is not in rows.ndjson (the harvester kept one row per permit number).
Output: work/permits-esuite-reparse.ndjson."""
import gzip, json, importlib.util
from pathlib import Path
ROOT = Path(os.environ['WAKE_WORK_DIR']) / '.'; H = ROOT / 'track-b/apex/harvest'; OUT = Path(__file__).resolve().parent.parent / 'work'
spec = importlib.util.spec_from_file_location('es', ROOT / 'track-b/scripts/apex-esuite.py'); es = importlib.util.module_from_spec(spec); spec.loader.exec_module(es)
kept = {json.loads(l)['detail_id'] for l in open(H / 'rows.ndjson')}
rec = {}
for l in open(H / 'receipts.ndjson'):
    r = json.loads(l)
    if 'sha256' in r and 'n' in r: rec[r['n']] = r
extra = {}; pages = 0; rows = 0
for n, r in sorted(rec.items()):
    p = H / 'pages' / f'{n:05d}.html.gz'
    if not p.exists(): continue
    pages += 1
    for x in es.Client.parse(gzip.open(p).read().decode('utf-8', 'replace'))['rows']:
        rows += 1
        if x['detail_id'] and x['detail_id'] not in kept and x['detail_id'] not in extra:
            extra[x['detail_id']] = {'source': 'Town of Apex eSuite Public Search (search row)', 'number': x['number'], 'type': x['type'], 'status': x['status'],
                'address': x['address'], 'detail_id': x['detail_id'], 'request': {'method': r.get('method', 'GET'), 'url': r['url']},
                'receipt': {k: r.get(k) for k in ('fetched_at', 'status', 'bytes', 'sha256')}, 'raw_file': str(p.relative_to(ROOT)),
                'note': 'recovered from saved harvest page; dropped by number-level dedupe (D29)'}
with open(OUT / 'permits-esuite-reparse.ndjson', 'w') as f:
    for v in extra.values(): f.write(json.dumps(v) + '\n')
print(json.dumps({'receipts': len(rec), 'pages': pages, 'rows_parsed': rows, 'kept_rows': len(kept), 'extra_rows': len(extra)}))
