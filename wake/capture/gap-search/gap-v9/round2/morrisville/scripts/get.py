#!/usr/bin/env python3
"""Paced single-client GET with receipts.
usage: get.py <out-file-relative-to-raw> <url>
- one request per call; per-host minimum gap enforced via a state file (2.5 s; web.archive.org 6.5 s)
- robots.txt for the host must already be saved as raw/robots-<host>.txt (or the url is the robots.txt itself)
- writes raw/<out>, appends receipt to receipts.ndjson; exit 3 on 401/403/429 (caller must stop that host)
"""
import sys, os, time, json, hashlib, urllib.request, urllib.error
from urllib.parse import urlsplit
from pathlib import Path
BASE = Path(__file__).resolve().parent.parent
RAW = BASE / 'raw'; STATE = BASE / 'scripts' / '.last.json'
out, url = sys.argv[1], sys.argv[2]
host = urlsplit(url).netloc
gap = 6.5 if host == 'web.archive.org' else 2.5
if not url.endswith('/robots.txt') and not (RAW / f'robots-{host}.txt').exists() and host != 'web.archive.org' and host != 'www.arcgis.com':
    sys.exit(f'no robots.txt saved for {host}')
st = json.loads(STATE.read_text()) if STATE.exists() else {}
wait = st.get(host, 0) + gap - time.time()
if wait > 0: time.sleep(wait)
req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (research; public permit data)', 'Accept': '*/*'})
t0 = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())
try:
    r = urllib.request.urlopen(req, timeout=180); code = r.status; body = r.read(); ctype = r.headers.get('Content-Type')
except urllib.error.HTTPError as e:
    code = e.code; body = e.read() or b''; ctype = e.headers.get('Content-Type')
except Exception as e:
    code = -1; body = str(e).encode(); ctype = 'error'
st[host] = time.time(); STATE.write_text(json.dumps(st))
p = RAW / out; p.parent.mkdir(parents=True, exist_ok=True); p.write_bytes(body)
rec = {'file': f'raw/{out}', 'url': url, 'time': t0, 'status': code, 'content_type': ctype, 'bytes': len(body), 'sha256': hashlib.sha256(body).hexdigest()}
with open(BASE / 'receipts.ndjson', 'a') as f: f.write(json.dumps(rec) + '\n')
print(code, len(body), out)
sys.exit(3 if code in (401, 403, 429) else 0)
