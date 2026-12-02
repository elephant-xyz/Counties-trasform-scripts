#!/usr/bin/env python3
import os
"""Apex eSuite Public Search: ADDRESS lookups for a sample of target buildings (pilot, not a re-harvest).
Reuses track-b/scripts/apex-esuite.py Client read-only (1 req / 2 s, stops on 403/429/CAPTCHA/login, never opens detail pages).
Query: serviceAddress='<house number> <street name>' (no street type), permitNumber='', permitType=-1 (all types).
Usage: esuite-address-pilot.py <sample.csv> <out-dir>"""
import csv, json, re, sys, importlib.util, urllib.parse
from pathlib import Path
spec = importlib.util.spec_from_file_location('es', os.environ['WAKE_WORK_DIR'] + '/track-b/scripts/apex-esuite.py')
es = importlib.util.module_from_spec(spec); spec.loader.exec_module(es)
sample, out = sys.argv[1], Path(sys.argv[2]); out.mkdir(parents=True, exist_ok=True)
done = set()
if (out / 'results.ndjson').exists():
    done = {json.loads(l)['pin'] + '|' + json.loads(l)['address'] for l in open(out / 'results.ndjson')}
c = es.Client(out); res = open(out / 'results.ndjson', 'a')
import time, urllib.request, hashlib
def ac(prefix):
    """ASP.NET page method behind the Service Address box (same public search page); paced with the Client, receipt logged."""
    w = c.last + c.gap - time.time()
    if w > 0: time.sleep(w)
    url = es.BASE + '/DoAddressAutoComplete'; body = json.dumps({'prefixText': prefix, 'count': 20}).encode()
    t = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())
    req = urllib.request.Request(url, data=body, headers={'User-Agent': es.UA, 'Content-Type': 'application/json; charset=utf-8'})
    rr = c.op.open(req, timeout=60); b = rr.read(); c.last = time.time(); c.n += 1
    c.rec.write(json.dumps({'n': c.n, 'url': url, 'method': 'POST', 'request_body': body.decode(), 'fetched_at': t, 'status': rr.status, 'bytes': len(b), 'sha256': hashlib.sha256(b).hexdigest(), 'body': b.decode('utf-8', 'replace')}) + '\n'); c.rec.flush()
    if rr.status != 200: raise es.Stop(f'HTTP {rr.status}')
    return json.loads(b).get('d') or []
TYPES = r'\b(DR|ST|RD|LN|CT|CIR|WAY|PL|AVE|TRL|LOOP|PKWY|BLVD|TER|RUN|XING|PT|PATH|SQ|HWY|COVE|GLN|WALK|LNDG|RDG|VW|CV|TRCE|HL|HLS|BND|CRK|MNR)\b.*$'
for r in csv.DictReader(open(sample)):
    key = r['pin'] + '|' + r['address']
    if key in done: continue
    a = r['address'].split(',')[0].upper()
    q = re.sub(r'\s+', ' ', re.sub(TYPES, '', a)).strip()
    try:
        comps = ac(q)
    except Exception as e:
        print('STOP (autocomplete):', e); sys.exit(3)
    street = a.split(',')[0].strip()
    pick = [x for x in comps if x.split('\r\n')[0].strip().upper() == street]
    if not pick:
        rec = {'pin': r['pin'], 'address': r['address'], 'segment': r['segment'], 'year_built': r['year_built'], 'query': q,
               'autocomplete': comps, 'resolved': None, 'found': None, 'rows_shown': 0, 'exact_rows': []}
        res.write(json.dumps(rec) + '\n'); res.flush(); print(r['segment'], r['year_built'], q, 'NO-ADDRESS', comps[:3], flush=True); continue
    u = es.BASE + '?' + urllib.parse.urlencode({'permitNumber': '', 'permitType': -1, 'serviceAddress': pick[0]})
    try:
        s = c.get(u); p = c.parse(s)
        rows = {x['number']: x for x in p['rows']}
        if p['found'] and len(rows) < p['found']:  # same 50-rows-per-page postback the harvester uses
            f = c.form(s); f['__EVENTTARGET'] = 'ctl00$ctl00$Content$DefaultContent$ddlNoOFRows'; f['__EVENTARGUMENT'] = ''
            f['ctl00$ctl00$Content$DefaultContent$ddlNoOFRows'] = '50'
            s2 = c.get(u, urllib.parse.urlencode(f).encode())
            for x in c.parse(s2)['rows']: rows[x['number']] = x
    except es.Stop as e:
        print('STOP:', e); sys.exit(3)
    rows = list(rows.values()); num = a.split()[0]
    exact = [x for x in rows if x['address'] and x['address'].upper().startswith(num + ' ') and q.split(' ', 1)[-1] in x['address'].upper()]
    rec = {'pin': r['pin'], 'address': r['address'], 'segment': r['segment'], 'year_built': r['year_built'], 'query': q, 'url': u,
           'autocomplete': comps, 'resolved': pick[0], 'found': p['found'], 'rows_shown': len(rows), 'exact_rows': exact, 'receipt_n': c.n}
    res.write(json.dumps(rec) + '\n'); res.flush()
    print(r['segment'], r['year_built'], q, 'found', p['found'], 'exact', len(exact), [x['number'] for x in exact][:5], flush=True)
