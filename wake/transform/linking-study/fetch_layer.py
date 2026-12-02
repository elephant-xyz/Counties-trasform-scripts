# Polite paged ArcGIS query: fetch_layer.py <layer_url> <where> <outFields> <outdir> [returnGeometry=true]
import sys, json, time, hashlib, urllib.parse, urllib.request, gzip, os, datetime
url, where, fields, out = sys.argv[1:5]; geom = (sys.argv[5] if len(sys.argv) > 5 else 'true'); OIDF = sys.argv[6] if len(sys.argv) > 6 else 'OBJECTID'
os.makedirs(out, exist_ok=True); rec = open(f'{out}/receipts.ndjson', 'a')
last = -1; page = 0
while True:
    q = {'where': f'({where}) AND {OIDF}>{last}', 'outFields': fields, 'returnGeometry': geom, 'outSR': '4326',
         'orderByFields': OIDF, 'resultRecordCount': '2000', 'f': 'json'}
    u = f'{url}/query?' + urllib.parse.urlencode(q)
    for attempt in range(3):
        try:
            t0 = datetime.datetime.now(datetime.UTC).strftime('%Y-%m-%dT%H:%M:%SZ')
            r = urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0 (compatible; open-data-sizing)'}), timeout=120)
            b = r.read(); st = r.status; break
        except Exception as e:
            print('retry', e, file=sys.stderr); time.sleep(15 * (2 ** attempt))
    else: sys.exit('gave up')
    d = json.loads(b)
    if 'error' in d: sys.exit(json.dumps(d['error']))
    feats = d.get('features', [])
    open(f'{out}/{page:05d}.json.gz', 'wb').write(gzip.compress(b))
    rec.write(json.dumps({'page': page, 'url': u, 'fetched_at': t0, 'status': st, 'bytes': len(b), 'sha256': hashlib.sha256(b).hexdigest(), 'rows': len(feats)}) + '\n'); rec.flush()
    if not feats: break
    last = max(f['attributes'][OIDF] for f in feats); page += 1
    if not d.get('exceededTransferLimit') and len(feats) < 2000: break
    time.sleep(1.5)
print('pages', page + 1)
