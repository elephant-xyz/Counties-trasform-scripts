"""POST an ArcGIS query, save body + receipt. usage: arcgis-post.py <layer_url> <out_json> <receipts> key=value ...
Paced by caller; sleeps 2.2 s before the request. Exits 3 on 401/403/429."""
import sys, json, time, hashlib, urllib.request, urllib.parse, urllib.error
layer, out, recf = sys.argv[1:4]
params = dict(a.split('=', 1) for a in sys.argv[4:]); params.setdefault('f', 'json')
data = urllib.parse.urlencode(params).encode()
time.sleep(2.2)
t = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())
req = urllib.request.Request(layer + '/query', data=data, headers={'User-Agent': 'Mozilla/5.0 (research; public open data)', 'Content-Type': 'application/x-www-form-urlencoded'})
try:
    with urllib.request.urlopen(req, timeout=120) as r: body, st = r.read(), r.status
except urllib.error.HTTPError as e:
    body, st = e.read(), e.code
open(out, 'wb').write(body)
open(recf, 'a').write(json.dumps({'url': layer + '/query', 'method': 'POST', 'body': data.decode(), 'time': t, 'status': st, 'bytes': len(body), 'sha256': hashlib.sha256(body).hexdigest(), 'file': out}) + '\n')
if st in (401, 403, 429): sys.exit(3)
d = json.loads(body); print(st, len(d.get('features', [])), d.get('error'), d.get('exceededTransferLimit'))
