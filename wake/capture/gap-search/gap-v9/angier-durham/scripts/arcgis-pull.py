"""Resumable ArcGIS FeatureServer layer pull. Saves raw pages + receipts and a parsed NDJSON.
usage: arcgis-pull.py <layer_url> <out_dir> [where] [page_size]
1 request / 2.2 s. Stops on 401/403/429."""
import json, sys, time, hashlib, urllib.request, urllib.parse, urllib.error, os, pathlib
layer, out = sys.argv[1], pathlib.Path(sys.argv[2])
where = sys.argv[3] if len(sys.argv) > 3 else '1=1'
ps = int(sys.argv[4]) if len(sys.argv) > 4 else 1000
GEO = {'geometry': os.environ['ENVELOPE'], 'geometryType': 'esriGeometryEnvelope', 'inSR': 4326, 'spatialRel': 'esriSpatialRelIntersects'} if os.environ.get('ENVELOPE') else {}
raw = out / 'raw'; raw.mkdir(parents=True, exist_ok=True)
rec = open(out / 'receipts.ndjson', 'a')
def get(params):
    url = layer + '/query?' + urllib.parse.urlencode(params)
    time.sleep(2.2)
    req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (research; public open data)'})
    t = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())
    try:
        with urllib.request.urlopen(req, timeout=120) as r: body, st = r.read(), r.status
    except urllib.error.HTTPError as e:
        rec.write(json.dumps({'url': url, 'time': t, 'status': e.code}) + '\n'); rec.flush()
        if e.code in (401, 403, 429): sys.exit(f'STOP {e.code}')
        raise
    rec.write(json.dumps({'url': url, 'time': t, 'status': st, 'bytes': len(body), 'sha256': hashlib.sha256(body).hexdigest()}) + '\n'); rec.flush()
    return url, body
meta_url, meta = get({'f': 'json', 'where': '1=2', 'outFields': '*'})
oid = None
m = json.loads(urllib.request.urlopen(urllib.request.Request(layer + '?f=json', headers={'User-Agent': 'Mozilla/5.0'}), timeout=60).read()); time.sleep(2.2)
(out / 'layer-meta.json').write_text(json.dumps(m, indent=1))
oid = m.get('objectIdField') or next(f['name'] for f in m['fields'] if f['type'] == 'esriFieldTypeOID')
_, cb = get({'where': where, 'returnCountOnly': 'true', 'f': 'json', **GEO}); total = json.loads(cb)['count']
print('total', total, flush=True)
nd = open(out / 'records.ndjson', 'a')
off = 0
while off < total:
    pf = raw / f'page-{off:08d}.json'
    if pf.exists(): off += ps; continue
    url, body = get({'where': where, 'outFields': '*', 'orderByFields': oid, 'resultOffset': off, 'resultRecordCount': ps, 'outSR': 4326, 'f': 'json', **GEO})
    d = json.loads(body)
    if 'error' in d: sys.exit('ERR ' + str(d['error']))
    pf.write_bytes(body)
    for f in d.get('features', []):
        a = dict(f['attributes'])
        for k, v in list(a.items()):
            if isinstance(v, int) and any(x in k.lower() for x in ('date', 'cod')) and v > 10**11:
                a[k] = time.strftime('%Y-%m-%d', time.gmtime(v / 1000))
        g = f.get('geometry') or {}
        nd.write(json.dumps({'attributes': a, 'geometry': g, 'source_layer': layer, 'request': url, 'raw_page': pf.name}) + '\n')
    nd.flush()
    print('page', off, len(d.get('features', [])), flush=True)
    if not d.get('features'): break
    if len(d['features']) < ps and off + len(d['features']) < total: sys.exit(f'short page at {off}: server max < page size; rerun with smaller page size')
    off += ps
print('done', flush=True)
