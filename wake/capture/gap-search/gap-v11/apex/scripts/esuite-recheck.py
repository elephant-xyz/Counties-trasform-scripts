#!/usr/bin/env python3
import os
"""Recheck, in Apex eSuite, the gap addresses whose v9 autocomplete returned nothing (never actually searched).
Shorter autocomplete prefix (<number> <first street word>); an address is searched only if autocomplete returns that exact
number + street. Same Client as track-b/scripts/apex-esuite.py (1 req / 2 s, one client, stops on 403/429/CAPTCHA/login).
robots.txt: 404 (checked 2026-11-29, esuite-recheck/robots.txt). Output: esuite-recheck/{results.ndjson,receipts.ndjson,pages/}"""
import json, re, sys, time, hashlib, urllib.request, urllib.parse, importlib.util
from pathlib import Path
spec = importlib.util.spec_from_file_location('es', str(Path(os.environ['WAKE_WORK_DIR']) / './track-b/scripts/apex-esuite.py'))
es = importlib.util.module_from_spec(spec); spec.loader.exec_module(es)
out = Path(__file__).resolve().parent.parent / 'esuite-recheck'; c = es.Client(out); res = open(out / 'results.ndjson', 'a')
def ac(prefix):
    w = c.last + c.gap - time.time()
    if w > 0: time.sleep(w)
    url = es.BASE + '/DoAddressAutoComplete'; body = json.dumps({'prefixText': prefix, 'count': 20}).encode()
    t = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())
    req = urllib.request.Request(url, data=body, headers={'User-Agent': es.UA, 'Content-Type': 'application/json; charset=utf-8'})
    try: rr = c.op.open(req, timeout=60); b = rr.read(); code = rr.status
    except urllib.error.HTTPError as e: b = e.read(); code = e.code
    c.last = time.time(); c.n += 1
    c.rec.write(json.dumps({'n': c.n, 'url': url, 'method': 'POST', 'request_body': body.decode(), 'fetched_at': t, 'status': code, 'bytes': len(b), 'sha256': hashlib.sha256(b).hexdigest(), 'body': b.decode('utf-8', 'replace')}) + '\n'); c.rec.flush()
    if code != 200: raise es.Stop(f'HTTP {code}')
    return json.loads(b).get('d') or []
TARGETS = json.load(open(sys.argv[1]))  # [{pin, address, prefixes:[...]}]
for t in TARGETS:
    street = t['address'].split(',')[0].strip().upper(); rec = {'pin': t['pin'], 'address': t['address'], 'tries': []}
    pick = None
    try:
        for p in t['prefixes']:
            comps = ac(p); rec['tries'].append({'prefix': p, 'autocomplete': comps, 'receipt_n': c.n})
            m = [x for x in comps if x.split('\r\n')[0].strip().upper() in (street, re.sub(r' LH$', '', street))]
            if m: pick = m[0]; break
        if pick:
            u = es.BASE + '?' + urllib.parse.urlencode({'permitNumber': '', 'permitType': -1, 'serviceAddress': pick})
            s = c.get(u); p_ = c.parse(s); rec.update({'resolved': pick, 'url': u, 'found': p_['found'], 'rows': p_['rows'], 'receipt_n': c.n})
    except es.Stop as e:
        rec['stop'] = str(e); res.write(json.dumps(rec) + '\n'); print('STOP', e); sys.exit(3)
    res.write(json.dumps(rec) + '\n'); res.flush(); print(street, '->', pick, rec.get('found'), [x['tries'] if False else len(x['autocomplete']) for x in rec['tries']], flush=True)
