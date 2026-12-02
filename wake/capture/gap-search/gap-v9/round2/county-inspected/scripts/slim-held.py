#!/usr/bin/env python3
import os
"""Read-only: slim every county permit row we already hold (EnerGov portal runs + Wake County BuildingPermits layer)
into work/held-county.ndjson (one line per raw row; no dedupe here). Inputs are never modified."""
import json, gzip, sys
from pathlib import Path
W = Path(os.environ['WAKE_WORK_DIR']) / '.'; E = W / 'track-b/energov'
OUT = W / 'track-e/gap-v9/round2/county-inspected/work/held-county.ndjson'
files = [E / 'streets-run/permits.ndjson'] + sorted(E.glob('browser-run/*.ndjson')) + [E / 'ec2-run/permits.ndjson', E / 'ec2-run2/streets-run/permits.ndjson', E / 'full-run/rows-with-query.ndjson']
n = 0
with open(OUT, 'w') as o:
    for fp in files:
        if not fp.exists(): continue
        for l in open(fp):
            r = json.loads(l); a = r.get('Address') or {}
            o.write(json.dumps({'src': 'portal', 'file': str(fp.relative_to(W)), 'number': (r.get('CaseNumber') or '').strip(),
                'case_type': (r.get('CaseType') or '').strip(), 'status': (r.get('CaseStatus') or '').strip(),
                'applied': r.get('ApplyDate'), 'issued': r.get('IssueDate'), 'finaled': r.get('FinalDate'),
                'pin': (r.get('MainParcel') or '').strip(), 'addr': ' '.join((r.get('AddressDisplay') or a.get('FullAddress') or '').split()),
                'unit': (a.get('UnitOrSuite') or '').strip(), 'zip': (a.get('PostalCode') or '')[:5], 'case_id': r.get('CaseId'),
                'query': r.get('_query') or {'Keyword': r.get('street'), 'ExactMatch': True, 'SearchModule': 1, 'FilterModule': 2, 'PageSize': 1000}}) + '\n'); n += 1
    for l in gzip.open(W / 'track-b/src/wake-county/rows.ndjson.gz', 'rt'):
        x = json.loads(l); a = x['attributes']
        o.write(json.dumps({'src': 'layer', 'file': 'track-b/src/wake-county/rows.ndjson.gz', 'number': (a.get('PERMIT_NUMBER') or '').strip(),
            'case_type': (a.get('PERMIT_TYPE') or '').strip(), 'status': (a.get('PERMIT_STATUS') or '').strip(),
            'applied': a.get('APPLICATION_DATE'), 'issued': a.get('ISSUE_DATE'), 'finaled': a.get('FINALED_DATE'),
            'pin': (a.get('PIN') or '').strip(), 'addr': ' '.join((a.get('MAILING_ADDRESS') or '').split()), 'unit': '',
            'zip': str(a.get('MAILING_POSTAL_CODE') or '')[:5], 'x': a.get('X'), 'y': a.get('Y'), 'objectid': a.get('OBJECTID'),
            'case_id': a.get('PMPERMITID'), 'request_url': x.get('request_url')}) + '\n'); n += 1
print(n, OUT)
