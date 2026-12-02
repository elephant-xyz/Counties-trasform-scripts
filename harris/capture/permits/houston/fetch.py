#!/usr/bin/env python3
"""Fetch URLs one at a time (>= --delay s apart, honest UA) into an out dir with per-file receipts
(url, fetched_at, http_status, bytes, sha256, content_type). Resumable (skips files with a 200 receipt).
Usage: houston-fetch.py <out-dir> <list.tsv: url<TAB>filename> [--delay 1.5]"""
import sys, os, time, json, hashlib, urllib.request, urllib.error, datetime
UA = 'county-permit-research/1.0 (public-records research; one request at a time)'
out, lst = sys.argv[1], sys.argv[2]
delay = float(sys.argv[sys.argv.index('--delay') + 1]) if '--delay' in sys.argv else 1.5
os.makedirs(out, exist_ok=True)
for line in open(lst):
    if not line.strip(): continue
    url, name = line.rstrip('\n').split('\t')[:2]
    p = os.path.join(out, name); rp = p + '.receipt.json'
    if os.path.exists(rp) and json.load(open(rp)).get('http_status') == 200: continue
    st, body, ct = None, b'', None
    for a in range(4):
        time.sleep(delay)
        try:
            r = urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA}), timeout=180)
            st, body, ct = r.status, r.read(), r.headers.get('Content-Type')
        except urllib.error.HTTPError as e: st, body, ct = e.code, e.read(), e.headers.get('Content-Type')
        except Exception as e: st = str(e)
        if st == 200 or st == 404: break
        time.sleep(10 * 2 ** a)
    rec = {'url': url, 'fetched_at': datetime.datetime.now(datetime.timezone.utc).isoformat(), 'http_status': st, 'content_type': ct,
           'bytes': len(body), 'sha256': hashlib.sha256(body).hexdigest(), 'user_agent': UA}
    if st == 200: open(p, 'wb').write(body)
    json.dump(rec, open(rp, 'w'), indent=1)
    print(st, len(body), name, flush=True)
