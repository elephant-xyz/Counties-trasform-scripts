#!/usr/bin/env python3
"""Shared polite fetcher for the v12 gap sessions (one client per host ACROSS all parallel sessions).
Usage: python3 -I fetch.py <session-dir> <url> [--out NAME] [--min-gap SECONDS]
- Takes an exclusive per-host lock (track-e/gap-v12/_locks/<host>.lock) so no two sessions hit one host at once,
  and keeps >= min-gap seconds (default 3) since the last request to that host by ANY session.
- Honours robots.txt (fetched once per host, cached in _locks/<host>.robots); a robots 403 on *.arcgis.com counts as allowed (D26).
- Saves the body under <session-dir>/raw/ and appends a receipt (url, status, sha256, bytes, time, file) to <session-dir>/receipts.ndjson.
- Exit code 3 on HTTP 401/403/429 or a CAPTCHA/login page: the caller MUST stop using that host (rule: stop, never work around).
"""
import sys, os, time, json, hashlib, fcntl, re, urllib.request, urllib.robotparser, urllib.parse, datetime
from pathlib import Path
L = Path(__file__).resolve().parent / '_locks'
UA = 'Mozilla/5.0 (compatible; public-records-research/1.0)'
a = sys.argv[1:]
if len(a) < 2: sys.exit(__doc__)
sd, url = Path(a[0]), a[1]; out = a[a.index('--out') + 1] if '--out' in a else None
gap = float(a[a.index('--min-gap') + 1]) if '--min-gap' in a else 3.0
host = urllib.parse.urlsplit(url).hostname
BLOCKED = L / f'{host}.blocked'
if BLOCKED.exists(): print(f'STOP host {host} blocked earlier: {BLOCKED.read_text().strip()}'); sys.exit(3)
(sd / 'raw').mkdir(parents=True, exist_ok=True)
with open(L / f'{host}.lock', 'a+') as lk:
    fcntl.flock(lk, fcntl.LOCK_EX)
    stamp = L / f'{host}.last'
    last = float(stamp.read_text()) if stamp.exists() else 0
    if time.time() - last < gap: time.sleep(gap - (time.time() - last))
    rb = L / f'{host}.robots'
    if not rb.exists():
        try:
            r = urllib.request.urlopen(urllib.request.Request(f'{urllib.parse.urlsplit(url).scheme}://{host}/robots.txt', headers={'User-Agent': UA}), timeout=60); rb.write_text(r.read().decode('utf-8', 'replace'))
        except urllib.error.HTTPError as e: rb.write_text('' if e.code in (404, 410) or (e.code == 403 and host.endswith('arcgis.com')) else f'#HTTP{e.code}\nUser-agent: *\nDisallow: /')
        except Exception: rb.write_text('')
        stamp.write_text(str(time.time())); time.sleep(gap)
    rp = urllib.robotparser.RobotFileParser(); rp.parse(rb.read_text().splitlines())
    if not rp.can_fetch('*', url): print(f'ROBOTS-DISALLOWED {url}'); sys.exit(4)
    rec = {'url': url, 'time': datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='seconds'), 'session': sd.name}
    try:
        r = urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA}), timeout=180); body = r.read(); rec['status'] = r.status
    except urllib.error.HTTPError as e:
        body = e.read() or b''; rec['status'] = e.code
    except Exception as e:
        rec['status'] = None; rec['error'] = str(e)[:200]; body = b''
    stamp.write_text(str(time.time()))
h = hashlib.sha256(body).hexdigest(); rec['sha256'] = h; rec['bytes'] = len(body)
name = out or (h[:16] + (Path(urllib.parse.urlsplit(url).path).suffix[:8] or '.bin'))
if body: (sd / 'raw' / name).write_bytes(body); rec['file'] = f'raw/{name}'
txt = body[:20000].decode('utf-8', 'replace').lower()
stop = rec.get('status') in (401, 403, 429) or bool(re.search(r'class="g-recaptcha|google\.com/recaptcha/api|hcaptcha\.com/1/api|cf-challenge|challenge-platform|please sign in|log ?in to continue', txt))
if stop and not (rec.get('status') == 403 and host.endswith('arcgis.com') and 'robots' in url):
    rec['stop'] = True; BLOCKED.write_text(f"{rec['time']} {rec.get('status')} {url} (by {sd.name})")
with open(sd / 'receipts.ndjson', 'a') as f: f.write(json.dumps(rec) + '\n')
print(json.dumps(rec))
sys.exit(3 if rec.get('stop') else 0 if rec.get('status') == 200 else 2)
