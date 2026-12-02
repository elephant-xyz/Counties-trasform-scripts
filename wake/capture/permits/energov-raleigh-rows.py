#!/usr/bin/env python3
"""County portal full search -> rows with the exact request that returned each (from the saved pages + receipts).
Input: energov-raleigh/full-run/client/{receipts.ndjson,pages/NNNNNN.json.gz} (status 200 search pages only).
Output: energov-raleigh/full-run/rows-with-query.ndjson (one line per result row, with _query = the search body fields that
select it: Keyword, ExactMatch false, SearchModule 1, FilterModule 2, PageNumber, PageSize 1000)."""
import gzip, json
from pathlib import Path
F = Path(__file__).resolve().parent.parent / 'energov-raleigh/full-run'
n_pages = n_rows = 0
with open(F / 'rows-with-query.ndjson', 'w') as out:
    for l in open(F / 'client/receipts.ndjson'):
        r = json.loads(l)
        if r['status'] != 200 or r['path'] != '/api/energov/search/search': continue
        b = r['body'] or {}
        d = json.loads(gzip.decompress((F / 'client/pages' / f"{r['n']:06d}.json.gz").read_bytes()))
        q = {'Keyword': b.get('Keyword'), 'ExactMatch': False, 'SearchModule': 1, 'FilterModule': 2, 'PageNumber': b.get('PageNumber'), 'PageSize': 1000}
        n_pages += 1
        for x in (d.get('Result') or {}).get('EntityResults') or []:
            out.write(json.dumps({**x, '_query': q, '_page': r['n'], '_fetched_at': r['fetched_at']}) + '\n'); n_rows += 1
print('pages', n_pages, 'rows', n_rows)
