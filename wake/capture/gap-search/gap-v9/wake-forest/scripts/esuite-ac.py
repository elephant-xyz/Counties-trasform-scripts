#!/usr/bin/env python3
"""eSuite address autocomplete (public search page method), 1 request / 2 s, raw + receipt. Usage: esuite-ac.py <out> <prefix>..."""
import json, sys, time, hashlib, gzip, urllib.request
from pathlib import Path
U = 'https://eutil.wakeforestnc.gov/eSuite.Permits/AdvancedSearchPage/AdvancedSearch.aspx/DoAddressAutoComplete'
UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
out = Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True); rec = open(out / 'receipts.ndjson', 'a'); res = open(out / 'ac.ndjson', 'a')
for q in sys.argv[2:]:
    body = json.dumps({'prefixText': q, 'count': 20}).encode()
    t = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())
    req = urllib.request.Request(U, data=body, headers={'User-Agent': UA, 'Content-Type': 'application/json; charset=utf-8', 'Accept': 'application/json'})
    try:
        r = urllib.request.urlopen(req, timeout=60); b = r.read(); code = r.status
    except urllib.error.HTTPError as e:
        b = e.read(); code = e.code
    sha = hashlib.sha256(b).hexdigest(); fn = out / f'ac-{sha[:12]}.json.gz'; fn.write_bytes(gzip.compress(b))
    rec.write(json.dumps({'url': U, 'method': 'POST', 'body': body.decode(), 'fetched_at': t, 'status': code, 'bytes': len(b), 'sha256': sha, 'file': fn.name}) + '\n'); rec.flush()
    print(q, code, b[:400])
    if code in (401, 403, 429): sys.exit(3)
    res.write(json.dumps({'q': q, 'status': code, 'resp': b.decode('utf-8', 'replace')}) + '\n'); res.flush()
    time.sleep(2.2)
