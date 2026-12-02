#!/usr/bin/env python3
"""Spot-check sampled recheck rows against their source_url using track-e/gap-v12/fetch.py (host locks, robots, pacing; stop on 401/403/429).
Usage: python3 -I v13-spotcheck.py <snapshot-dir>   -> <snapshot-dir>/v13/spotcheck.json"""
import csv, json, re, sys, subprocess, gzip, zipfile, io
from pathlib import Path
SNAP = Path(sys.argv[1]); V = SNAP / 'v13'; SD = V / 'spotcheck'; SD.mkdir(exist_ok=True)
FETCH = Path(__file__).resolve().parent.parent.parent / 'track-e/gap-v12/fetch.py'
def norm(n): s = re.sub(r'[^0-9A-Z]', '', (n or '').upper()); return re.sub(r'\d+', lambda m: str(int(m.group())), s)
def text(p):
    b = p.read_bytes()
    if b[:2] == b'\x1f\x8b': b = gzip.decompress(b)
    if b[:2] == b'PK':
        z = zipfile.ZipFile(io.BytesIO(b)); return ' '.join(z.read(n).decode('utf-8', 'replace') for n in z.namelist() if n.endswith('.xml'))
    return b.decode('utf-8', 'replace')
res = []; dead = set()
for i, r in enumerate(csv.DictReader(open(V / 'spotcheck-sample.csv', newline=''))):
    u, host = r['source_url'], re.sub(r'^https?://([^/]+).*', r'\1', r['source_url'])
    o = {k: r[k] for k in ('pin', 'address', 'permit_number', 'issued_date', 'source_name', 'source_url')}
    if 'tylerhost.net' in host: o['result'] = 'not fetched: EnerGov portal answers 403 from this Mac (D41/D44); not worked around'
    elif host == 'twn-garner-nc.smartgovcommunity.com': o['result'] = 'not fetched: host is off-limits by hard rule'
    elif 'Click2GovBP' in u: o['result'] = 'not fetchable: source_url is the generic POST search form behind an F5 bot challenge, not the record'
    elif host in dead: o['result'] = f'not fetched: {host} refused earlier in this check'
    else:
        p = subprocess.run(['python3', '-I', str(FETCH), str(SD), u, '--out', f's{i:02d}', '--min-gap', '6'], capture_output=True, text=True, timeout=900)
        o['fetch'] = (p.stdout.strip() or p.stderr.strip())[-300:]
        if p.returncode == 3: dead.add(host); o['result'] = 'refused (401/403/429/CAPTCHA): stopped for this host'
        elif p.returncode: o['result'] = f'fetch failed rc={p.returncode}'
        else:
            f = max((SD / 'raw').glob(f's{i:02d}*'), key=lambda x: x.stat().st_mtime)
            t = text(f); tn = re.sub(r'[^0-9A-Z]', '', t.upper()); n = norm(r['permit_number'])
            num_ok = r['permit_number'] in t or re.search(r'(?<![0-9A-Z])0*' + re.escape(r['permit_number'].lstrip('0')) + r'(?![0-9])', t) is not None
            d = r['issued_date']; dm = [d, f'{int(d[5:7])}/{int(d[8:10])}/{d[:4]}', f'{d[5:7]}/{d[8:10]}/{d[:4]}'] if d else []
            date_ok = (not d) or any(x in t for x in dm)
            o['result'] = 'match' if num_ok and date_ok else ('number found, date not found' if num_ok else 'NOT FOUND in page')
            o['raw'] = str(f.relative_to(SNAP))
    res.append(o); print(i, o['result'], r['source_name'][:50], flush=True)
json.dump(res, open(V / 'spotcheck.json', 'w'), indent=1)
