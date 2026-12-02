#!/usr/bin/env python3
"""Read-only: compact the saved EnerGov search pages (no requests) into one row per distinct CaseNumber.
Usage: extract-portal.py <full-run dir> <out.ndjson.gz> <api url>
Keeps: number, case type/workclass/status, dates, address parts, MainParcel, description (first 160 chars), page n, query body."""
import gzip, json, sys
from pathlib import Path
F, OUT, API = Path(sys.argv[1]), sys.argv[2], sys.argv[3]
seen = set(); n_pages = n_rows = 0
with gzip.open(OUT, 'wt') as out:
    for l in open(F / 'client/receipts.ndjson'):
        r = json.loads(l)
        if r['status'] != 200 or r['path'] != '/api/energov/search/search': continue
        p = F / 'client/pages' / f"{r['n']:06d}.json.gz"
        if not p.exists(): continue
        d = json.loads(gzip.decompress(p.read_bytes())); n_pages += 1
        for x in (d.get('Result') or {}).get('EntityResults') or []:
            n = (x.get('CaseNumber') or '').strip(); n_rows += 1
            if not n or n in seen: continue
            seen.add(n); A = x.get('Address') or {}
            out.write(json.dumps({'n': n, 'type': x.get('CaseType'), 'wc': x.get('CaseWorkclass'), 'st': x.get('CaseStatus'),
                'apply': x.get('ApplyDate'), 'issue': x.get('IssueDate'), 'final': x.get('FinalDate'), 'pin': x.get('MainParcel'),
                'disp': x.get('AddressDisplay'), 'a1': A.get('AddressLine1'), 'a2': A.get('AddressLine2'), 'a3': A.get('AddressLine3'),
                'pre': A.get('PreDirection'), 'sfx': A.get('StreetTypeName'), 'post': A.get('PostDirection'), 'unit': A.get('UnitOrSuite'),
                'city': A.get('City'), 'zip': A.get('PostalCode'), 'full': A.get('FullAddress'), 'proj': x.get('ProjectName'),
                'desc': (x.get('Description') or '')[:160], 'page': r['n'], 'q': r['body'], 'api': API, 'case_id': x.get('CaseId')}) + '\n')
print(json.dumps({'pages': n_pages, 'rows': n_rows, 'distinct': len(seen)}))
