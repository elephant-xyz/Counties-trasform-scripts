#!/usr/bin/env python3
"""Harvest an ArcGIS FeatureServer layer by OBJECTID paging (one client, paced by fetch.py).
Usage: arcgis-harvest.py <layer-url> <out-dir> [--page 1000] [--where SQL] [--fields *] [--oids file]
Writes <out-dir>/raw/NNNNN.json, receipts.ndjson, records.ndjson (attributes + geometry + request url + raw file).
--oids: newline list of OBJECTIDs; fetched in chunks with objectIds= instead of paging."""
import sys, json, subprocess, urllib.parse
from pathlib import Path
HERE = Path(__file__).resolve().parent
url, out = sys.argv[1], Path(sys.argv[2])
a = sys.argv
page = int(a[a.index('--page') + 1]) if '--page' in a else 1000
where0 = a[a.index('--where') + 1] if '--where' in a else '1=1'
fields = a[a.index('--fields') + 1] if '--fields' in a else '*'
oidf = a[a.index('--oids') + 1] if '--oids' in a else None
(out / 'raw').mkdir(parents=True, exist_ok=True)
recf = open(out / 'records.ndjson', 'a')
done = sorted(int(p.stem) for p in (out / 'raw').glob('*.json'))
n = (done[-1] + 1) if done else 0

def get(q, i):
    post = 'objectIds' in q
    u = url + '/query' + ('' if post else '?' + urllib.parse.urlencode(q))
    f = out / 'raw' / f'{i:05d}.json'
    r = subprocess.run([sys.executable, '-I', str(HERE / 'fetch.py'), str(f), u, '--receipts', str(out / 'receipts.ndjson')] + (['--data', urllib.parse.urlencode(q)] if post else []), capture_output=True, text=True)
    if r.returncode != 0: print(r.stdout, r.stderr); sys.exit(3)
    d = json.loads(f.read_bytes())
    if 'error' in d: print('arcgis error', d); sys.exit(4)
    for ft in d.get('features', []): recf.write(json.dumps({'attributes': ft['attributes'], 'geometry': ft.get('geometry'), 'request_url': u, **({'request_body': urllib.parse.urlencode(q)} if post else {}), 'raw_file': str(f)}) + '\n')
    recf.flush(); return d

base = {'outFields': fields, 'returnGeometry': 'true', 'outSR': '4326', 'f': 'json'}
if oidf:
    oids = [l.strip() for l in open(oidf) if l.strip()]
    for i in range(n * page, len(oids), page):
        d = get({**base, 'objectIds': ','.join(oids[i:i + page])}, i // page); print(i // page, len(d.get('features', [])), flush=True)
else:
    last = -1
    if done:
        d = json.loads((out / 'raw' / f'{done[-1]:05d}.json').read_bytes()); last = max(f['attributes']['OBJECTID'] for f in d['features'])
    while True:
        d = get({**base, 'where': f'({where0}) AND OBJECTID>{last}', 'orderByFields': 'OBJECTID', 'resultRecordCount': page}, n)
        fs = d.get('features', []); print(n, len(fs), flush=True)
        if not fs: break
        last = max(f['attributes']['OBJECTID'] for f in fs); n += 1
