#!/usr/bin/env python3
"""Paced single-client fetcher with receipts (round 2, Raleigh gap).
Usage: fetch.py <out-file> <url> [--receipts <receipts.ndjson>]
Per host: >= 2.2 s between requests (web.archive.org >= 6.5 s), enforced across invocations via a lock/timestamp file.
Stops (exit 3) on 401/403/429 or a challenge/login page; robots.txt 403 is recorded but does not stop (D26)."""
import sys, os, time, json, hashlib, urllib.request, urllib.parse, fcntl
from pathlib import Path
out, url = sys.argv[1], sys.argv[2]
rec = sys.argv[sys.argv.index('--receipts') + 1] if '--receipts' in sys.argv else str(Path(out).parent / 'receipts.ndjson')
host = urllib.parse.urlparse(url).netloc
gap = 6.5 if 'archive.org' in host else 2.2
st = Path(__file__).resolve().parent.parent / '.pace'; st.mkdir(exist_ok=True)
lf = open(st / f'{host}.lock', 'a+'); fcntl.flock(lf, fcntl.LOCK_EX)
tsf = st / f'{host}.ts'
last = float(tsf.read_text()) if tsf.exists() else 0
w = last + gap - time.time()
if w > 0: time.sleep(w)
data = sys.argv[sys.argv.index('--data') + 1].encode() if '--data' in sys.argv else None
req = urllib.request.Request(url, data=data, headers={'User-Agent': 'Mozilla/5.0 (compatible; public-records-research)', 'Accept': '*/*'})
t0 = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()); status = None; body = b''
try:
    with urllib.request.urlopen(req, timeout=120) as r: status = r.status; body = r.read(); ctype = r.headers.get('Content-Type')
except urllib.error.HTTPError as e:
    status = e.code; body = e.read() or b''; ctype = e.headers.get('Content-Type') if e.headers else None
except Exception as e:
    status = f'error:{type(e).__name__}:{e}'; ctype = None
tsf.write_text(str(time.time())); fcntl.flock(lf, fcntl.LOCK_UN)
Path(out).parent.mkdir(parents=True, exist_ok=True); Path(out).write_bytes(body)
r = {'url': url, 'method': 'POST' if data else 'GET', **({'body': data.decode()} if data else {}), 'time': t0, 'status': status, 'bytes': len(body), 'sha256': hashlib.sha256(body).hexdigest(), 'content_type': ctype, 'file': os.path.abspath(out)}
with open(rec, 'a') as f: f.write(json.dumps(r) + '\n')
print(json.dumps(r))
low = body[:4000].lower()
challenge = b'cf-chl' in low or b'captcha' in low or b'just a moment' in low
if (status in (401, 403, 429) and not url.endswith('/robots.txt')) or challenge:
    print('STOP: refusal/challenge', status, file=sys.stderr); sys.exit(3)
