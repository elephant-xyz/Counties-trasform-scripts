#!/usr/bin/env python3
"""Polite fetcher: one request, per-host spacing (2 s, web.archive.org 6 s, or Crawl-delay),
raw bytes saved under raw/<host>/, receipt appended to receipts.ndjson.
Usage: fetch.py URL [label]   -> prints status, bytes, path"""
import sys, os, time, json, hashlib, urllib.request, urllib.error, urllib.parse, fcntl
BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STATE = os.path.join(BASE, 'scripts', '.hoststate'); os.makedirs(STATE, exist_ok=True)
UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36'
DELAY = {'web.archive.org': 6.0, 'www.apexnc.org': 10.0, 'apexnc.org': 10.0}
url = sys.argv[1]; label = sys.argv[2] if len(sys.argv) > 2 else ''
host = urllib.parse.urlparse(url).netloc
gap = float(os.environ.get('GAP', DELAY.get(host, 2.0)))
gap = max(gap, DELAY.get(host, 2.0))
lockf = open(os.path.join(STATE, host + '.lock'), 'a+')
fcntl.flock(lockf, fcntl.LOCK_EX)
tf = os.path.join(STATE, host + '.last')
last = float(open(tf).read()) if os.path.exists(tf) else 0
w = last + gap - time.time()
if w > 0: time.sleep(w)
t0 = time.time()
req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9'})
status = None; body = b''; final = url; err = None
try:
    with urllib.request.urlopen(req, timeout=60) as r:
        status = r.status; body = r.read(); final = r.geturl()
except urllib.error.HTTPError as e:
    status = e.code; body = e.read() if hasattr(e, 'read') else b''
except Exception as e:
    err = repr(e)
open(tf, 'w').write(str(time.time()))
fcntl.flock(lockf, fcntl.LOCK_UN)
sha = hashlib.sha256(body).hexdigest()
d = os.path.join(BASE, 'raw', host); os.makedirs(d, exist_ok=True)
p = os.path.join(d, sha[:16] + '.bin')
if body: open(p, 'wb').write(body)
rec = {'url': url, 'final_url': final, 'method': 'GET', 'fetched_at': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(t0)),
       'status': status, 'bytes': len(body), 'sha256': sha, 'path': os.path.relpath(p, BASE) if body else None,
       'elapsed_s': round(time.time() - t0, 2), 'label': label, 'error': err}
with open(os.path.join(BASE, 'receipts.ndjson'), 'a') as f: f.write(json.dumps(rec) + '\n')
print(status, len(body), rec['path'], err or '')
