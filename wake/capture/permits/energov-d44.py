#!/usr/bin/env python3
"""D44 (user 2026-11-30): Wake County EnerGov portal, reopened ONLY for the Raleigh no-permit homes built before Raleigh
annexed their land (track-e/gap-v12/raleigh/work/gap-annex.csv, year built < annexation year). One address search per home
(keyword = house number + street name, contains match), pages of 100. Same client as the street runs (energov-client.py:
every response saved gz + receipt; raises Stop on 401/403/429/CAPTCHA/login/non-200).
Pace: 1 request / 6 s; --batch N searches then exit (the wrapper rests 20 min between batches). Resumable (done.ndjson).
Output: energov/d44-run/{pages,receipts.ndjson,done.ndjson,rows.ndjson}
Usage: energov-d44.py [--batch 300] [--limit K]
"""
import csv, json, sys, re, datetime as D, importlib.util
from pathlib import Path
HERE = Path(__file__).resolve().parent; TB = HERE.parent; ROOT = TB.parent
spec = importlib.util.spec_from_file_location('eg', HERE / 'energov-client.py'); eg = importlib.util.module_from_spec(spec); spec.loader.exec_module(eg)
OUT = TB / 'energov/d44-run'; OUT.mkdir(parents=True, exist_ok=True)
BATCH = int(sys.argv[sys.argv.index('--batch') + 1]) if '--batch' in sys.argv else 300
LIMIT = int(sys.argv[sys.argv.index('--limit') + 1]) if '--limit' in sys.argv else None
ua = {}
for c in csv.DictReader(open(ROOT / 'track-d/work/county_keys.csv', newline='')): ua.setdefault(c['property_cid'], (c['pin'], c['ua']))
SUF = r'(ST|RD|DR|AVE?|LN|CT|CIR|PL|WAY|BLVD|TRL|PKWY|HWY|LOOP|TER|XING|CRSG|RUN|PT|SQ|PATH|LNDG|CV|BND|GRN|RDG|HOLW|VW|ROW|PASS)'
def keyword(a):
    a = a.split(',')[0].upper().strip(); a = re.sub(r'\s+(UNIT|APT|STE|#)\s*\S+$', '', a)
    a = re.sub(rf'\s+{SUF}(\s+(N|S|E|W|NE|NW|SE|SW))?$', '', a)
    return ' '.join(a.split()) if re.match(r'^\d+\s+\S', a) else None
targets = []
for r in csv.DictReader(open(ROOT / 'track-e/gap-v12/raleigh/work/gap-annex.csv')):
    if not (r['eff'] and r['year_built']): continue
    ay = (D.datetime(1970, 1, 1) + D.timedelta(milliseconds=int(float(r['eff'])))).year
    if int(r['year_built']) >= ay: continue
    pin, a = ua.get(r['property_cid'], (None, None))
    targets.append({'property_cid': r['property_cid'], 'pin': pin, 'address': a, 'year_built': r['year_built'], 'annexed': ay, 'keyword': keyword(a or '')})
done = set(json.loads(l)['property_cid'] for l in open(OUT / 'done.ndjson')) if (OUT / 'done.ndjson').exists() else set()
todo = [t for t in targets if t['property_cid'] not in done]
if LIMIT: todo = todo[:LIMIT]
c = eg.Client(OUT, gap=6.0); fd = open(OUT / 'done.ndjson', 'a'); fr = open(OUT / 'rows.ndjson', 'a'); n = 0; stopped = None
for t in todo[:BATCH]:
    if not t['keyword']: fd.write(json.dumps({**t, 'skipped': 'no house-number address'}) + '\n'); fd.flush(); continue
    try:
        d = c.search(t['keyword'], 1, 100); r = d.get('Result') or {}; ents = r.get('EntityResults') or []
    except eg.Stop as e:
        stopped = str(e); break
    for e in ents: fr.write(json.dumps({'property_cid': t['property_cid'], 'pin': t['pin'], 'keyword': t['keyword'], 'receipt_n': c.n, 'entity': e}) + '\n')
    fr.flush(); fd.write(json.dumps({**t, 'results': len(ents), 'found': r.get('PermitsFound'), 'receipt_n': c.n}) + '\n'); fd.flush(); n += 1
left = len([t for t in targets if t['property_cid'] not in done]) - n - (0 if stopped else sum(1 for t in todo[:BATCH] if not t['keyword']))
print(json.dumps({'targets': len(targets), 'searched_this_batch': n, 'remaining': max(left, 0), 'stopped': bool(stopped), 'stop_reason': stopped}))
sys.exit(3 if stopped else 0)
