#!/usr/bin/env python3
import os
"""Offline. Adds the citable source request (and raw row fields) to each line of candidates.ndjson, in place.
County / Raleigh portal: the saved search page body that returned the row (POST search API + JSON body).
WellSeptic / AgWells: round-2 candidate row (its source_http_request) or a per-OBJECTID layer query."""
import json, gzip
from pathlib import Path
W = Path(os.environ['WAKE_WORK_DIR']) / '.'; O = W / 'track-e/gap-v11/county-inspected'; R2 = W / 'track-e/gap-v9/round2/county-inspected'
C = [json.loads(l) for l in open(O / 'candidates.ndjson')]
need = {c['permit_number'] for c in C}
req = {}
for f in (W / 'track-e/gap-v11/raleigh/work/county-portal.ndjson.gz', W / 'track-e/gap-v11/raleigh/work/raleigh-portal.ndjson.gz'):
    for l in gzip.open(f, 'rt'):
        x = json.loads(l)
        if x['n'] in need and x['n'] not in req:
            q = dict(x['q']); q.setdefault('SearchModule', 1); q.setdefault('FilterModule', 2); q.setdefault('PageSize', 1000)
            req[x['n']] = {'source_http_request': {'method': 'POST', 'url': x['api'], 'headers': {'content-type': 'application/json'}, 'json': q},
                           'raw': {k: x.get(k) for k in ('type', 'wc', 'st', 'apply', 'issue', 'final', 'pin', 'full', 'unit', 'case_id')}}
for l in gzip.open(R2 / 'work/held-county.ndjson.gz', 'rt'):
    x = json.loads(l)
    if x['number'] in need and x['number'] not in req:
        if x['src'] == 'portal':
            req[x['number']] = {'source_http_request': {'method': 'POST', 'url': 'https://wakecountync-energovpub.tylerhost.net/apps/selfservice/api/energov/search/search', 'headers': {'content-type': 'application/json'}, 'json': x['query']},
                                'raw': {k: x.get(k) for k in ('case_type', 'status', 'applied', 'issued', 'finaled', 'pin', 'addr', 'case_id')}}
        else:
            req[x['number']] = {'source_http_request': {'method': 'GET', 'url': x.get('request_url')}, 'raw': {k: x.get(k) for k in ('case_type', 'status', 'issued', 'pin', 'addr', 'objectid', 'x', 'y')}}
for l in open(R2 / 'link-candidates.ndjson'):
    o = json.loads(l)
    if o['permit_number'] in need and o['permit_number'] not in req and isinstance(o.get('permit'), dict):
        req[o['permit_number']] = {'source_http_request': o['permit'].get('source_http_request'), 'raw': {k: v for k, v in o['permit'].items() if k != 'source_http_request'}}
for name, d, numf in (('wellseptic_wells', 'wake-wellseptic-wells', 'PERMITNUM'), ('agwells', 'wake-agwells', 'PERMITNUM')):
    base = {'wellseptic_wells': 'https://services1.arcgis.com/a7CWfuGP5ZnLYE7I/arcgis/rest/services/WellSeptic/FeatureServer/1/query',
            'agwells': 'https://services1.arcgis.com/a7CWfuGP5ZnLYE7I/arcgis/rest/services/AgWells/FeatureServer/0/query'}[name]
    for l in open(R2 / 'sources' / d / 'features.ndjson'):
        f = json.loads(l); a = f['attributes']; n = (a.get(numf) or '').strip()
        if n in need and n not in req:
            req[n] = {'source_http_request': {'method': 'GET', 'url': base, 'multiValueQueryString': {'where': [f"OBJECTID={a['OBJECTID']}"], 'outFields': ['*'], 'f': ['json']}},
                      'raw': {**{k: a.get(k) for k in ('OBJECTID', 'PIN_NUM', numf, 'SOURCE', 'STATUS')}, 'geometry': f.get('geometry')}}
miss = 0
with open(O / 'candidates.ndjson', 'w') as fo:
    for c in C:
        r = req.get(c['permit_number']); c.update(r or {}); miss += r is None
        fo.write(json.dumps(c) + '\n')
print('candidates', len(C), 'without request', miss)
