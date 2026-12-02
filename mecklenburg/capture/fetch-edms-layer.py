# One public ArcGIS layer from the county GWS server (edmsgis), objectid pages of 2000, raw bodies with URL, time, status,
# bytes and sha256 in a manifest. One request at a time, 1.5 s apart; stops on any non-200, non-JSON or error body (no retries).
import sys, json, gzip, hashlib, time, urllib.request, urllib.parse, os, datetime
svc, out = sys.argv[1], sys.argv[2]; BASE = 'https://edmsgis.mecklenburgcountync.gov/server/rest/services/' + svc
UA = {'user-agent': 'Mozilla/5.0 (compatible; public-data-research)'}
def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120) as r: b = r.read(); st = r.status
    if st != 200 or not b.lstrip().startswith(b'{'): raise SystemExit(f'STOP HTTP {st} non-JSON {url}')
    j = json.loads(b)
    if 'error' in j: raise SystemExit(f"STOP error body {j['error']} {url}")
    return b, j
os.makedirs(out + '/pages', exist_ok=True); meta = get(BASE + '?f=json')[1]; oid = meta.get('objectIdField') or 'OBJECTID'
json.dump(meta, open(out + '/layer.json', 'w'))
cnt = get(BASE + '/query?' + urllib.parse.urlencode({'where': '1=1', 'returnCountOnly': 'true', 'f': 'json'}))[1]['count']
st = get(BASE + '/query?' + urllib.parse.urlencode({'where': '1=1', 'outStatistics': json.dumps([{'statisticType': 'max', 'onStatisticField': oid, 'outStatisticFieldName': 'hi'}]), 'f': 'json'}))[1]
hi = st['features'][0]['attributes']['hi']; man = open(out + '/manifest.ndjson', 'w'); rows = 0
for i, lo in enumerate(range(0, hi + 1, 2000)):
    q = {'where': f'{oid} >= {lo} AND {oid} < {lo + 2000}', 'outFields': '*', 'returnGeometry': 'false', 'orderByFields': oid, 'f': 'json'}
    url = BASE + '/query?' + urllib.parse.urlencode(q); b, j = get(url); time.sleep(1.5)
    if j.get('exceededTransferLimit'): raise SystemExit('STOP truncated page ' + url)
    gzip.open(f'{out}/pages/{i:05d}.json.gz', 'wb').write(b); rows += len(j['features'])
    man.write(json.dumps({'page': f'{i:05d}', 'url': url, 'time': datetime.datetime.utcnow().isoformat() + 'Z', 'status': 200, 'bytes': len(b), 'sha256': hashlib.sha256(b).hexdigest(), 'rows': len(j['features'])}) + '\n')
print(json.dumps({'layer': svc, 'count': cnt, 'captured_rows': rows, 'complete': rows == cnt, 'fields': [f['name'] for f in meta.get('fields', [])]}))
